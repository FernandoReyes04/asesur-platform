import { useEffect, useState, useMemo } from 'react'
import { authFetch } from '../utils/authHeaders'
import GridSpinner from './GridSpinner'
import '../styles/NotificationsView.css'

const RECIBO_ESTADO_CONFIG = {
  pagado:     { label: 'Pagado',      icon: '', bg: '#dcfce7', text: '#166534', border: '#86efac' },
  activa:     { label: 'En Vigencia', icon: '', bg: '#dbeafe', text: '#1e40af', border: '#93c5fd' },
  expediente: { label: 'Expediente',  icon: '', bg: '#f3f4f6', text: '#374151', border: '#d1d5db' },
  pendiente:  { label: 'Pendiente',   icon: '', bg: '#fef9c3', text: '#854d0e', border: '#fde047' },
  por_pagar:  { label: 'Por Pagar',   icon: '', bg: '#f8fafc', text: '#64748b', border: '#e2e8f0' },
  cancelada:  { label: 'Cancelado',   icon: '', bg: '#f3f4f6', text: '#6b7280', border: '#d1d5db' },
  vencido:    { label: 'Vencido',     icon: '', bg: '#fee2e2', text: '#991b1b', border: '#fca5a5' },
}

// Calcula el estado real del recibo usando fechas — misma lógica que PolicyList
const computeReciboStatus = (item, estadoManual) => {
  if (estadoManual) return estadoManual
  const today = new Date().toISOString().split('T')[0]
  // Buscar el recibo que corresponde a recibo_inicio
  const rel = item.recibos_vigencias?.find(r => r.inicio === item.recibo_inicio)
    || { inicio: item.recibo_inicio, fin: item.recibo_fin, estado: item.estado }
  // Estado individual explícito
  if (rel.estado === 'pagado')    return 'pagado'
  if (rel.estado === 'cancelada') return 'cancelada'
  // Estado póliza tiene prioridad sobre fechas
  if (item.estado === 'pagado')    return 'pagado'
  if (item.estado === 'cancelada') return 'cancelada'
  // Lógica por fechas
  if (rel.fin   && rel.fin   < today) return 'vencido'
  if (rel.inicio && rel.inicio > today) return 'por_pagar'
  // Periodo vigente
  if (item.estado === 'activa')     return 'activa'
  if (item.estado === 'expediente') return 'expediente'
  return 'pendiente'
}

export default function NotificationsView() {
  const [allReceipts, setAllReceipts] = useState([])
  const [filteredReceipts, setFilteredReceipts] = useState([])
  const [loading, setLoading] = useState(true)

  // Filtros
  const [filterDate, setFilterDate]     = useState('')
  const [searchTerm, setSearchTerm]     = useState('')
  const [filterStatus, setFilterStatus] = useState('Todos')

  // Cobranza
  const [saving, setSaving] = useState(null)

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'

  useEffect(() => {
    authFetch(`${API_URL}/notifications/dashboard`)
      .then(res => res.json())
      .then(result => {
        const overdue  = (result.overdue  || []).map(i => ({ ...i, status: 'Vencido'    }))
        const upcoming = (result.upcoming || []).map(i => ({ ...i, status: 'Por Vencer' }))
        const combined = [...overdue, ...upcoming].sort(
          (a, b) => new Date(a.recibo_inicio) - new Date(b.recibo_inicio)
        )
        // Filtrar los ya pagados — no necesitan acción
        const sinPagados = combined.filter(item => {
          const match = (item.recibos_vigencias || []).find(r => r.inicio === item.recibo_inicio)
          return match?.estado !== 'pagado' && item.estado !== 'pagado'
        })
        setAllReceipts(sinPagados)
        setFilteredReceipts(sinPagados)
        setLoading(false)
      })
      .catch(err => {
        console.error(err)
        setLoading(false)
      })
  }, [])

  // --- FILTRADO ---
  const handleFilter = () => {
    let result = allReceipts
    if (filterDate)  result = result.filter(item => item.recibo_inicio === filterDate)
    if (searchTerm) {
      const term = searchTerm.toLowerCase()
      result = result.filter(item =>
        item.numero_poliza.toLowerCase().includes(term)  ||
        item.aseguradora.toLowerCase().includes(term)    ||
        item.clientes?.nombre?.toLowerCase().includes(term) ||
        item.clientes?.apellido?.toLowerCase().includes(term)
      )
    }
    if (filterStatus !== 'Todos') result = result.filter(item => item.status === filterStatus)
    setFilteredReceipts(result)
  }

  const clearFilters = () => {
    setFilterDate('')
    setSearchTerm('')
    setFilterStatus('Todos')
    setFilteredReceipts(allReceipts)
  }

  // --- COBRANZA: marcar recibo ---
  const handleMarkRecibo = async (item, newEstado) => {
    setSaving(item.id)
    const base = item.recibos_vigencias?.length > 0
      ? item.recibos_vigencias
      : [{ inicio: item.recibo_inicio, fin: item.recibo_fin, estado: 'pendiente' }]

    const recibos = base.map(r =>
      r.inicio === item.recibo_inicio ? { ...r, estado: newEstado } : r
    )
    if (!base.some(r => r.inicio === item.recibo_inicio)) {
      recibos[0] = { ...recibos[0], estado: newEstado }
    }

    // Calcular nuevo estado de la póliza según el resultado de todos los recibos
    const IMMUNE = ['activa', 'expediente', 'cancelada']
    let newPolizaEstado = item.estado
    if (newEstado === 'cancelada') {
      newPolizaEstado = 'cancelada'
    } else if (newEstado === 'pagado') {
      const todosPageados = recibos.every(r => r.estado === 'pagado')
      if (todosPageados) {
        newPolizaEstado = 'pagado'
      } else if (!IMMUNE.includes(item.estado)) {
        newPolizaEstado = 'activa'
      }
    } else if (newEstado === 'pendiente') {
      // Revertir: si la póliza estaba pagada/cancelada, volver a activa
      if (item.estado === 'pagado' || item.estado === 'cancelada') {
        newPolizaEstado = 'activa'
      }
    }

    // Payload explícito con solo los campos que acepta el schema
    const payload = {
      cliente_id:        item.cliente_id,
      numero_poliza:     item.numero_poliza,
      aseguradora:       item.aseguradora,
      tipo_poliza:       item.tipo_poliza,
      forma_pago:        item.forma_pago,
      vendedor:          item.vendedor,
      estado:            newPolizaEstado,
      poliza_inicio:     item.poliza_inicio,
      poliza_fin:        item.poliza_fin,
      recibo_inicio:     item.recibo_inicio,
      recibo_fin:        item.recibo_fin,
      prima_neta:        item.prima_neta,
      prima_total:       item.prima_total,
      numero_recibo:     item.numero_recibo,
      recibos_vigencias: recibos,
    }

    try {
      const res = await authFetch(`${API_URL}/polizas/${item.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}))
        throw new Error(errBody.details?.join(' | ') || errBody.error || 'Error al guardar')
      }
      if (newEstado === 'pagado') {
        // Quitar de la tabla — ya no necesita acción
        setAllReceipts(prev => prev.filter(i => i.id !== item.id))
        setFilteredReceipts(prev => prev.filter(i => i.id !== item.id))
      } else {
        const updateList = list => list.map(i =>
          i.id === item.id ? { ...i, recibos_vigencias: recibos, estado: newPolizaEstado } : i
        )
        setAllReceipts(prev => updateList(prev))
        setFilteredReceipts(prev => updateList(prev))
      }
    } catch (err) {
      alert(err.message)
    } finally {
      setSaving(null)
    }
  }

  // --- TIMELINE ---
  const timelineData = useMemo(() => {
    const groups = {}
    filteredReceipts.forEach(item => {
      const date = item.recibo_inicio
      if (!groups[date]) groups[date] = 0
      groups[date]++
    })
    return Object.keys(groups).sort().slice(0, 4).map(date => ({ date, count: groups[date] }))
  }, [filteredReceipts])

  const money = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val)

  if (loading) {
    return (
      <div style={{ height:'400px', display:'flex', flexDirection:'column', justifyContent:'center', alignItems:'center', gap:'20px' }}>
        <GridSpinner />
        <div style={{ color:'#64748b', fontSize:'14px', fontWeight:'500' }}>Cargando panel...</div>
      </div>
    )
  }

  return (
    <div className="notifications-container">

      <h2 className="page-title">Tablero de Control de Recibos</h2>

      {/* 1. FILTROS */}
      <div className="filters-card">
        <div className="filters-grid">
          <div>
            <label className="filter-label">Fecha de cobro</label>
            <input type="date" value={filterDate} onChange={e => setFilterDate(e.target.value)} className="filter-input" />
          </div>
          <div>
            <label className="filter-label">Buscar póliza o cliente</label>
            <input type="text" placeholder="Ej. 15025..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)} className="filter-input" />
          </div>
          <div>
            <label className="filter-label">Buscar por estatus</label>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value)} className="filter-input">
              <option>Todos</option>
              <option>Vencido</option>
              <option>Por Vencer</option>
            </select>
          </div>
          <div className="filter-buttons">
            <button onClick={handleFilter} className="btn-filter btn-search">BUSCAR</button>
            <button onClick={clearFilters} className="btn-filter btn-clear">✕ LIMPIAR FILTROS</button>
          </div>
        </div>
      </div>

      {/* 2. TIMELINE */}
      <div className="timeline-section">
        <h3 className="section-title">Calendario de recibos próximos a vencer</h3>
        {timelineData.length === 0 ? (
          <p className="empty-timeline">No hay datos para mostrar en la línea de tiempo.</p>
        ) : (
          <div className="timeline-container">
            <div className="timeline-line"></div>
            <div className="timeline-items">
              {timelineData.map((item, index) => {
                const colors = ['#fca5a5', '#fde047', '#86efac', '#a5b4fc']
                return (
                  <div key={index} className="timeline-item">
                    <div className="timeline-date">{item.date}</div>
                    <div className="timeline-count-label">({item.count} recibos)</div>
                    <div className="timeline-dot" style={{ background: colors[index % colors.length] }}></div>
                    <div className="timeline-footer">Vencen {item.count} pólizas</div>
                  </div>
                )
              })}
            </div>
          </div>
        )}
      </div>

      {/* 3. TABLA */}
      <div>
        <div className="table-header-row">
          <h3 className="section-title" style={{ margin:0, color:'#0f172a' }}>Detalle de Recibos</h3>
        </div>

        <div className="details-card">
          <table className="receipts-table">
            <thead>
              <tr>
                <th>Póliza</th>
                <th>Aseguradora</th>
                <th>Cliente</th>
                <th>Teléfono</th>
                <th>Fecha de Cobro</th>
                <th>Monto</th>
                <th>Estatus</th>
                <th>Cobranza</th>
              </tr>
            </thead>
            <tbody>
              {filteredReceipts.length === 0 ? (
                <tr><td colSpan="8" className="empty-message">No se encontraron recibos con los filtros actuales.</td></tr>
              ) : (
                filteredReceipts.map((item, i) => {
                  const cfgKey       = computeReciboStatus(item, null)
                  const cfg          = RECIBO_ESTADO_CONFIG[cfgKey] || RECIBO_ESTADO_CONFIG.pendiente
                  const isCancelled  = cfgKey === 'cancelada'
                  const isSavingThis = saving === item.id

                  return (
                    <tr key={i} style={{ background: isSavingThis ? '#f0f9ff' : undefined }}>
                      <td className="policy-cell">{item.numero_poliza}</td>
                      <td>{item.aseguradora}</td>
                      <td className="client-cell">{item.clientes?.nombre} {item.clientes?.apellido}</td>
                      <td>{item.clientes?.telefono || '-'}</td>
                      <td>{item.recibo_inicio}</td>
                      <td className="amount-cell">{money(item.prima_total)}</td>
                      <td>
                        <span style={{
                          display:'inline-flex', alignItems:'center', gap:'4px',
                          fontSize:'11px', fontWeight:'600', padding:'3px 8px', borderRadius:'6px',
                          color: cfg.text, background: cfg.bg, border:`1px solid ${cfg.border}`,
                        }}>
                          {cfg.icon} {cfg.label}
                        </span>
                      </td>
                      <td>
                        {isSavingThis ? (
                          <span style={{ fontSize:'11px', color:'#64748b' }}>Guardando...</span>
                        ) : isCancelled ? (
                          <button
                            onClick={() => handleMarkRecibo(item, 'pendiente')}
                            style={{ background:'#f1f5f9', border:'1px solid #cbd5e1', borderRadius:'6px', padding:'4px 12px', fontSize:'11px', cursor:'pointer', color:'#475569' }}
                          >↩ Revertir</button>
                        ) : (
                          <div style={{ display:'flex', gap:'6px' }}>
                            <button
                              onClick={() => handleMarkRecibo(item, 'pagado')}
                              style={{ background:'#dcfce7', border:'1px solid #86efac', borderRadius:'6px', padding:'4px 12px', fontSize:'11px', cursor:'pointer', color:'#166534', fontWeight:'700' }}
                            >✓ Pagado</button>
                            <button
                              onClick={() => handleMarkRecibo(item, 'cancelada')}
                              style={{ background:'#fee2e2', border:'1px solid #fca5a5', borderRadius:'6px', padding:'4px 12px', fontSize:'11px', cursor:'pointer', color:'#991b1b' }}
                            >✕ Cancelar</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  )
}
