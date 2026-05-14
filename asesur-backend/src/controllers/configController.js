const configService = require('../services/configService');
const { supabaseAdmin } = require('../config/supabase');
const nodemailer = require('nodemailer');

const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: { user: process.env.EMAIL_USER, pass: process.env.EMAIL_PASS },
});

async function sendEmailUpdateNotification(newEmail, nombre) {
  const frontendUrl = process.env.FRONTEND_URL || 'http://localhost:5173/asesur-platform';
  try {
    await transporter.sendMail({
      from: `"Asesur Platform" <${process.env.EMAIL_USER}>`,
      to: newEmail,
      subject: 'Actualizacion de correo — Asesur',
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
                    <p style="color:#93c5fd;margin:6px 0 0;font-size:13px;">Sistema de Gestion de Seguros</p>
                  </td>
                </tr>
                <tr>
                  <td style="padding:36px 40px;text-align:center;">
                    <div style="font-size:48px;margin-bottom:16px;">✉️</div>
                    <h2 style="color:#0f172a;margin:0 0 12px;font-size:20px;">Actualizacion de correo</h2>
                    <p style="color:#64748b;font-size:15px;line-height:1.6;margin:0 0 24px;">
                      Hola <strong>${nombre}</strong>, tu correo electronico en la plataforma Asesur
                      ha sido actualizado por el administrador.<br><br>
                      A partir de ahora usa esta direccion para iniciar sesion.
                    </p>
                    <table width="100%" cellpadding="0" cellspacing="0"
                      style="background:#f8fafc;border-radius:8px;padding:16px;margin-bottom:28px;text-align:left;">
                      <tr>
                        <td style="padding:6px 0;font-size:14px;color:#64748b;">
                          <strong style="color:#0f172a;">Nuevo correo:</strong> ${newEmail}
                        </td>
                      </tr>
                    </table>
                    <a href="${frontendUrl}"
                      style="display:inline-block;background:#003786;color:white;text-decoration:none;
                             padding:14px 36px;border-radius:8px;font-weight:bold;font-size:15px;">
                      Ingresar a la plataforma
                    </a>
                    <p style="color:#94a3b8;font-size:12px;margin:24px 0 0;">
                      Si no reconoces este cambio, contacta a tu administrador de inmediato.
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
    console.warn('Advertencia: no se pudo enviar email de actualizacion:', err.message);
  }
}

const DEFAULT_CATALOGS = {
  tipos_poliza: [
    'Seguro de Vida',
    'Seguro de Auto',
    'Seguro de Gastos Medicos Mayores',
    'Seguro de Danos',
    'Plan Personal de Retiro'
  ],
  formas_pago: [
    'Mensual',
    'Bimestral',
    'Trimestral',
    'Cuatrimestral',
    'Semestral',
    'Anual',
    'Contado'
  ],
  vendedores: ['Oficina'],
  aseguradoras: [
    'Banorte',
    'Atlas',
    'Qualitas',
    'Inbursa',
    'General de Seguros',
    'Latino',
    'HDI',
    'Axa'
  ]
};

const getConfig = async (req, res, next) => {
  try {
    const config = await configService.getNotificationSettings();
    res.status(200).json(config);
  } catch (error) {
    next(error);
  }
};

const updateConfig = async (req, res, next) => {
  try {
    const { email, time } = req.body;
    const result = await configService.updateNotificationSettings(email, time);
    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

const getEmployees = async (req, res, next) => {
  try {
    const { data, error } = await supabaseAdmin
      .from('profiles')
      .select('id, nombre, email, rol')
      .order('nombre', { ascending: true });

    if (error) throw new Error(`Error al obtener empleados: ${error.message}`);

    res.status(200).json(data || []);
  } catch (error) {
    next(error);
  }
};

const updateEmployee = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { nombre, email, rol } = req.body;

    if (!nombre || !rol) {
      return res.status(400).json({ error: 'nombre y rol son obligatorios.' });
    }

    const profileUpdate = { nombre, rol };
    if (email) profileUpdate.email = email;

    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update(profileUpdate)
      .eq('id', id);

    if (profileError) throw new Error(`Error al actualizar perfil: ${profileError.message}`);

    const authUpdate = { user_metadata: { nombre, rol } };
    if (email) authUpdate.email = email;

    const { error: authError } = await supabaseAdmin.auth.admin.updateUserById(id, authUpdate);

    if (authError) {
      console.error('Advertencia: error al sincronizar auth:', authError.message);
    }

    if (email) {
      sendEmailUpdateNotification(email, nombre);
    }

    res.status(200).json({ message: 'Empleado actualizado correctamente.' });
  } catch (error) {
    next(error);
  }
};

const deactivateEmployee = async (req, res, next) => {
  try {
    const { id } = req.params;

    const { error: banError } = await supabaseAdmin.auth.admin.updateUserById(id, {
      ban_duration: '876000h'
    });

    if (banError) throw new Error(`Error al desactivar usuario: ${banError.message}`);

    const { error: profileError } = await supabaseAdmin
      .from('profiles')
      .update({ activo: false })
      .eq('id', id);

    if (profileError) {
      console.error('Advertencia: columna activo no existe o no se pudo actualizar:', profileError.message);
    }

    res.status(200).json({ message: 'Empleado desactivado correctamente.' });
  } catch (error) {
    next(error);
  }
};

const getCatalogs = async (req, res, next) => {
  try {
    const keys = [
      'catalogo_tipos_poliza',
      'catalogo_formas_pago',
      'catalogo_vendedores',
      'catalogo_aseguradoras'
    ];

    const { data, error } = await supabaseAdmin
      .from('configuracion')
      .select('clave, valor')
      .in('clave', keys);

    if (error) throw new Error(`Error al obtener catalogos: ${error.message}`);

    const result = {
      tipos_poliza: DEFAULT_CATALOGS.tipos_poliza,
      formas_pago: DEFAULT_CATALOGS.formas_pago,
      vendedores: DEFAULT_CATALOGS.vendedores,
      aseguradoras: DEFAULT_CATALOGS.aseguradoras
    };

    if (data) {
      data.forEach(row => {
        const key = row.clave.replace('catalogo_', '');
        try {
          result[key] = JSON.parse(row.valor);
        } catch {
          result[key] = DEFAULT_CATALOGS[key] || [];
        }
      });
    }

    res.status(200).json(result);
  } catch (error) {
    next(error);
  }
};

const updateCatalog = async (req, res, next) => {
  try {
    const { key } = req.params;
    const { items } = req.body;

    const allowedKeys = ['tipos_poliza', 'formas_pago', 'vendedores', 'aseguradoras'];
    if (!allowedKeys.includes(key)) {
      return res.status(400).json({ error: 'Clave de catalogo no valida.' });
    }

    if (!Array.isArray(items)) {
      return res.status(400).json({ error: 'items debe ser un arreglo.' });
    }

    const clave = `catalogo_${key}`;
    const { error } = await supabaseAdmin
      .from('configuracion')
      .upsert({ clave, valor: JSON.stringify(items) }, { onConflict: 'clave' });

    if (error) throw new Error(`Error al guardar catalogo: ${error.message}`);

    res.status(200).json({ message: 'Catalogo actualizado correctamente.' });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getConfig,
  updateConfig,
  getEmployees,
  updateEmployee,
  deactivateEmployee,
  getCatalogs,
  updateCatalog
};
