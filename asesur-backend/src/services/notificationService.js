const { supabase } = require('../config/supabase');
const nodemailer = require('nodemailer');
const cron = require('node-cron');
const fs = require('fs');
const path = require('path');

// Configuración del transporte (Privado dentro del servicio)
const transporter = nodemailer.createTransport({
  service: 'gmail',
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS
  }
});

class NotificationService {

  // --- A. GESTIÓN DEL CRON JOB (Se llama desde server.js) ---
  initDailyScheduler() {
    console.log('⏰ Sistema de Cobranza Automática: ACTIVO (9:00 AM)');
    
    // Cron: Minuto 0, Hora 9, todos los días
    cron.schedule('0 9 * * *', async () => {
      console.log('🔄 Ejecutando barrido diario de cobranza...');
      await this.executeDailyCollectionCheck();
    });
  }

  // --- B. LÓGICA DE BARRIDO Y ENVÍO ---
  async executeDailyCollectionCheck() {
    const todayDate = new Date();
    const today = todayDate.toISOString().split('T')[0];
    const limit60 = new Date(); limit60.setDate(limit60.getDate() + 60);
    const limit60Str = limit60.toISOString().split('T')[0];

    // 1. Correo destino
    const { data: config } = await supabase
      .from('configuracion')
      .select('valor')
      .eq('clave', 'email_notificaciones')
      .maybeSingle();

    if (!config || !config.valor) {
      console.log('No hay correo configurado. Saltando envio.');
      return;
    }

    const FIELDS = 'numero_poliza, aseguradora, prima_total, recibo_inicio, poliza_fin, clientes(nombre, apellido)';

    // 2. Consultas paralelas: recibos próximos + renovaciones próximas
    const [recibosRes, renovRes] = await Promise.all([
      supabase.from('polizas')
        .select(FIELDS)
        .gte('recibo_inicio', today)
        .lte('recibo_inicio', limit60Str)
        .not('estado', 'in', '("pagado","cancelada","renovada")')
        .order('recibo_inicio', { ascending: true }),

      supabase.from('polizas')
        .select(FIELDS)
        .gte('poliza_fin', today)
        .lte('poliza_fin', limit60Str)
        .not('estado', 'in', '("cancelada","renovada")')
        .order('poliza_fin', { ascending: true }),
    ]);

    const recibos = recibosRes.data || [];
    const renovaciones = renovRes.data || [];

    if (recibos.length === 0 && renovaciones.length === 0) {
      return console.log('Todo al dia. No hay recordatorios que enviar.');
    }

    // 3. Generar y enviar
    const todayLabel = todayDate.toLocaleDateString('es-MX', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
    const htmlBody = this._generateDailyReportHTML(recibos, renovaciones, todayLabel, today);

    try {
      await transporter.sendMail({
        from: `"Asesur Platform" <${process.env.EMAIL_USER}>`,
        to: config.valor,
        subject: `Recordatorio diario — ${recibos.length} recibo(s) y ${renovaciones.length} renovacion(es) proximos`,
        html: htmlBody,
      });
      console.log(`Reporte diario enviado a ${config.valor}`);
    } catch (mailError) {
      console.error('Error SMTP al enviar reporte:', mailError);
    }
  }

  // --- C. MÉTODOS PARA EL DASHBOARD (HTTP) ---
  
  // Obtener alertas para la campanita/vista
  async getDashboardNotifications() {
    const today = new Date().toISOString().split('T')[0];
    const limitDate = new Date();
    limitDate.setDate(limitDate.getDate() + 15);
    const limitStr = limitDate.toISOString().split('T')[0];

    // 1. Configuración email
    const { data: config } = await supabase
      .from('configuracion')
      .select('valor').eq('clave', 'email_notificaciones').maybeSingle();

    const POLIZA_FIELDS = 'id, cliente_id, numero_poliza, aseguradora, tipo_poliza, forma_pago, vendedor, estado, poliza_inicio, poliza_fin, recibo_inicio, recibo_fin, prima_neta, prima_total, recibos_vigencias, numero_recibo, clientes(nombre, apellido, telefono)'

    // 2. Consultas Paralelas (Próximos y Vencidos)
    const [upcomingResponse, overdueResponse] = await Promise.all([
        supabase.from('polizas')
            .select(POLIZA_FIELDS)
            .gte('recibo_inicio', today)
            .lte('recibo_inicio', limitStr)
            .neq('estado', 'pagado')
            .order('recibo_inicio', { ascending: true }),

        supabase.from('polizas')
            .select(POLIZA_FIELDS)
            .lt('recibo_inicio', today)
            .neq('estado', 'pagado')
            .order('recibo_inicio', { ascending: true })
    ]);

    if (upcomingResponse.error) throw new Error(upcomingResponse.error.message);
    if (overdueResponse.error) throw new Error(overdueResponse.error.message);

    return { 
        email: config?.valor || '', 
        upcoming: upcomingResponse.data || [],
        overdue: overdueResponse.data || []
    };
  }

  // Actualizar configuración
  async updateEmailConfig(newEmail) {
    const { error } = await supabase
      .from('configuracion')
      .upsert({ clave: 'email_notificaciones', valor: newEmail }, { onConflict: 'clave' });
    
    if (error) throw new Error(error.message);
    return { message: 'Correo actualizado con éxito.' };
  }

  // Obtener Renovaciones
  async getRenewalsList() {
    const today = new Date().toISOString().split('T')[0];
    const limitDate = new Date();
    limitDate.setDate(limitDate.getDate() + 60);
    const limitStr = limitDate.toISOString().split('T')[0];
    const twoMonthsAgo = new Date(new Date().setMonth(new Date().getMonth() - 2)).toISOString().split('T')[0];

    const POLIZA_FIELDS = 'id, cliente_id, numero_poliza, aseguradora, tipo_poliza, forma_pago, vendedor, estado, poliza_inicio, poliza_fin, recibo_inicio, recibo_fin, prima_neta, prima_total, recibos_vigencias, numero_recibo, clientes(nombre, apellido, telefono)';

    const [upcomingRes, expiredRes, cancelledRes] = await Promise.all([
      supabase.from('polizas')
        .select(POLIZA_FIELDS)
        .gte('poliza_fin', today)
        .lte('poliza_fin', limitStr)
        .neq('estado', 'renovada')
        .neq('estado', 'cancelada')
        .order('poliza_fin', { ascending: true }),

      supabase.from('polizas')
        .select(POLIZA_FIELDS)
        .lt('poliza_fin', today)
        .gte('poliza_fin', twoMonthsAgo)
        .neq('estado', 'renovada')
        .neq('estado', 'cancelada')
        .order('poliza_fin', { ascending: false }),

      supabase.from('polizas')
        .select(POLIZA_FIELDS)
        .eq('estado', 'cancelada')
        .gte('poliza_fin', twoMonthsAgo)
        .order('poliza_fin', { ascending: false }),
    ]);

    if (upcomingRes.error) throw new Error(upcomingRes.error.message);
    if (expiredRes.error) throw new Error(expiredRes.error.message);
    if (cancelledRes.error) throw new Error(cancelledRes.error.message);

    return {
      upcoming:  upcomingRes.data  || [],
      expired:   expiredRes.data   || [],
      cancelled: cancelledRes.data || [],
    };
  }

  // --- HELPERS PRIVADOS ---

  _daysUntil(dateStr, todayStr) {
    const a = new Date(todayStr);
    const b = new Date(dateStr);
    return Math.ceil((b - a) / (1000 * 60 * 60 * 24));
  }

  _urgencyBand(days) {
    if (days <= 7)  return { label: 'Critico (7 dias)',    bg: '#fee2e2', color: '#991b1b', border: '#fca5a5' };
    if (days <= 15) return { label: 'Urgente (15 dias)',   bg: '#ffedd5', color: '#9a3412', border: '#fdba74' };
    if (days <= 30) return { label: 'Proximo (30 dias)',   bg: '#fef9c3', color: '#854d0e', border: '#fde047' };
    return             { label: 'En seguimiento (60 dias)',bg: '#eff6ff', color: '#1e40af', border: '#bfdbfe' };
  }

  _buildTable(rows, dateField) {
    if (!rows || rows.length === 0) return '<p style="color:#64748b;font-size:13px;">Sin registros en este periodo.</p>';
    return `
      <table width="100%" cellpadding="0" cellspacing="0"
        style="border-collapse:collapse;font-size:13px;margin-bottom:8px;">
        <thead>
          <tr style="background:#f1f5f9;">
            <th style="text-align:left;padding:8px 10px;color:#475569;font-size:11px;text-transform:uppercase;border-bottom:2px solid #e2e8f0;">No. Poliza</th>
            <th style="text-align:left;padding:8px 10px;color:#475569;font-size:11px;text-transform:uppercase;border-bottom:2px solid #e2e8f0;">Aseguradora</th>
            <th style="text-align:left;padding:8px 10px;color:#475569;font-size:11px;text-transform:uppercase;border-bottom:2px solid #e2e8f0;">Cliente</th>
            <th style="text-align:left;padding:8px 10px;color:#475569;font-size:11px;text-transform:uppercase;border-bottom:2px solid #e2e8f0;">Fecha</th>
            <th style="text-align:right;padding:8px 10px;color:#475569;font-size:11px;text-transform:uppercase;border-bottom:2px solid #e2e8f0;">Dias restantes</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map((p, i) => {
            const dias = p._dias;
            const band = this._urgencyBand(dias);
            const bg = i % 2 === 0 ? '#ffffff' : '#f8fafc';
            const cliente = p.clientes ? `${p.clientes.nombre} ${p.clientes.apellido}` : '—';
            const fecha = p[dateField] || '—';
            return `
              <tr style="background:${bg};">
                <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;color:#0f172a;font-weight:600;">${p.numero_poliza}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;color:#334155;">${p.aseguradora}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;color:#334155;">${cliente}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;color:#334155;">${fecha}</td>
                <td style="padding:8px 10px;border-bottom:1px solid #f1f5f9;text-align:right;">
                  <span style="background:${band.bg};color:${band.color};border:1px solid ${band.border};
                    padding:3px 10px;border-radius:20px;font-size:11px;font-weight:700;white-space:nowrap;">
                    ${dias} dia${dias !== 1 ? 's' : ''}
                  </span>
                </td>
              </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  }

  _generateDailyReportHTML(recibos, renovaciones, todayLabel, todayStr) {
    const frontendUrl = process.env.FRONTEND_URL || 'https://fernandoreyes04.github.io/asesur-platform';

    const logoTag = `<img src="https://fernandoreyes04.github.io/asesur-platform/Logo.png" alt="Grupo Asesur" height="60" style="display:block;margin:0 auto 10px;object-fit:contain;">`;

    // Anotar días restantes
    recibos.forEach(p => { p._dias = this._daysUntil(p.recibo_inicio, todayStr); });
    renovaciones.forEach(p => { p._dias = this._daysUntil(p.poliza_fin, todayStr); });

    const recibosTable    = this._buildTable(recibos, 'recibo_inicio');
    const renovacionesTable = this._buildTable(renovaciones, 'poliza_fin');

    return `
<!DOCTYPE html>
<html lang="es">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="padding:32px 16px;">
    <tr><td align="center">
      <table width="640" cellpadding="0" cellspacing="0"
        style="background:white;border-radius:14px;overflow:hidden;box-shadow:0 4px 24px rgba(0,0,0,0.09);max-width:640px;">

        <!-- HEADER -->
        <tr>
          <td style="background:#ffffff;padding:28px 40px;text-align:center;border-bottom:4px solid #003786;">
            ${logoTag}
            <p style="color:#64748b;margin:6px 0 0;font-size:13px;letter-spacing:0.5px;">Sistema de Gestion de Seguros</p>
          </td>
        </tr>

        <!-- INTRO -->
        <tr>
          <td style="padding:28px 40px 16px;">
            <h2 style="margin:0 0 6px;color:#0f172a;font-size:18px;">Recordatorio Diario</h2>
            <p style="margin:0;color:#64748b;font-size:13px;">${todayLabel}</p>
            <p style="margin:12px 0 0;color:#334155;font-size:14px;line-height:1.6;">
              A continuacion encontraras el resumen de <strong>recibos proximos a cobranza</strong>
              y <strong>polizas proximas a renovar</strong> dentro de los proximos <strong>60 dias</strong>.
            </p>
          </td>
        </tr>

        <!-- LEYENDA 2x2 (funciona en movil) -->
        <tr>
          <td style="padding:0 40px 20px;">
            <table width="100%" cellpadding="0" cellspacing="0">
              <tr>
                <td width="50%" style="padding:4px 6px 4px 0;">
                  <div style="background:#fee2e2;color:#991b1b;border:1px solid #fca5a5;padding:6px 10px;border-radius:8px;font-size:12px;font-weight:700;text-align:center;">
                    Critico — hasta 7 dias
                  </div>
                </td>
                <td width="50%" style="padding:4px 0 4px 6px;">
                  <div style="background:#ffedd5;color:#9a3412;border:1px solid #fdba74;padding:6px 10px;border-radius:8px;font-size:12px;font-weight:700;text-align:center;">
                    Urgente — hasta 15 dias
                  </div>
                </td>
              </tr>
              <tr>
                <td width="50%" style="padding:4px 6px 0 0;">
                  <div style="background:#fef9c3;color:#854d0e;border:1px solid #fde047;padding:6px 10px;border-radius:8px;font-size:12px;font-weight:700;text-align:center;">
                    Proximo — hasta 30 dias
                  </div>
                </td>
                <td width="50%" style="padding:4px 0 0 6px;">
                  <div style="background:#eff6ff;color:#1e40af;border:1px solid #bfdbfe;padding:6px 10px;border-radius:8px;font-size:12px;font-weight:700;text-align:center;">
                    Seguimiento — hasta 60 dias
                  </div>
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- SECCION: RECIBOS -->
        <tr>
          <td style="padding:0 40px 28px;">
            <table width="100%" cellpadding="0" cellspacing="0"
              style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
              <tr>
                <td style="background:#0f172a;padding:14px 20px;">
                  <span style="color:white;font-size:14px;font-weight:700;">Recibos proximos a cobranza</span>
                  <span style="color:#94a3b8;font-size:12px;margin-left:10px;">${recibos.length} registro${recibos.length !== 1 ? 's' : ''}</span>
                </td>
              </tr>
              <tr>
                <td style="padding:16px 20px;">
                  ${recibosTable}
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- SECCION: RENOVACIONES -->
        <tr>
          <td style="padding:0 40px 28px;">
            <table width="100%" cellpadding="0" cellspacing="0"
              style="border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
              <tr>
                <td style="background:#0f172a;padding:14px 20px;">
                  <span style="color:white;font-size:14px;font-weight:700;">Polizas proximas a renovar</span>
                  <span style="color:#94a3b8;font-size:12px;margin-left:10px;">${renovaciones.length} registro${renovaciones.length !== 1 ? 's' : ''}</span>
                </td>
              </tr>
              <tr>
                <td style="padding:16px 20px;">
                  ${renovacionesTable}
                </td>
              </tr>
            </table>
          </td>
        </tr>

        <!-- FOOTER -->
        <tr>
          <td style="background:#f8fafc;padding:20px 40px;border-top:1px solid #e2e8f0;text-align:center;">
            <p style="margin:0 0 6px;color:#64748b;font-size:12px;">Este es un correo automatico generado por Asesur Platform.</p>
            <a href="${frontendUrl}" style="color:#003786;font-size:12px;text-decoration:none;font-weight:600;">Ingresar a la plataforma</a>
          </td>
        </tr>

      </table>
    </td></tr>
  </table>
</body>
</html>`;
  }
}

module.exports = new NotificationService();