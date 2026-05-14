import { useEffect, useState } from 'react'
import { authFetch } from '../utils/authHeaders'
import { supabase } from '../supabaseClient'
import '../styles/ConfigView.css'

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'

// ---- helpers ----
function RoleBadge({ rol }) {
  const isAdmin = rol === 'admin'
  return (
    <span className={`role-badge ${isAdmin ? 'role-badge-admin' : 'role-badge-employee'}`}>
      {isAdmin ? 'Administrador' : 'Empleado/a'}
    </span>
  )
}

// ---- Tab: Equipo de Trabajo ----
function TeamTab({ currentUserId }) {
  const [employees, setEmployees] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [editingId, setEditingId] = useState(null)
  const [editForm, setEditForm] = useState({ nombre: '', email: '', rol: '' })
  const [saving, setSaving] = useState(false)

  const fetchEmployees = async () => {
    setLoading(true)
    setError(null)
    try {
      const res = await authFetch(`${API_URL}/config/employees`)
      if (!res.ok) throw new Error('Error al cargar empleados.')
      const data = await res.json()
      setEmployees(data)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchEmployees()
  }, [])

  const startEdit = (emp) => {
    setEditingId(emp.id)
    setEditForm({ nombre: emp.nombre || '', email: emp.email || '', rol: emp.rol || 'Empleado/a' })
  }

  const cancelEdit = () => {
    setEditingId(null)
    setEditForm({ nombre: '', email: '', rol: '' })
  }

  const saveEdit = async (id) => {
    if (!editForm.nombre.trim()) {
      alert('El nombre no puede estar vacio.')
      return
    }
    setSaving(true)
    try {
      const res = await authFetch(`${API_URL}/config/employees/${id}`, {
        method: 'PUT',
        body: JSON.stringify({ nombre: editForm.nombre.trim(), email: editForm.email.trim(), rol: editForm.rol })
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Error al guardar.')
      }
      setEmployees(prev =>
        prev.map(e => e.id === id ? { ...e, nombre: editForm.nombre.trim(), email: editForm.email.trim(), rol: editForm.rol } : e)
      )
      cancelEdit()
    } catch (err) {
      alert(err.message)
    } finally {
      setSaving(false)
    }
  }

  const deactivate = async (id, nombre) => {
    if (!window.confirm(`Desactivar al usuario "${nombre}"? Esta accion bloqueara su acceso al sistema.`)) return
    try {
      const res = await authFetch(`${API_URL}/config/employees/${id}`, { method: 'DELETE' })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Error al desactivar.')
      }
      setEmployees(prev => prev.filter(e => e.id !== id))
    } catch (err) {
      alert(err.message)
    }
  }

  if (loading) return <p className="config-empty">Cargando equipo...</p>
  if (error) return <p className="config-error">{error}</p>

  return (
    <div className="config-section">
      <h2 className="config-section-title">Equipo de Trabajo</h2>
      {employees.length === 0 ? (
        <p className="config-empty">No hay usuarios registrados.</p>
      ) : (
        <table className="config-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Correo</th>
              <th>Rol</th>
              <th>Acciones</th>
            </tr>
          </thead>
          <tbody>
            {employees.map(emp => (
              editingId === emp.id ? (
                <tr key={emp.id} className="config-edit-row">
                  <td colSpan={3}>
                    <div className="config-edit-inputs">
                      <input
                        type="text"
                        value={editForm.nombre}
                        onChange={e => setEditForm(f => ({ ...f, nombre: e.target.value }))}
                        placeholder="Nombre"
                        style={{ minWidth: '140px' }}
                      />
                      <input
                        type="email"
                        value={editForm.email}
                        onChange={e => setEditForm(f => ({ ...f, email: e.target.value }))}
                        placeholder="Correo"
                        style={{ minWidth: '200px' }}
                      />
                      <select
                        value={editForm.rol}
                        onChange={e => setEditForm(f => ({ ...f, rol: e.target.value }))}
                      >
                        <option value="admin">Administrador</option>
                        <option value="Empleado/a">Empleado/a</option>
                      </select>
                    </div>
                  </td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button
                        className="config-btn config-btn-save"
                        onClick={() => saveEdit(emp.id)}
                        disabled={saving}
                      >
                        {saving ? 'Guardando...' : 'Guardar'}
                      </button>
                      <button className="config-btn config-btn-secondary" onClick={cancelEdit}>
                        Cancelar
                      </button>
                    </div>
                  </td>
                </tr>
              ) : (
                <tr key={emp.id}>
                  <td>{emp.nombre || '—'}</td>
                  <td>{emp.email}</td>
                  <td><RoleBadge rol={emp.rol} /></td>
                  <td>
                    <div style={{ display: 'flex', gap: '6px' }}>
                      <button className="config-btn config-btn-primary" onClick={() => startEdit(emp)}>
                        Editar
                      </button>
                      {emp.id !== currentUserId && (
                        <button
                          className="config-btn config-btn-danger"
                          onClick={() => deactivate(emp.id, emp.nombre)}
                        >
                          Desactivar
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

// ---- Catalog Card ----
function CatalogCard({ title, catalogKey, items, onUpdate }) {
  const [inputValue, setInputValue] = useState('')
  const [saving, setSaving] = useState(false)

  const persist = async (newItems) => {
    setSaving(true)
    try {
      const res = await authFetch(`${API_URL}/config/catalogs/${catalogKey}`, {
        method: 'PUT',
        body: JSON.stringify({ items: newItems })
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Error al guardar catalogo.')
      }
      onUpdate(catalogKey, newItems)
    } catch (err) {
      alert(err.message)
    } finally {
      setSaving(false)
    }
  }

  const handleAdd = () => {
    const trimmed = inputValue.trim()
    if (!trimmed) return
    if (items.includes(trimmed)) {
      alert('Este elemento ya existe en el catalogo.')
      return
    }
    persist([...items, trimmed])
    setInputValue('')
  }

  const handleRemove = (item) => {
    persist(items.filter(i => i !== item))
  }

  const handleKeyDown = (e) => {
    if (e.key === 'Enter') handleAdd()
  }

  return (
    <div className="catalog-card">
      <h3 className="catalog-card-title">{title}</h3>
      <ul className="catalog-list">
        {items.map(item => (
          <li key={item} className="catalog-item">
            <span>{item}</span>
            <button
              className="catalog-item-remove"
              onClick={() => handleRemove(item)}
              disabled={saving}
              title="Eliminar"
            >
              x
            </button>
          </li>
        ))}
        {items.length === 0 && (
          <li style={{ color: '#94a3b8', fontSize: '13px', padding: '6px 0' }}>Sin elementos.</li>
        )}
      </ul>
      <div className="catalog-add-row">
        <input
          type="text"
          value={inputValue}
          onChange={e => setInputValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Nuevo elemento..."
          disabled={saving}
        />
        <button className="catalog-add-btn" onClick={handleAdd} disabled={saving}>
          {saving ? '...' : 'Agregar'}
        </button>
      </div>
    </div>
  )
}

// ---- Tab: Catalogos ----
function CatalogsTab() {
  const [catalogs, setCatalogs] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  useEffect(() => {
    const fetch_ = async () => {
      setLoading(true)
      setError(null)
      try {
        const res = await authFetch(`${API_URL}/config/catalogs`)
        if (!res.ok) throw new Error('Error al cargar catalogos.')
        const data = await res.json()
        setCatalogs(data)
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    fetch_()
  }, [])

  const handleUpdate = (key, newItems) => {
    setCatalogs(prev => ({ ...prev, [key]: newItems }))
  }

  if (loading) return <p className="config-empty">Cargando catalogos...</p>
  if (error) return <p className="config-error">{error}</p>
  if (!catalogs) return null

  return (
    <div className="catalog-grid">
      <CatalogCard
        title="Tipos de Poliza"
        catalogKey="tipos_poliza"
        items={catalogs.tipos_poliza || []}
        onUpdate={handleUpdate}
      />
      <CatalogCard
        title="Formas de Pago"
        catalogKey="formas_pago"
        items={catalogs.formas_pago || []}
        onUpdate={handleUpdate}
      />
      <CatalogCard
        title="Vendedores"
        catalogKey="vendedores"
        items={catalogs.vendedores || []}
        onUpdate={handleUpdate}
      />
      <CatalogCard
        title="Aseguradoras"
        catalogKey="aseguradoras"
        items={catalogs.aseguradoras || []}
        onUpdate={handleUpdate}
      />
    </div>
  )
}

// ---- Tab: Notificaciones ----
function NotificationsTab() {
  const [currentEmail, setCurrentEmail] = useState('')
  const [inputEmail, setInputEmail] = useState('')
  const [editing, setEditing] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [successMsg, setSuccessMsg] = useState('')

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const res = await authFetch(`${API_URL}/config`)
        if (!res.ok) throw new Error('Error al cargar configuracion.')
        const data = await res.json()
        setCurrentEmail(data.email || data.notification_email || '')
      } catch (err) {
        setError(err.message)
      } finally {
        setLoading(false)
      }
    }
    fetchConfig()
  }, [])

  const startEdit = () => {
    setInputEmail(currentEmail)
    setEditing(true)
    setSuccessMsg('')
    setError(null)
  }

  const cancelEdit = () => {
    setEditing(false)
    setInputEmail('')
  }

  const handleSave = async () => {
    if (!inputEmail.trim()) {
      setError('El correo no puede estar vacio.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      const res = await authFetch(`${API_URL}/config`, {
        method: 'PUT',
        body: JSON.stringify({ email: inputEmail.trim(), time: '09:00' })
      })
      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        throw new Error(body.error || 'Error al guardar.')
      }
      setCurrentEmail(inputEmail.trim())
      setEditing(false)
      setSuccessMsg('Correo de notificaciones actualizado correctamente.')
    } catch (err) {
      setError(err.message)
    } finally {
      setSaving(false)
    }
  }

  if (loading) return <p className="config-empty">Cargando configuracion...</p>

  return (
    <div className="config-section config-notif-card">
      <h2 className="config-section-title">Notificaciones Automaticas</h2>
      <p className="config-notif-label">Correo para el reporte diario de renovaciones (09:00 AM).</p>

      {!editing ? (
        <>
          <div className="config-notif-email-display">
            {currentEmail || 'No configurado'}
          </div>
          {successMsg && (
            <p style={{ color: '#166534', fontSize: '13px', marginBottom: '10px' }}>{successMsg}</p>
          )}
          <button className="config-btn config-btn-primary" onClick={startEdit}>
            Cambiar correo
          </button>
        </>
      ) : (
        <div className="config-notif-form">
          <input
            type="email"
            value={inputEmail}
            onChange={e => setInputEmail(e.target.value)}
            placeholder="correo@ejemplo.com"
            autoFocus
          />
          {error && <p className="config-error">{error}</p>}
          <div className="config-notif-actions">
            <button
              className="config-btn config-btn-save"
              onClick={handleSave}
              disabled={saving}
            >
              {saving ? 'Guardando...' : 'Guardar'}
            </button>
            <button className="config-btn config-btn-secondary" onClick={cancelEdit}>
              Cancelar
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

// ---- Main Component ----
const TABS = [
  { key: 'team', label: 'Equipo de Trabajo' },
  { key: 'catalogs', label: 'Catalogos' },
  { key: 'notifications', label: 'Notificaciones' }
]

export default function ConfigView({ user }) {
  const [activeTab, setActiveTab] = useState('team')
  const [rol, setRol] = useState(null)
  const [checkingRol, setCheckingRol] = useState(true)

  useEffect(() => {
    if (!user?.id) { setCheckingRol(false); return }
    supabase
      .from('profiles')
      .select('rol')
      .eq('id', user.id)
      .maybeSingle()
      .then(({ data }) => {
        setRol(data?.rol || null)
        setCheckingRol(false)
      })
  }, [user])

  if (checkingRol) return <p style={{ padding: '40px', color: '#64748b', textAlign: 'center' }}>Verificando acceso...</p>

  if (rol !== 'admin') {
    return (
      <div className="config-denied">
        <div className="config-denied-icon" aria-hidden="true">
          <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="1.5">
            <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
            <path d="M7 11V7a5 5 0 0 1 10 0v4" />
          </svg>
        </div>
        <h2>Acceso Restringido</h2>
        <p>Esta seccion es exclusiva para administradores.</p>
      </div>
    )
  }

  const currentUserId = user?.id

  return (
    <div className="config-container">
      <div className="config-tabs">
        {TABS.map(tab => (
          <button
            key={tab.key}
            className={`config-tab ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => setActiveTab(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'team' && <TeamTab currentUserId={currentUserId} />}
      {activeTab === 'catalogs' && <CatalogsTab />}
      {activeTab === 'notifications' && <NotificationsTab />}
    </div>
  )
}
