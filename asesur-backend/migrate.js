/**
 * Script de migración de base de datos — Asesur
 *
 * Uso:
 *   SUPABASE_ACCESS_TOKEN=<pat> node migrate.js
 *   o bien:
 *   node migrate.js <personal-access-token>
 *
 * Obtén tu token en: https://supabase.com/dashboard/account/tokens
 */

require('dotenv').config();

const SUPABASE_URL = process.env.SUPABASE_URL;
const ACCESS_TOKEN = process.env.SUPABASE_ACCESS_TOKEN || process.argv[2];

if (!SUPABASE_URL) {
  console.error('❌ Falta SUPABASE_URL en el .env');
  process.exit(1);
}
if (!ACCESS_TOKEN) {
  console.error(
    '❌ Se requiere un Personal Access Token de Supabase.\n\n' +
    '   1. Ve a https://supabase.com/dashboard/account/tokens\n' +
    '   2. Crea un token (nombre: "migrate" o similar)\n' +
    '   3. Ejecuta:\n' +
    '      node migrate.js <tu-token>\n'
  );
  process.exit(1);
}

const projectRef = SUPABASE_URL.match(/https:\/\/([^.]+)\.supabase\.co/)?.[1];
if (!projectRef) {
  console.error('❌ No se pudo extraer el project ref de SUPABASE_URL');
  process.exit(1);
}

// ------------------------------------------------------------------
// Migraciones: SQL idempotente (IF NOT EXISTS / ON CONFLICT)
// ------------------------------------------------------------------
const migrations = [
  {
    name: '001_add_recibos_vigencias',
    sql: `
ALTER TABLE public.polizas
  ADD COLUMN IF NOT EXISTS recibos_vigencias jsonb NOT NULL DEFAULT '[]'::jsonb;

COMMENT ON COLUMN public.polizas.recibos_vigencias IS
  'Array JSON con los periodos de cada recibo: [{inicio: date, fin: date}]';
    `.trim(),
  },
];

// ------------------------------------------------------------------
// Ejecuta una consulta vía Management API
// ------------------------------------------------------------------
async function runQuery(sql) {
  const url = `https://api.supabase.com/v1/projects/${projectRef}/database/query`;
  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${ACCESS_TOKEN}`,
    },
    body: JSON.stringify({ query: sql }),
  });

  const body = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(`HTTP ${res.status} — ${JSON.stringify(body)}`);
  }
  // PostgREST puede devolver 200 con error en el cuerpo
  if (body?.error) throw new Error(body.error);
  return body;
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------
(async () => {
  console.log(`\n🔄  Migraciones → proyecto: ${projectRef}\n`);

  let ok = 0;
  let fail = 0;

  for (const { name, sql } of migrations) {
    process.stdout.write(`  ▶  ${name} ... `);
    try {
      await runQuery(sql);
      console.log('✅  OK');
      ok++;
    } catch (err) {
      console.log(`❌  ERROR\n       ${err.message}`);
      fail++;
    }
  }

  const icon = fail === 0 ? '✅' : '⚠️ ';
  console.log(`\n${icon}  ${ok} OK · ${fail} error(es)\n`);
  process.exit(fail > 0 ? 1 : 0);
})();
