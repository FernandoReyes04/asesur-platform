const adminVerificationService = require('../services/adminVerificationService');
const { supabase, supabaseAdmin } = require('../config/supabase');
const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

async function sendWelcomeEmail(email, nombre, rol) {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173/asesur-platform';
  const rolLabel = rol === 'admin' ? 'Administrador' : 'Empleado/a';
  try {
    await transporter.sendMail({
      from: `"Asesur Platform" <${process.env.EMAIL_USER}>`,
      to: email,
      subject: '👋 Bienvenido/a a Asesur — Tu cuenta está lista',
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
                    <p style="color:#93c5fd;margin:6px 0 0;font-size:13px;">Sistema de Gestión de Seguros</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:36px 40px;text-align:center;">
                    <div style="font-size:48px;margin-bottom:16px;">🎉</div>
                    <h2 style="color:#0f172a;margin:0 0 12px;font-size:20px;">¡Bienvenido/a, ${nombre}!</h2>
                    <p style="color:#64748b;font-size:15px;line-height:1.6;margin:0 0 24px;">
                      Tu cuenta en la plataforma Asesur ha sido creada exitosamente.<br>
                      Puedes acceder con el correo y contraseña que te asignó tu administrador.
                    </p>
                    <table width="100%" cellpadding="0" cellspacing="0"
                      style="background:#f8fafc;border-radius:8px;padding:16px;margin-bottom:28px;text-align:left;">
                      <tr>
                        <td style="padding:6px 0;font-size:14px;color:#64748b;">
                          <strong style="color:#0f172a;">Correo:</strong> ${email}
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:6px 0;font-size:14px;color:#64748b;">
                          <strong style="color:#0f172a;">Rol:</strong> ${rolLabel}
                        </td>
                      </tr>
                    </table>
                    <a href="${frontendUrl}"
                      style="display:inline-block;background:#003786;color:white;text-decoration:none;
                             padding:14px 36px;border-radius:8px;font-weight:bold;font-size:15px;">
                      Ingresar a la plataforma →
                    </a>
                    <p style="color:#94a3b8;font-size:12px;margin:24px 0 0;">
                      Si tienes problemas para acceder, contacta a tu administrador.
                    </p>
                  </td>
                </tr>
              </table>
            </td></tr>
          </table>
        </body>
        </html>
      `,
    });
  } catch (err) {
    console.warn('⚠️ No se pudo enviar email de bienvenida:', err.message);
  }
}

// POST /api/auth/admin/request-verify
const requestVerify = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email requerido.' });
    const result = await adminVerificationService.requestVerification(email);
    res.json(result);
  } catch (error) {
    next(error);
  }
};

// GET /api/auth/admin/verify?token=xxx — clic desde el email, marca como verificado
const verifyAdmin = (req, res) => {
  const { token } = req.query;

  const frontendUrl =
    process.env.FRONTEND_URL ||
    (process.env.NODE_ENV === 'production'
      ? 'https://fernandoreyes04.github.io/asesur-platform'
      : 'http://localhost:5173/asesur-platform');

  if (!token) return res.status(400).send(errorPage('Token no proporcionado.', frontendUrl));

  const data = adminVerificationService.verifyToken(token);
  if (!data) return res.status(400).send(errorPage('El enlace es inválido o ya expiró. Solicita uno nuevo.', frontendUrl));

  // La plataforma detecta la verificación por polling — solo cierra esta pestaña
  return res.send(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Verificado — Asesur</title>
      <style>
        * { box-sizing:border-box; margin:0; padding:0; }
        body { font-family:Arial,sans-serif; background:#f1f5f9;
               display:flex; align-items:center; justify-content:center; min-height:100vh; }
        .card { background:white; border-radius:14px; padding:48px 40px; max-width:400px;
                width:100%; text-align:center; box-shadow:0 8px 30px rgba(0,0,0,.10); }
        h1 { color:#0f172a; font-size:22px; margin:16px 0 10px; }
        p { color:#64748b; font-size:15px; line-height:1.6; }
        .tag { display:inline-block; background:#dcfce7; color:#166534;
               padding:6px 16px; border-radius:20px; font-size:13px;
               font-weight:bold; margin-top:20px; }
      </style>
    </head>
    <body>
      <div class="card">
        <div style="font-size:58px">✅</div>
        <h1>Identidad Verificada</h1>
        <p>Tu identidad ha sido confirmada.<br>
           La plataforma ya está lista para crear la nueva cuenta.</p>
        <div class="tag">✔ Puedes cerrar esta pestaña</div>
      </div>
    </body>
    </html>
  `);
};

// GET /api/auth/admin/check-token?token=xxx — polling desde el frontend
const checkToken = (req, res) => {
  const { token } = req.query;
  if (!token) return res.json({ exists: false, verified: false });
  const result = adminVerificationService.checkToken(token);
  res.json(result);
};

// POST /api/auth/admin/register-employee
const registerEmployee = async (req, res, next) => {
  try {
    const { admin_token, email, password, nombre, rol } = req.body;

    if (!admin_token || !email || !password || !nombre) {
      return res.status(400).json({ error: 'Faltan campos requeridos.' });
    }

    const adminData = adminVerificationService.consumeToken(admin_token);
    if (!adminData) {
      return res.status(403).json({ error: 'Token inválido, expirado o ya utilizado. Solicita una nueva verificación.' });
    }

    // Mapeo frontend → valor exacto del CHECK constraint en Supabase
    const rolMap = { empleado: 'Empleado/a', admin: 'admin' };
    const cleanRol = rolMap[(rol || 'empleado').toLowerCase()];
    if (!cleanRol) {
      return res.status(400).json({ error: 'Rol inválido.' });
    }

    if (!supabaseAdmin) {
      return res.status(503).json({ error: 'SUPABASE_SERVICE_KEY no configurada en .env del backend.' });
    }

    // Usamos el cliente admin para crear el usuario sin requerir confirmación de email
    const { data, error } = await supabaseAdmin.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // confirmado automáticamente, no requiere email de verificación
      user_metadata: { nombre, rol: cleanRol },
    });

    if (error) {
      const err = new Error(error.message);
      err.status = 400;
      throw err;
    }

    // Inserta/actualiza el perfil explícitamente (bypaseando RLS con supabaseAdmin)
    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .upsert({
        id: data.user.id,
        email,
        nombre,
        rol: cleanRol,
      });

    if (profileError) {
      console.error('⚠️ Usuario creado pero error al crear perfil:', profileError.message);
    }

    // Email de bienvenida al empleado (no bloqueante)
    sendWelcomeEmail(email, nombre, cleanRol);

    res.status(201).json({ message: `Cuenta creada correctamente para ${nombre}.` });
  } catch (error) {
    next(error);
  }
};

function errorPage(msg, frontendUrl) {
  return `
    <!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
    <title>Error — Asesur</title>
    <style>
      body{font-family:Arial,sans-serif;background:#f1f5f9;display:flex;align-items:center;
           justify-content:center;min-height:100vh;}
      .card{background:white;border-radius:14px;padding:48px 40px;max-width:420px;
            text-align:center;box-shadow:0 8px 30px rgba(0,0,0,.1);}
      h1{color:#0f172a;font-size:20px;margin:16px 0 12px;}
      p{color:#64748b;font-size:15px;margin-bottom:28px;}
      a{background:#003786;color:white;text-decoration:none;padding:12px 28px;
        border-radius:8px;font-weight:bold;}
    </style></head>
    <body><div class="card">
      <div style="font-size:48px">❌</div>
      <h1>Enlace Inválido</h1>
      <p>${msg}</p>
      <a href="${frontendUrl}">← Volver a la plataforma</a>
    </div></body></html>
  `;
}

module.exports = { requestVerify, verifyAdmin, checkToken, registerEmployee };
