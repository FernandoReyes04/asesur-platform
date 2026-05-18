import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

// https://vite.dev/config/
// Vercel sirve desde la raíz del dominio, por eso no se define `base`.
// Si en algún momento se vuelve a publicar en GitHub Pages, exportar
// VITE_BASE=/asesur-platform/ antes del build.
export default defineConfig({
  plugins: [react()],
  base: process.env.VITE_BASE || '/',
  server: {
    host: true,
    allowedHosts: true,
    proxy: {
      '/api': {
        target: 'http://localhost:4000',
        changeOrigin: true,
        secure: false,
      }
    }
  }
})