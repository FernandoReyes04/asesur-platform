const { supabaseAdmin } = require('../config/supabase');

/**
 * Lista de migraciones que el servidor verifica al arrancar.
 * Cada migración define cómo verificar si ya fue aplicada
 * y el SQL para aplicarla vía la Management API de Supabase.
 */
const MIGRATIONS = [
  {
    name: 'add_estados_activa_expediente',
    async isApplied() {
      if (!supabaseAdmin) return true;
      const { data, error } = await supabaseAdmin
        .from('information_schema.check_constraints')
        .select('check_clause')
        .eq('constraint_name', 'polizas_estado_check')
        .maybeSingle();
      // Si information_schema no es accesible → asumir NO aplicado y dejar que
      // la Management API lo resuelva (el SQL es idempotente).
      if (error) return false;
      const clause = data?.check_clause || '';
      return clause.includes('activa') && clause.includes('expediente');
    },
    sql: `
ALTER TABLE public.polizas
  DROP CONSTRAINT IF EXISTS polizas_estado_check;
ALTER TABLE public.polizas
  ADD CONSTRAINT polizas_estado_check
  CHECK (estado IN ('pendiente','activa','pagado','expediente','cancelada','vencido'));
    `.trim(),
  },
  {
    name: 'add_recibos_vigencias_to_polizas',
    // Detectamos si la columna existe intentando seleccionarla
    async isApplied() {
      if (!supabaseAdmin) return true; // Sin service key no podemos verificar; asumimos OK
      const { error } = await supabaseAdmin
        .from('polizas')
        .select('recibos_vigencias')
        .limit(1);
      // Si el error menciona la columna, no existe todavía
      if (error && error.message.includes('recibos_vigencias')) return false;
      return true;
    },
    sql: `
ALTER TABLE public.polizas
  ADD COLUMN IF NOT EXISTS recibos_vigencias jsonb NOT NULL DEFAULT '[]'::jsonb;
COMMENT ON COLUMN public.polizas.recibos_vigencias IS
  'Array JSON de periodos de cada recibo: [{inicio: date, fin: date}]';
    `.trim(),
  },
];

/**
 * Intenta aplicar una migración vía la Management API de Supabase.
 * Requiere que SUPABASE_ACCESS_TOKEN esté definido en .env.
 */
async function applyViaMgmtApi(sql) {
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const url   = process.env.SUPABASE_URL || '';
  const ref   = url.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1];

  if (!token || !ref) return false;

  const res = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ query: sql }),
  });

  const body = await res.json().catch(() => ({}));
  if (!res.ok || body?.error) {
    throw new Error(body?.message || body?.error || `HTTP ${res.status}`);
  }
  return true;
}

function printMigrationWarning(migration) {
  console.warn(`
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
⚠️  MIGRACIÓN PENDIENTE: ${migration.name}
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
   Aplícala de UNA de estas dos formas:

   OPCIÓN 1 – Automática:
     1. Ve a https://supabase.com/dashboard/account/tokens
     2. Crea un token (nombre: "asesur-migrate")
     3. Agrega al .env:  SUPABASE_ACCESS_TOKEN=<tu-token>
     4. Reinicia el servidor → se aplicará sola

   OPCIÓN 2 – Manual (SQL Editor de Supabase):
     ${migration.sql.split('\n').join('\n     ')}

━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
  `);
}

/**
 * Punto de entrada: comprueba cada migración y la aplica si hace falta.
 */
async function checkAndMigrate() {
  for (const migration of MIGRATIONS) {
    try {
      const applied = await migration.isApplied();
      if (applied) continue;

      console.log(`\n🔧 Migración pendiente: ${migration.name}`);

      const ok = await applyViaMgmtApi(migration.sql);
      if (ok) {
        console.log(`   ✅ Migración aplicada automáticamente.\n`);
      } else {
        // No hay SUPABASE_ACCESS_TOKEN; guiar al desarrollador
        printMigrationWarning(migration);
      }
    } catch (err) {
      printMigrationWarning(migration);
    }
  }
}

module.exports = { checkAndMigrate };
