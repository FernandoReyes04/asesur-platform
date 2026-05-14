require('dotenv').config();
const { createClient } = require('@supabase/supabase-js');

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseKey = process.env.SUPABASE_KEY;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_KEY;

if (!supabaseUrl || !supabaseKey) {
  throw new Error('⚠️ Faltan las variables de entorno de Supabase');
}

// Cliente normal (anon key) — para operaciones del usuario
const supabase = createClient(supabaseUrl, supabaseKey);

// Cliente admin (service role key) — bypasea RLS, solo para operaciones del servidor
const supabaseAdmin = supabaseServiceKey
  ? createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    })
  : null;

module.exports = { supabase, supabaseAdmin };