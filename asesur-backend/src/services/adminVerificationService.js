const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { supabase } = require('../config/supabase');

// In-memory store: token → { email, nombre, verified, createdAt }
const pendingVerifications = new Map();
const TOKEN_TTL = 15 * 60 * 1000; // 15 minutos

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

// Limpia tokens expirados cada 5 minutos
setInterval(() => {
  const now = Date.now();
  for (const [token, data] of pendingVerifications.entries()) {
    if (now - data.createdAt > TOKEN_TTL) pendingVerifications.delete(token);
  }
}, 5 * 60 * 1000);

async function requestVerification(email) {
  const { data: profile, error } = await supabase
    .from('profiles')
    .select('rol, nombre')
    .eq('email', email)
    .maybeSingle();

  if (error || !profile) {
    throw Object.assign(new Error('El correo no está registrado en el sistema.'), { status: 404 });
  }
  if (profile.rol !== 'admin') {
    throw Object.assign(new Error('Solo los administradores pueden crear cuentas.'), { status: 403 });
  }

  const token = crypto.randomBytes(32).toString('hex');
  pendingVerifications.set(token, {
    email,
    nombre: profile.nombre,
    verified: false,
    createdAt: Date.now(),
  });

  const backendUrl = process.env.BACKEND_URL || 'http://localhost:4000';
  const verifyUrl = `${backendUrl}/api/auth/admin/verify?token=${token}`;

  const mailOptions = {
    from: `"Asesur Platform" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: '🔐 Verificación de Administrador — Asesur',
    html: `
      <!DOCTYPE html>
      <html>
      <body style="margin:0;padding:0;font-family:Arial,sans-serif;background:#f1f5f9;">
        <table width="100%" cellpadding="0" cellspacing="0" style="padding:40px 20px;">
          <tr><td align="center">
            <table width="480" cellpadding="0" cellspacing="0"
              style="background:white;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.08);">
              <tr>
                <td style="background:#003786;padding:32px;text-align:center;">
                  <h1 style="color:white;margin:0;font-size:22px;letter-spacing:1px;">ASESUR</h1>
                  <p style="color:#93c5fd;margin:6px 0 0;font-size:13px;">Panel de Administración</p>
                </td>
              </tr>
              <tr>
                <td style="padding:36px 40px;text-align:center;">
                  <div style="font-size:48px;margin-bottom:16px;">🔐</div>
                  <h2 style="color:#0f172a;margin:0 0 12px;font-size:20px;">Verificación de Identidad</h2>
                  <p style="color:#64748b;font-size:15px;line-height:1.6;margin:0 0 28px;">
                    Hola <strong>${profile.nombre}</strong>, haz clic en el botón para verificar
                    tu identidad como administrador y continuar con el proceso de creación de cuenta.
                  </p>
                  <a href="${verifyUrl}"
                    style="display:inline-block;background:#003786;color:white;text-decoration:none;
                           padding:14px 36px;border-radius:8px;font-weight:bold;font-size:15px;">
                    Verificar mi identidad →
                  </a>
                  <p style="color:#94a3b8;font-size:12px;margin:24px 0 0;">
                    Este enlace expira en <strong>15 minutos</strong>.<br>
                    Si no solicitaste esto, ignora este correo.
                  </p>
                </td>
              </tr>
            </table>
          </td></tr>
        </table>
      </body>
      </html>
    `,
  };

  try {
    await transporter.sendMail(mailOptions);
  } catch (emailErr) {
    // En desarrollo: loguea el link para pruebas sin email configurado
    console.warn('⚠️  Email no enviado (configura EMAIL_USER/EMAIL_PASS en .env)');
    console.log(`🔗 Link de verificación (solo desarrollo): ${verifyUrl}`);
  }

  // Devolvemos el token al frontend para que pueda hacer polling
  return { message: 'Email de verificación enviado.', token };
}

function verifyToken(token) {
  const data = pendingVerifications.get(token);
  if (!data) return null;
  if (Date.now() - data.createdAt > TOKEN_TTL) {
    pendingVerifications.delete(token);
    return null;
  }
  data.verified = true;
  return data;
}

// Solo consulta si ya fue verificado (sin consumirlo, para polling)
function checkToken(token) {
  const data = pendingVerifications.get(token);
  if (!data) return { exists: false, verified: false };
  if (Date.now() - data.createdAt > TOKEN_TTL) {
    pendingVerifications.delete(token);
    return { exists: false, verified: false };
  }
  return { exists: true, verified: data.verified };
}

// Consume el token (uso único para crear la cuenta)
function consumeToken(token) {
  const data = pendingVerifications.get(token);
  if (!data || !data.verified) return null;
  if (Date.now() - data.createdAt > TOKEN_TTL) {
    pendingVerifications.delete(token);
    return null;
  }
  pendingVerifications.delete(token);
  return data;
}

module.exports = { requestVerification, verifyToken, checkToken, consumeToken };
