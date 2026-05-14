import { useState, useEffect } from 'react'
import { supabase } from './supabaseClient'
import Dashboard from './components/Dashboard'
import Login from './components/Login'
import GridSpinner from './components/GridSpinner'
import './index.css'

const API_URL = import.meta.env.VITE_API_URL || 'https://asesur-platform.onrender.com/api'

// Estilos reutilizables
const cardStyle = {
  width: '100%', maxWidth: '420px', padding: '2.5rem',
  background: 'white', borderRadius: '14px', textAlign: 'center',
  boxShadow: '0 8px 30px rgba(0,0,0,0.12)',
}
const inputStyle = {
  padding: '12px 14px', borderRadius: '8px', border: '1px solid #e2e8f0',
  width: '100%', boxSizing: 'border-box', fontSize: '14px', outline: 'none',
}
const btnPrimary = {
  width: '100%', padding: '13px', background: '#003786', color: 'white',
  border: 'none', borderRadius: '8px', fontWeight: 'bold', fontSize: '15px',
  cursor: 'pointer', marginTop: '8px',
}
const btnSecondary = {
  background: 'none', border: 'none', color: '#3b82f6', cursor: 'pointer',
  fontWeight: 'bold', fontSize: '14px', marginTop: '18px',
}
const pageWrap = {
  display: 'flex', justifyContent: 'center', alignItems: 'center',
  height: '100vh', background: '#003786',
}

function App() {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)

  // VISTAS: 'login' | 'request_verify' | 'verify_sent' | 'register'
  //        | 'reset_request' | 'reset_sent' | 'reset_form'
  const [view, setView] = useState('login')

  // Paso 1: solicitar verificación de admin
  const [adminEmail, setAdminEmail] = useState('')
  const [step1Loading, setStep1Loading] = useState(false)
  const [step1Error, setStep1Error] = useState('')

  // Token de polling (devuelto por request-verify)
  const [adminToken, setAdminToken] = useState('')
  const [regData, setRegData] = useState({ email: '', password: '', nombre: '', rol: 'empleado' })
  const [regLoading, setRegLoading] = useState(false)
  const [regError, setRegError] = useState('')
  const [showPassword, setShowPassword] = useState(false)

  // ── RECUPERACIÓN DE CONTRASEÑA ──
  const [resetEmail, setResetEmail] = useState('')
  const [resetToken, setResetToken] = useState('')
  const [resetLoading, setResetLoading] = useState(false)
  const [resetError, setResetError] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showNewPassword, setShowNewPassword] = useState(false)

  // --- PERSISTENCIA DE SESIÓN ---
  useEffect(() => {
    let mounted = true

    const getSession = async () => {
      try {
        const { data: { session }, error } = await supabase.auth.getSession()
        if (error) throw error
        if (session && mounted) {
          localStorage.setItem('user_session', JSON.stringify({
            user: session.user, session, access_token: session.access_token,
          }))
          setUser(session.user)
        }
        if (mounted) setLoading(false)
      } catch {
        if (mounted) { setUser(null); setLoading(false) }
      }
    }

    getSession()

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return
      if (session) {
        localStorage.setItem('user_session', JSON.stringify({
          user: session.user, session, access_token: session.access_token,
        }))
        setUser(session.user)
      } else {
        localStorage.removeItem('user_session')
        setUser(null)
      }
      setLoading(false)
    })

    return () => { mounted = false; subscription.unsubscribe() }
  }, [])

  // Polling: cuando view='verify_sent', pregunta al backend cada 3s si ya se verificó
  useEffect(() => {
    if (view !== 'verify_sent' || !adminToken) return

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/auth/admin/check-token?token=${adminToken}`)
        const data = await res.json()
        if (data.verified) {
          clearInterval(interval)
          setView('register')
        }
        // Si el token expiró o no existe, vuelve al paso 1
        if (!data.exists && !data.verified) {
          clearInterval(interval)
          setStep1Error('El enlace expiró. Solicita uno nuevo.')
          setView('request_verify')
        }
      } catch {
        // Ignora errores de red transitorios
      }
    }, 3000)

    return () => clearInterval(interval)
  }, [view, adminToken])

  // Polling: cuando view='reset_sent', pregunta al backend cada 3s si ya se verificó
  useEffect(() => {
    if (view !== 'reset_sent' || !resetToken) return

    const interval = setInterval(async () => {
      try {
        const res = await fetch(`${API_URL}/auth/reset/check-token?token=${resetToken}`)
        const data = await res.json()
        if (data.verified) {
          clearInterval(interval)
          setView('reset_form')
        }
        if (!data.exists && !data.verified) {
          clearInterval(interval)
          setResetError('El enlace expiró. Solicita uno nuevo.')
          setView('reset_request')
        }
      } catch {
        // Ignora errores de red transitorios
      }
    }, 3000)

    return () => clearInterval(interval)
  }, [view, resetToken])

  // --- SOLICITAR RESET DE CONTRASEÑA ---
  const handleRequestReset = async (e) => {
    e.preventDefault()
    setResetError('')
    setResetLoading(true)
    try {
      const res = await fetch(`${API_URL}/auth/reset/request`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: resetEmail }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al enviar el correo.')
      setResetToken(data.token)
      setView('reset_sent')
    } catch (err) {
      setResetError(err.message)
    }
    setResetLoading(false)
  }

  // --- CONFIRMAR NUEVA CONTRASEÑA ---
  const handleConfirmReset = async (e) => {
    e.preventDefault()
    setResetError('')
    if (newPassword !== confirmPassword) {
      setResetError('Las contraseñas no coinciden.')
      return
    }
    if (newPassword.length < 6) {
      setResetError('La contraseña debe tener al menos 6 caracteres.')
      return
    }
    setResetLoading(true)
    try {
      const res = await fetch(`${API_URL}/auth/reset/confirm`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: resetToken, newPassword }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al actualizar la contraseña.')
      alert('Contraseña actualizada correctamente. Ingresa con tu nueva contraseña.')
      setView('login')
      setResetToken('')
      setResetEmail('')
      setNewPassword('')
      setConfirmPassword('')
    } catch (err) {
      setResetError(err.message)
    }
    setResetLoading(false)
  }

  // --- LOGOUT ---
  const handleLogout = async () => {
    setLoading(true)
    localStorage.removeItem('user_session')
    localStorage.removeItem('asesur_user_name')
    try { await supabase.auth.signOut() } catch {}
    setUser(null)
    setView('login')
    setLoading(false)
  }

  // --- PASO 1: Solicitar email de verificación ---
  const handleRequestVerify = async (e) => {
    e.preventDefault()
    setStep1Error('')
    setStep1Loading(true)
    try {
      const res = await fetch(`${API_URL}/auth/admin/request-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: adminEmail }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al enviar el email.')
      setAdminToken(data.token)   // guardamos el token para hacer polling
      setView('verify_sent')
    } catch (err) {
      setStep1Error(err.message)
    }
    setStep1Loading(false)
  }

  // --- PASO 3: Registrar empleado ---
  const handleRegisterEmployee = async (e) => {
    e.preventDefault()
    setRegError('')
    setRegLoading(true)
    try {
      const res = await fetch(`${API_URL}/auth/admin/register-employee`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ admin_token: adminToken, ...regData }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Error al crear la cuenta.')
      alert(`${data.message}`)
      setView('login')
      setRegData({ email: '', password: '', nombre: '', rol: 'empleado' })
      setAdminToken('')
    } catch (err) {
      setRegError(err.message)
    }
    setRegLoading(false)
  }

  // --- PANTALLA DE CARGA ---
  if (loading) {
    return (
      <div style={{ height: '100vh', display: 'flex', justifyContent: 'center',
        alignItems: 'center', background: '#003786', flexDirection: 'column', gap: '20px' }}>
        <GridSpinner />
        <div style={{ color: 'white', fontWeight: 'bold', fontFamily: 'sans-serif', letterSpacing: '1px' }}>
          CONECTANDO CON ASESUR...
        </div>
      </div>
    )
  }

  // DASHBOARD
  if (user) return <Dashboard user={user} onLogout={handleLogout} />

  // ── VISTA 1: Solicitar verificación (email del admin) ──
  if (view === 'request_verify') {
    return (
      <div style={pageWrap}>
        <div style={cardStyle}>
          <div style={{ fontSize: '44px', marginBottom: '12px' }}></div>
          <h2 style={{ color: '#0f172a', marginBottom: '8px', fontSize: '20px' }}>Verificación de Administrador</h2>
          <p style={{ color: '#64748b', fontSize: '14px', lineHeight: '1.6', marginBottom: '24px' }}>
            Ingresa tu correo de administrador. Te enviaremos un enlace para verificar tu identidad.
          </p>
          <form onSubmit={handleRequestVerify} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              type="email"
              placeholder="Tu correo de administrador"
              value={adminEmail}
              onChange={e => { setAdminEmail(e.target.value); setStep1Error('') }}
              style={inputStyle}
              required
              autoFocus
            />
            {step1Error && (
              <div style={{ background: '#fef2f2', color: '#dc2626', padding: '10px 12px',
                borderRadius: '6px', fontSize: '13px', textAlign: 'left' }}>
                {step1Error}
              </div>
            )}
            <button type="submit" disabled={step1Loading} style={btnPrimary}>
              {step1Loading ? 'Enviando...' : 'Enviar verificación →'}
            </button>
          </form>
          <button onClick={() => { setView('login'); setStep1Error('') }} style={btnSecondary}>
            ← Cancelar
          </button>
        </div>
      </div>
    )
  }

  // ── VISTA 2: Email enviado — esperar verificación ──
  if (view === 'verify_sent') {
    return (
      <div style={pageWrap}>
        <div style={cardStyle}>
          <div style={{ fontSize: '52px', marginBottom: '16px' }}></div>
          <h2 style={{ color: '#0f172a', marginBottom: '10px', fontSize: '20px' }}>Revisa tu correo</h2>
          <p style={{ color: '#64748b', fontSize: '14px', lineHeight: '1.7', marginBottom: '12px' }}>
            Enviamos un enlace de verificación a <strong>{adminEmail}</strong>.
          </p>
          <p style={{ color: '#64748b', fontSize: '14px', lineHeight: '1.7', marginBottom: '28px' }}>
            Haz clic en el enlace del correo y regresa a esta pantalla para continuar con el registro.
          </p>
          <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px',
            padding: '14px', fontSize: '13px', color: '#1e40af', marginBottom: '20px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%',
              background: '#3b82f6', animation: 'pulse 1.4s ease-in-out infinite' }} />
            Esperando verificación… la plataforma se actualizará sola.
          </div>
          <p style={{ color: '#94a3b8', fontSize: '12px', marginBottom: '16px' }}>
            El enlace expira en <strong>15 minutos</strong>.
          </p>
          <button onClick={() => setView('login')} style={btnSecondary}>
            ← Cancelar
          </button>
          <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.3} }`}</style>
        </div>
      </div>
    )
  }

  // ── VISTA 3: Formulario de registro (llegó desde el email con admin_token) ──
  if (view === 'register') {
    return (
      <div style={pageWrap}>
        <div style={{ ...cardStyle, maxWidth: '460px' }}>
          <div style={{ background: '#003786', margin: '-2.5rem -2.5rem 1.5rem', padding: '20px',
            borderRadius: '14px 14px 0 0' }}>
            <div style={{ fontSize: '32px' }}></div>
            <h2 style={{ color: 'white', margin: '6px 0 0', fontSize: '18px' }}>Crear Cuenta de Empleado</h2>
          </div>
          <form onSubmit={handleRegisterEmployee} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              placeholder="Nombre Completo"
              value={regData.nombre}
              onChange={e => setRegData({ ...regData, nombre: e.target.value })}
              style={inputStyle}
              required
            />
            <input
              type="email"
              placeholder="Correo del empleado"
              value={regData.email}
              onChange={e => setRegData({ ...regData, email: e.target.value })}
              style={inputStyle}
              required
            />
            {/* Password con toggle */}
            <div style={{ position: 'relative' }}>
              <input
                type={showPassword ? 'text' : 'password'}
                placeholder="Contraseña"
                value={regData.password}
                onChange={e => setRegData({ ...regData, password: e.target.value })}
                style={{ ...inputStyle, paddingRight: '44px' }}
                minLength={6}
                required
              />
              <button type="button" onClick={() => setShowPassword(!showPassword)}
                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: 0 }}>
                {showPassword
                  ? <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  : <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                }
              </button>
            </div>
            {/* Selector de Rol */}
            <select
              value={regData.rol}
              onChange={e => setRegData({ ...regData, rol: e.target.value })}
              style={{ ...inputStyle, background: 'white', cursor: 'pointer' }}
              required
            >
              <option value="empleado">Empleado</option>
              <option value="admin">Administrador</option>
            </select>

            {regError && (
              <div style={{ background: '#fef2f2', color: '#dc2626', padding: '10px 12px',
                borderRadius: '6px', fontSize: '13px', textAlign: 'left' }}>
                {regError}
              </div>
            )}
            <button type="submit" disabled={regLoading}
              style={{ ...btnPrimary, background: regLoading ? '#94a3b8' : '#003786' }}>
              {regLoading ? 'Creando cuenta...' : 'Crear Cuenta →'}
            </button>
          </form>
          <button onClick={() => setView('login')} style={btnSecondary}>← Cancelar</button>
        </div>
      </div>
    )
  }

  // ── VISTA: Solicitar recuperación de contraseña ──
  if (view === 'reset_request') {
    return (
      <div style={pageWrap}>
        <div style={cardStyle}>
          <div style={{ fontSize: '44px', marginBottom: '12px' }}></div>
          <h2 style={{ color: '#0f172a', marginBottom: '8px', fontSize: '20px' }}>Recuperar Contraseña</h2>
          <p style={{ color: '#64748b', fontSize: '14px', lineHeight: '1.6', marginBottom: '24px' }}>
            Ingresa tu correo y te enviaremos un enlace para restablecer tu contraseña.
          </p>
          <form onSubmit={handleRequestReset} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <input
              type="email"
              placeholder="Tu correo registrado"
              value={resetEmail}
              onChange={e => { setResetEmail(e.target.value); setResetError('') }}
              style={inputStyle}
              required
              autoFocus
            />
            {resetError && (
              <div style={{ background: '#fef2f2', color: '#dc2626', padding: '10px 12px',
                borderRadius: '6px', fontSize: '13px', textAlign: 'left' }}>
                {resetError}
              </div>
            )}
            <button type="submit" disabled={resetLoading} style={btnPrimary}>
              {resetLoading ? 'Enviando...' : 'Enviar enlace de recuperación →'}
            </button>
          </form>
          <button onClick={() => { setView('login'); setResetError('') }} style={btnSecondary}>
            ← Volver al Login
          </button>
        </div>
      </div>
    )
  }

  // ── VISTA: Correo enviado — esperar clic en el enlace ──
  if (view === 'reset_sent') {
    return (
      <div style={pageWrap}>
        <div style={cardStyle}>
          <div style={{ fontSize: '52px', marginBottom: '16px' }}></div>
          <h2 style={{ color: '#0f172a', marginBottom: '10px', fontSize: '20px' }}>Revisa tu correo</h2>
          <p style={{ color: '#64748b', fontSize: '14px', lineHeight: '1.7', marginBottom: '12px' }}>
            Enviamos un enlace de recuperación a <strong>{resetEmail}</strong>.
          </p>
          <p style={{ color: '#64748b', fontSize: '14px', lineHeight: '1.7', marginBottom: '28px' }}>
            Haz clic en el botón del correo y regresa aquí. La plataforma se actualizará automáticamente.
          </p>
          <div style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '8px',
            padding: '14px', fontSize: '13px', color: '#1e40af', marginBottom: '20px',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}>
            <span style={{ display: 'inline-block', width: '10px', height: '10px', borderRadius: '50%',
              background: '#3b82f6', animation: 'pulse 1.4s ease-in-out infinite' }} />
            Esperando verificación… la plataforma se actualizará sola.
          </div>
          <p style={{ color: '#94a3b8', fontSize: '12px', marginBottom: '16px' }}>
            El enlace expira en <strong>15 minutos</strong>.
          </p>
          <button onClick={() => setView('login')} style={btnSecondary}>
            ← Cancelar
          </button>
          <style>{`@keyframes pulse { 0%,100%{opacity:1} 50%{opacity:.3} }`}</style>
        </div>
      </div>
    )
  }

  // ── VISTA: Formulario de nueva contraseña ──
  if (view === 'reset_form') {
    return (
      <div style={pageWrap}>
        <div style={{ ...cardStyle, maxWidth: '420px' }}>
          <div style={{ background: '#003786', margin: '-2.5rem -2.5rem 1.5rem', padding: '20px',
            borderRadius: '14px 14px 0 0' }}>
            <div style={{ fontSize: '32px' }}></div>
            <h2 style={{ color: 'white', margin: '6px 0 0', fontSize: '18px' }}>Nueva Contraseña</h2>
          </div>
          <p style={{ color: '#64748b', fontSize: '14px', lineHeight: '1.6', marginBottom: '20px' }}>
            Escribe tu nueva contraseña. Debe tener al menos 6 caracteres.
          </p>
          <form onSubmit={handleConfirmReset} style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div style={{ position: 'relative' }}>
              <input
                type={showNewPassword ? 'text' : 'password'}
                placeholder="Nueva contraseña"
                value={newPassword}
                onChange={e => { setNewPassword(e.target.value); setResetError('') }}
                style={{ ...inputStyle, paddingRight: '44px' }}
                minLength={6}
                required
                autoFocus
              />
              <button type="button" onClick={() => setShowNewPassword(!showNewPassword)}
                style={{ position: 'absolute', right: '12px', top: '50%', transform: 'translateY(-50%)',
                  background: 'none', border: 'none', cursor: 'pointer', color: '#64748b', padding: 0 }}>
                {showNewPassword
                  ? <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                  : <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>
                }
              </button>
            </div>
            <input
              type="password"
              placeholder="Confirmar nueva contraseña"
              value={confirmPassword}
              onChange={e => { setConfirmPassword(e.target.value); setResetError('') }}
              style={inputStyle}
              minLength={6}
              required
            />
            {resetError && (
              <div style={{ background: '#fef2f2', color: '#dc2626', padding: '10px 12px',
                borderRadius: '6px', fontSize: '13px', textAlign: 'left' }}>
                {resetError}
              </div>
            )}
            <button type="submit" disabled={resetLoading}
              style={{ ...btnPrimary, background: resetLoading ? '#94a3b8' : '#003786' }}>
              {resetLoading ? 'Actualizando...' : 'Guardar nueva contraseña →'}
            </button>
          </form>
        </div>
      </div>
    )
  }

  // ── LOGIN (vista por defecto) ──
  return (
    <div>
      <Login
        onLogin={() => {}}
        onForgotPassword={() => { setResetEmail(''); setResetError(''); setView('reset_request') }}
      />
      <div style={{ position: 'fixed', bottom: '20px', right: '20px', zIndex: 1000 }}>
        <button
          onClick={() => { setView('request_verify'); setStep1Error(''); setAdminEmail('') }}
          style={{ padding: '10px 20px', background: 'white', color: '#0f172a',
            border: '1px solid #e2e8f0', borderRadius: '30px',
            boxShadow: '0 4px 10px rgba(0,0,0,0.1)', cursor: 'pointer',
            fontWeight: 'bold', fontSize: '13px' }}
        >
          ¿Crear nueva cuenta? Acceso Admin →
        </button>
      </div>
    </div>
  )
}

export default App
