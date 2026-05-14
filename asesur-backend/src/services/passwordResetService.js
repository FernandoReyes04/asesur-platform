const crypto = require('crypto');
const nodemailer = require('nodemailer');
const { supabaseAdmin } = require('../config/supabase');

const pendingResets = new Map(); // token → { email, userId, verified, createdAt }
const TOKEN_TTL = 15 * 60 * 1000; // 15 minutos

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

setInterval(() => {
  const now = Date.now();
  for (const [token, data] of pendingResets.entries()) {
    if (now - data.createdAt > TOKEN_TTL) pendingResets.delete(token);
  }
}, 5 * 60 * 1000);

async function requestReset(email) {
  // Verificar que el correo existe en el sistema
  const { data: profile, error } = await supabaseAdmin
    .from('profiles')
    .select('id, nombre')
    .eq('email', email)
    .maybeSingle();

  // Respuesta genérica por seguridad (no revelar si el email existe o no)
  if (error || !profile) {
    return { message: 'Si ese correo está registrado, recibirás un enlace de recuperación.' };
  }

  const token = crypto.randomBytes(32).toString('hex');
  pendingResets.set(token, {
    email,
    userId: profile.id,
    nombre: profile.nombre,
    verified: false,
    createdAt: Date.now(),
  });

  const backendUrl = process.env.BACKEND_URL || 'http://localhost:4000';
  const resetUrl = `${backendUrl}/api/auth/reset/verify?token=${token}`;

  const mailOptions = {
    from: `"Asesur Platform" <${process.env.EMAIL_USER}>`,
    to: email,
    subject: '🔑 Recuperación de Contraseña — Asesur',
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
                  <p style="color:#93c5fd;margin:6px 0 0;font-size:13px;">Recuperación de Contraseña</p>
                </td>
              </tr>
              <tr>
                <td style="padding:36px 40px;text-align:center;">
                  <div style="font-size:48px;margin-bottom:16px;">🔑</div>
                  <h2 style="color:#0f172a;margin:0 0 12px;font-size:20px;">Restablecer Contraseña</h2>
                  <p style="color:#64748b;font-size:15px;line-height:1.6;margin:0 0 28px;">
                    Hola <strong>${profile.nombre}</strong>, recibimos una solicitud para
                    restablecer la contraseña de tu cuenta. Haz clic en el botón para continuar.
                  </p>
                  <a href="${resetUrl}"
                    style="display:inline-block;background:#003786;color:white;text-decoration:none;
                           padding:14px 36px;border-radius:8px;font-weight:bold;font-size:15px;">
                    Recuperar mi contraseña →
                  </a>
                  <p style="color:#94a3b8;font-size:12px;margin:24px 0 0;">
                    Este enlace expira en <strong>15 minutos</strong>.<br>
                    Si no solicitaste esto, ignora este correo — tu contraseña no cambiará.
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
    console.warn('⚠️ Email no enviado:', emailErr.message);
    console.log(`🔗 Link de recuperación (solo desarrollo): ${resetUrl}`);
  }

  return { message: 'Si ese correo está registrado, recibirás un enlace de recuperación.', token };
}

function verifyToken(token) {
  const data = pendingResets.get(token);
  if (!data) return null;
  if (Date.now() - data.createdAt > TOKEN_TTL) {
    pendingResets.delete(token);
    return null;
  }
  data.verified = true;
  return data;
}

function checkToken(token) {
  const data = pendingResets.get(token);
  if (!data) return { exists: false, verified: false };
  if (Date.now() - data.createdAt > TOKEN_TTL) {
    pendingResets.delete(token);
    return { exists: false, verified: false };
  }
  return { exists: true, verified: data.verified };
}

async function confirmReset(token, newPassword) {
  const data = pendingResets.get(token);
  if (!data || !data.verified) {
    throw Object.assign(new Error('Token inválido, expirado o no verificado.'), { status: 403 });
  }
  if (Date.now() - data.createdAt > TOKEN_TTL) {
    pendingResets.delete(token);
    throw Object.assign(new Error('El enlace ha expirado. Solicita uno nuevo.'), { status: 403 });
  }

  const { error } = await supabaseAdmin.auth.admin.updateUserById(data.userId, {
    password: newPassword,
  });

  if (error) throw Object.assign(new Error(error.message), { status: 400 });

  pendingResets.delete(token); // token de un solo uso
  return { message: 'Contraseña actualizada correctamente.' };
}

module.exports = { requestReset, verifyToken, checkToken, confirmReset };
