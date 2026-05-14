const passwordResetService = require('../services/passwordResetService');

const requestReset = async (req, res, next) => {
  try {
    const { email } = req.body;
    if (!email) return res.status(400).json({ error: 'Email requerido.' });
    const result = await passwordResetService.requestReset(email);
    res.json(result);
  } catch (error) {
    next(error);
  }
};

const verifyReset = (req, res) => {
  const { token } = req.query;

  const frontendUrl =
    process.env.FRONTEND_URL ||
    (process.env.NODE_ENV === 'production'
      ? 'https://fernandoreyes04.github.io/asesur-platform'
      : 'http://localhost:5173/asesur-platform');

  if (!token) return res.status(400).send(errorPage('Token no proporcionado.', frontendUrl));

  const data = passwordResetService.verifyToken(token);
  if (!data) return res.status(400).send(errorPage('El enlace es inválido o ya expiró. Solicita uno nuevo.', frontendUrl));

  return res.send(`
    <!DOCTYPE html>
    <html lang="es">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width,initial-scale=1">
      <title>Enlace Verificado — Asesur</title>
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
        <div style="font-size:58px">🔑</div>
        <h1>Enlace Verificado</h1>
        <p>Tu solicitud ha sido confirmada.<br>
           Regresa a la plataforma para escribir tu nueva contraseña.</p>
        <div class="tag">✔ Puedes cerrar esta pestaña</div>
      </div>
    </body>
    </html>
  `);
};

const checkToken = (req, res) => {
  const { token } = req.query;
  if (!token) return res.json({ exists: false, verified: false });
  const result = passwordResetService.checkToken(token);
  res.json(result);
};

const confirmReset = async (req, res, next) => {
  try {
    const { token, newPassword } = req.body;
    if (!token || !newPassword) {
      return res.status(400).json({ error: 'Token y nueva contraseña requeridos.' });
    }
    const result = await passwordResetService.confirmReset(token, newPassword);
    res.json(result);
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

module.exports = { requestReset, verifyReset, checkToken, confirmReset };
