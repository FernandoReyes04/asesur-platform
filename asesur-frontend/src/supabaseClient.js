import { createClient } from '@supabase/supabase-js'

// Las credenciales se leen desde variables de entorno (.env.local)
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY

if (!supabaseUrl || !supabaseKey) {
  throw new Error('⚠️ Faltan las variables de entorno VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en .env.local')
}

export const supabase = createClient(supabaseUrl, supabaseKey, {
  auth: {
    // 🔐 ESTO HACE LA MAGIA:
    // sessionStorage = La sesión muere al cerrar la pestaña/navegador.
    // localStorage (default) = La sesión vive para siempre.
    storage: sessionStorage, 
    
    // Configuraciones recomendadas para que funcione fluido
    autoRefreshToken: true,
    persistSession: true,
    detectSessionInUrl: true
  }
})