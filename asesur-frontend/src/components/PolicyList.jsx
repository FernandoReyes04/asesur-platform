import { useState, useEffect } from 'react'
import { authFetch } from '../utils/authHeaders'
import '../styles/RecordsView.css'

const DEFAULT_CATALOGS = {
  aseguradoras: ['Banorte', 'Atlas', 'Qualitas', 'Inbursa', 'General de Seguros', 'Latino', 'HDI', 'Axa'],
  tipos_poliza: ['Seguro de Vida', 'Seguro de Auto', 'Seguro de Gastos Médicos Mayores', 'Seguro de Daños', 'Plan Personal de Retiro'],
  vendedores: ['Oficina'],
}

const RECIBOS_POR_FORMA_PAGO = {
  'Mensual': 12,
  'Bimestral': 6,
  'Trimestral': 4,
  'Cuatrimestral': 3,
  'Semestral': 2,
  'Anual': 1,
}

const MESES_POR_FORMA_PAGO = {
  'Mensual': 1,
  'Bimestral': 2,
  'Trimestral': 3,
  'Cuatrimestral': 4,
  'Semestral': 6,
  'Anual': 12,
}

const buildEmptyRecibos = (count) =>
  Array.from({ length: count }, () => ({ inicio: '', fin: '', estado: 'pendiente' }))

const addMonths = (dateStr, months) => {
  if (!dateStr) return ''
  const [y, m, d] = dateStr.split('-').map(Number)
  const result = new Date(y, m - 1 + months, d)
  const ry = result.getFullYear()
  const rm = String(result.getMonth() + 1).padStart(2, '0')
  const rd = String(result.getDate()).padStart(2, '0')
  return `${ry}-${rm}-${rd}`
}

const autoGenerateRecibos = (primerInicio, formaPago, count) => {
  if (!primerInicio) return buildEmptyRecibos(count)
  const interval = MESES_POR_FORMA_PAGO[formaPago] || 1
  return Array.from({ length: count }, (_, i) => ({
    inicio: addMonths(primerInicio, i * interval),
    fin:    addMonths(primerInicio, (i + 1) * interval),
    estado: 'pendiente',
  }))
}

const RECIBO_ESTADO_CONFIG = {
  pagado:     { label: 'Pagado',      icon: '', bg: '#dcfce7', text: '#166534', border: '#86efac' },
  activa:     { label: 'En Vigencia', icon: '', bg: '#dbeafe', text: '#1e40af', border: '#93c5fd' },
  expediente: { label: 'Expediente',  icon: '', bg: '#f3f4f6', text: '#374151', border: '#d1d5db' },
  pendiente:  { label: 'Pendiente',   icon: '', bg: '#fef9c3', text: '#854d0e', border: '#fde047' },
  por_pagar:  { label: 'Por Pagar',   icon: '', bg: '#f8fafc', text: '#64748b', border: '#e2e8f0' },
  vencido:    { label: 'Vencido',     icon: '', bg: '#fee2e2', text: '#991b1b', border: '#fca5a5' },
  cancelada:  { label: 'Cancelado',   icon: '', bg: '#f3f4f6', text: '#6b7280', border: '#d1d5db' },
}

const getReciboEstado = (recibo, polizaEstado) => {
  const today = new Date().toISOString().split('T')[0]
  if (!recibo.inicio || !recibo.fin) return 'por_pagar'
  // Estado individual tiene prioridad absoluta
  if (recibo.estado === 'pagado')    return 'pagado'
  if (recibo.estado === 'cancelada') return 'cancelada'
  if (recibo.estado === 'vencido')   return 'vencido'
  // Estado de la póliza tiene prioridad sobre fechas
  // (si la póliza está pagada o cancelada, todos sus recibos lo reflejan)
  if (polizaEstado === 'pagado')    return 'pagado'
  if (polizaEstado === 'cancelada') return 'cancelada'
  // Lógica automática por fechas
  if (recibo.fin < today)    return 'vencido'
  if (recibo.inicio > today) return 'por_pagar'
  // Periodo actualmente vigente: inferir del estado de la póliza
  if (polizaEstado === 'vencido')    return 'vencido'
  if (polizaEstado === 'activa')     return 'activa'
  if (polizaEstado === 'expediente') return 'expediente'
  return 'pendiente'
}

// Deriva el estado efectivo de la póliza a partir de sus recibos
// (resuelve datos históricos donde poliza.estado quedó desincronizado)
const derivePolizaEstado = (poliza) => {
  const recibos = poliza.recibos_vigencias || []
  if (recibos.length === 0) return poliza.estado
  if (recibos.every(r => r.estado === 'pagado')) return 'pagado'
  if (recibos.every(r => r.estado === 'cancelada')) return 'cancelada'
  if (poliza.estado === 'pagado' && !recibos.every(r => r.estado === 'pagado')) return 'activa'
  return poliza.estado
}

export default function RecordsView() {
  const [searchTerm, setSearchTerm] = useState('')
  const [results, setResults] = useState([])
  const [loading, setLoading] = useState(false)
  const [expandedClientId, setExpandedClientId] = useState(null)

  const [selectedRecord, setSelectedRecord] = useState(null)
  const [isEditing, setIsEditing] = useState(false)
  const [editFormData, setEditFormData] = useState({})
  const [editRecibos, setEditRecibos] = useState([])

  // 1. URL DINÁMICA (Localhost o Nube)
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

  const [catalogs, setCatalogs] = useState(DEFAULT_CATALOGS)

  useEffect(() => {
    authFetch(`${API_URL}/config/catalogs`)
      .then(r => r.ok ? r.json() : null)
      .then(data => { if (data) setCatalogs(data) })
      .catch(() => {})
  }, [API_URL])

  useEffect(() => { handleSearch('') }, [])

  const handleSearch = async (term) => {
    setSearchTerm(term)
    setLoading(true)
    try {
      // 2. CORRECCIÓN DE ENDPOINT:
      // Cambiamos '/api/records/search' (que no existe) por '/api/clientes/search'
      // Si no hay término, traemos todos los clientes ('/clientes')
      const endpoint = term 
        ? `${API_URL}/clientes/search?q=${term}` 
        : `${API_URL}/clientes`;

      const response = await authFetch(endpoint)
      
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new Error('Sesión expirada. Por favor, inicia sesión nuevamente.')
        }
        throw new Error(`Error del servidor: ${response.status}`)
      }
      
      const data = await response.json()
      // Aseguramos que sea un array
      const lista = Array.isArray(data) ? data : (data.data || []);
      setResults(lista)
      setExpandedClientId(null) 
    } catch (error) { 
      console.error('Error en búsqueda:', error)
      // No mostramos alert si es 404 (simplemente no hay resultados)
      if (!error.message.includes('404')) {
         // alert(error.message) // Opcional
      }
      setResults([])
    } finally { 
      setLoading(false) 
    }
  }

  const toggleExpand = (clientId) => {
      setExpandedClientId(expandedClientId === clientId ? null : clientId)
  }

  // --- FUNCIÓN: ELIMINAR PÓLIZA ---
  const handleDeletePolicy = async (policyId) => {
    const confirmDelete = window.confirm(
        "¿Estás seguro de que quieres ELIMINAR esta póliza?\n\nEsta acción la borrará permanentemente de la base de datos y NO se puede deshacer."
    );

    if (!confirmDelete) return;

    try {
      setLoading(true);
      // Usamos API_URL dinámica
      const response = await authFetch(`${API_URL}/polizas/${policyId}`, {
        method: 'DELETE',
      });

      if (!response.ok) throw new Error("No se pudo eliminar la póliza.");

      alert("Póliza eliminada correctamente.");
      handleSearch(searchTerm); // Recargamos

    } catch (error) {
      alert("Error: " + error.message);
    } finally {
      setLoading(false);
    }
  }

  const openModal = (poliza, cliente) => {
    setSelectedRecord({ poliza, cliente })
    setIsEditing(false)
    setEditFormData(poliza)
    // Inicializar recibos: usar el array si existe, o construir uno del recibo simple
    const recibosExistentes = poliza.recibos_vigencias && poliza.recibos_vigencias.length > 0
      ? poliza.recibos_vigencias
      : [{ inicio: poliza.recibo_inicio || '', fin: poliza.recibo_fin || '' }]
    setEditRecibos(recibosExistentes)
  }

  const handleEditFormaPagoChange = (forma_pago) => {
    const count = RECIBOS_POR_FORMA_PAGO[forma_pago] || 1
    setEditFormData(prev => ({ ...prev, forma_pago }))
    // Recalcular recibos si ya hay fecha de inicio; si no, redimensionar
    setEditRecibos(prev => {
      const primerInicio = prev[0]?.inicio
      if (primerInicio) return autoGenerateRecibos(primerInicio, forma_pago, count)
      if (count === prev.length) return prev
      if (count > prev.length) return [...prev, ...buildEmptyRecibos(count - prev.length)]
      return prev.slice(0, count)
    })
  }

  const handleEditReciboChange = (index, field, value) => {
    setEditRecibos(prev => {
      // Al cambiar el inicio del primer recibo → auto-llenar todos
      if (index === 0 && field === 'inicio') {
        const count = prev.length
        return autoGenerateRecibos(value, editFormData.forma_pago, count)
      }
      // Edición manual libre para cualquier otro campo
      const updated = [...prev]
      updated[index] = { ...updated[index], [field]: value }
      return updated
    })
  }

  const handleSaveChanges = async () => {
    try {
      const numRecibos = editRecibos.length
      const payload = {
        ...editFormData,
        recibos_vigencias: editRecibos,
        recibo_inicio: editRecibos[0]?.inicio || '',
        recibo_fin: editRecibos[numRecibos - 1]?.fin || '',
        numero_recibo: `1/${numRecibos}`,
      }

      const response = await authFetch(`${API_URL}/polizas/${selectedRecord.poliza.id}`, {
        method: 'PUT',
        body: JSON.stringify(payload)
      })

      if (!response.ok) throw new Error("Error al actualizar")
      alert("Póliza actualizada correctamente")

      setSelectedRecord({ ...selectedRecord, poliza: { ...payload } })
      setIsEditing(false)
      handleSearch(searchTerm)

    } catch (error) { alert(error.message) }
  }

  const handleQuickReciboEstado = async (reciboIndex, newEstado) => {
    const poliza = selectedRecord.poliza
    const base = poliza.recibos_vigencias?.length > 0
      ? poliza.recibos_vigencias
      : [{ inicio: poliza.recibo_inicio, fin: poliza.recibo_fin, estado: 'pendiente' }]
    const recibos = base.map((r, i) =>
      i === reciboIndex ? { ...r, estado: newEstado } : r
    )

    // Calcular nuevo estado de póliza (igual que en Cobranza)
    const IMMUNE = ['activa', 'expediente']
    let newPolizaEstado = poliza.estado
    if (newEstado === 'cancelada') {
      newPolizaEstado = 'cancelada'
    } else if (newEstado === 'pagado') {
      newPolizaEstado = recibos.every(r => r.estado === 'pagado') ? 'pagado' : 'activa'
    } else if (newEstado === 'pendiente') {
      if (!IMMUNE.includes(poliza.estado)) newPolizaEstado = 'activa'
    }

    try {
      const response = await authFetch(`${API_URL}/polizas/${poliza.id}`, {
        method: 'PUT',
        body: JSON.stringify({ ...poliza, recibos_vigencias: recibos, estado: newPolizaEstado })
      })
      if (!response.ok) {
        const body = await response.json().catch(() => ({}))
        throw new Error(body.details?.join(' | ') || body.error || 'Error al actualizar')
      }
      // Actualizar modal con recibos y nuevo estado de póliza
      setSelectedRecord(prev => ({
        ...prev,
        poliza: { ...prev.poliza, recibos_vigencias: recibos, estado: newPolizaEstado }
      }))
      handleSearch(searchTerm)
    } catch (err) {
      alert(err.message)
    }
  }

  const money = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val)
  
  const formatDate = (dateString) => {
    if(!dateString) return '---'
    const date = new Date(dateString)
    return new Date(date.getTime() + date.getTimezoneOffset() * 60000).toLocaleDateString('es-MX', { year: 'numeric', month: 'long', day: 'numeric' })
  }

  const getStatusStyle = (estado) => {
    switch (estado) {
      case 'activa':     return { bg: '#dbeafe', text: '#1e40af' }
      case 'pagado':     return { bg: '#dcfce7', text: '#166534' }
      case 'expediente': return { bg: '#f3f4f6', text: '#374151' }
      case 'vencido':    return { bg: '#fee2e2', text: '#991b1b' }
      case 'cancelada':  return { bg: '#f3f4f6', text: '#6b7280' }
      default:           return { bg: '#fef9c3', text: '#854d0e' }  // pendiente
    }
  }

  return (
    <div className="records-container">
      
      {/* BARRA DE BÚSQUEDA */}
      <div className="search-card">
        <h2 className="search-title">Consulta de Registros</h2>
        <input 
            className="search-input"
            type="text" 
            placeholder="Buscar por Nombre, Apellido o Número de Póliza..." 
            value={searchTerm} 
            onChange={(e) => handleSearch(e.target.value)} 
        />
      </div>

      {/* RESULTADOS */}
      {loading ? <p className="loading-text">Cargando...</p> : results.length === 0 ? <p style={{textAlign:'center', color:'#64748b', padding:'20px'}}>Sin resultados.</p> : (
        <div className="results-list">
          {results.map(cliente => {
            const isExpanded = expandedClientId === cliente.id
            // Seguridad: Si polizas viene null o undefined, usamos array vacío
            const polizas = cliente.polizas || []; 
            const hasPolicies = polizas.length > 0
            
            return (
                <div key={cliente.id} className={`client-card ${isExpanded ? 'expanded' : ''}`}>
                
                {/* CABECERA */}
                <div onClick={() => toggleExpand(cliente.id)} className={`card-header ${isExpanded ? 'expanded' : ''}`}>
                    <div className="header-left">
                        <div className={`avatar-initial ${hasPolicies ? 'avatar-active' : 'avatar-inactive'}`}>
                            {cliente.nombre ? cliente.nombre.charAt(0).toUpperCase() : '?'}
                        </div>
                        <div className="client-info">
                            <h3>{cliente.nombre} {cliente.apellido}</h3>
                            <span className="client-rfc">RFC: {cliente.rfc || 'N/A'}</span>
                        </div>
                    </div>

                    <div className="header-right">
                        <span className={`policy-count-badge ${hasPolicies ? 'badge-active' : 'badge-inactive'}`}>
                            {polizas.length} Póliza(s)
                        </span>
                        <span className={`arrow-icon ${isExpanded ? 'rotated' : ''}`}>▶</span>
                    </div>
                </div>

                {/* CONTENIDO DESPLEGABLE */}
                {isExpanded && (
                    <div className="card-content">
                        <h4 className="content-title">Listado de Pólizas Asociadas</h4>
                        
                        {!hasPolicies ? <p className="empty-policies">Este cliente no tiene pólizas registradas.</p> : (
                            <table className="policies-table">
                            <thead>
                                <tr>
                                    <th>No. Póliza</th>
                                    <th>Aseguradora</th>
                                    <th>Tipo</th> 
                                    <th>Vigencia</th>
                                    <th>Total</th>
                                    <th>Estado</th>
                                    <th style={{ textAlign:'right' }}>Acción</th>
                                </tr>
                            </thead>
                            <tbody>
                                {polizas.map(p => {
                                const efectivo = derivePolizaEstado(p)
                                const statusStyle = getStatusStyle(efectivo)
                                return (
                                    <tr key={p.id}>
                                    <td className="policy-number">{p.numero_poliza}</td>
                                    <td>{p.aseguradora}</td>
                                    <td style={{fontSize:'12px', color:'#64748b'}}>{p.tipo_poliza || '-'}</td>
                                    <td className="date-range">
                                        <div className="date-start">Del: {p.recibo_inicio}</div>
                                        <div className="date-end">Al: {p.recibo_fin}</div>
                                    </td>
                                    <td className="amount">{money(p.prima_total)}</td>
                                    <td>
                                        <span className="status-tag" style={{ color: statusStyle.text, background: statusStyle.bg }}>
                                            {efectivo}
                                        </span>
                                    </td>
                                    <td style={{ textAlign:'right' }}>
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '5px', alignItems: 'flex-end' }}>
                                            <button onClick={(e) => { e.stopPropagation(); openModal(p, cliente); }} className="view-btn">
                                                Ver Detalle
                                            </button>
                                            
                                            <button 
                                                onClick={(e) => { e.stopPropagation(); handleDeletePolicy(p.id); }} 
                                                className="delete-text-btn"
                                                style={{
                                                    background: 'none', border: 'none', color: '#ef4444', 
                                                    fontSize: '11px', cursor: 'pointer', textDecoration: 'underline'
                                                }}
                                            >
                                                Eliminar
                                            </button>
                                        </div>
                                    </td>
                                    </tr>
                                )
                                })}
                            </tbody>
                            </table>
                        )}
                    </div>
                )}
                </div>
            )
          })}
        </div>
      )}

      {/* MODAL DETALLE (Igual que antes pero con validaciones) */}
      {selectedRecord && (
        <div className="modal-overlay" onClick={() => setSelectedRecord(null)}>
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <button onClick={() => setSelectedRecord(null)} className="close-modal-btn">✕</button>

            <div className="modal-header">
               <div>
                  <h2 className="modal-title">Póliza <span className="highlight">#{selectedRecord.poliza.numero_poliza}</span></h2>
                  <p className="modal-subtitle">Detalle del registro seleccionado</p>
               </div>
               
               {!isEditing ? (
                 <button onClick={() => setIsEditing(true)} className="action-btn btn-edit">Editar Datos</button>
               ) : (
                 <div style={{display:'flex', gap:'10px'}}>
                   <button onClick={() => setIsEditing(false)} className="action-btn btn-cancel">Cancelar</button>
                   <button onClick={handleSaveChanges} className="action-btn btn-save">Guardar Cambios</button>
                 </div>
               )}
            </div>

            <div className="modal-grid">
              
              {/* IZQUIERDA: CLIENTE */}
              <div>
                <h4 className="section-header">Información del Asegurado</h4>
                <div className="info-group">
                  <div>
                    <span className="info-label">Nombre Completo</span>
                    <strong className="info-value-large">{selectedRecord.cliente.nombre} {selectedRecord.cliente.apellido}</strong>
                  </div>
                  <div>
                    <span className="info-label">Teléfono / WhatsApp</span>
                    <div className="info-value-blue">{selectedRecord.cliente.telefono || 'No registrado'}</div>
                  </div>
                  <div>
                    <span className="info-label">RFC / Tipo Persona</span>
                    <div className="info-value">
                      {selectedRecord.cliente.rfc || 'No registrado'} <span style={{fontSize:'11px', color:'#64748b'}}>({selectedRecord.cliente.tipo_persona})</span>
                    </div>
                  </div>
                  <div>
                    <span className="info-label">Dirección</span>
                    <div className="info-value">
                      {selectedRecord.cliente.direccion}, {selectedRecord.cliente.colonia}<br/>
                      {selectedRecord.cliente.municipio}, {selectedRecord.cliente.estado_direccion}
                    </div>
                  </div>
                  <div>
                    <span className="info-label">Fecha Nacimiento</span>
                    <div className="info-value">{formatDate(selectedRecord.cliente.fecha_nacimiento)}</div>
                  </div>
                  <div>
                    <span className="info-label">Documentación</span>
                    {selectedRecord.cliente.ine_url ? (
                        <a href={selectedRecord.cliente.ine_url} target="_blank" rel="noopener noreferrer" className="ine-link">
                            Ver INE
                        </a>
                    ) : (
                        <span style={{fontSize:'12px', color:'#94a3b8', fontStyle:'italic'}}>No hay INE adjunta</span>
                    )}
                  </div>
                </div>
              </div>

              {/* DERECHA: PÓLIZA */}
              <div>
                <h4 className="section-header">
                    {isEditing ? 'Editando Detalles de Póliza' : 'Detalles de la Póliza'}
                </h4>
                
                <div className="info-group">
                  <div className="edit-row">
                    <div style={{flex:1, marginRight:'10px'}}>
                        <span className="mini-label">Aseguradora</span>
                        {isEditing ? (
                            <select value={editFormData.aseguradora || ''} onChange={e=>setEditFormData({...editFormData, aseguradora:e.target.value})} className="edit-input">
                                {catalogs.aseguradoras.map(a => <option key={a}>{a}</option>)}
                            </select>
                        ) : (
                            <span className="info-value-bold-blue">{selectedRecord.poliza.aseguradora || '---'}</span>
                        )}
                    </div>
                    <div style={{flex:1}}>
                        <span className="mini-label">Tipo de Póliza</span>
                        {isEditing ? (
                            <select value={editFormData.tipo_poliza || ''} onChange={e=>setEditFormData({...editFormData, tipo_poliza:e.target.value})} className="edit-input">
                                {catalogs.tipos_poliza.map(t => <option key={t}>{t}</option>)}
                            </select>
                        ) : (
                            <span className="info-value-bold">{selectedRecord.poliza.tipo_poliza || '---'}</span>
                        )}
                    </div>
                  </div>

                  <div className="status-row" style={{display:'flex', gap:'10px'}}>
                    <div style={{flex:1}}>
                        <span className="mini-label">Vendedor</span>
                        {isEditing ? (
                            <select value={editFormData.vendedor || ''} onChange={e=>setEditFormData({...editFormData, vendedor:e.target.value})} className="edit-input">
                                {catalogs.vendedores.map(v => <option key={v}>{v}</option>)}
                            </select>
                        ) : (
                            <span className="info-value-bold">{selectedRecord.poliza.vendedor || 'Oficina'}</span>
                        )}
                    </div>
                    <div style={{flex:1}}>
                        <span className="mini-label">Estado</span>
                        {isEditing ? (
                            <select value={editFormData.estado} onChange={e=>setEditFormData({...editFormData, estado:e.target.value})} className="edit-input">
                                <option value="pendiente">PENDIENTE</option>
                                <option value="activa">ACTIVA</option>
                                <option value="pagado">PAGADO</option>
                                <option value="expediente">EXPEDIENTE</option>
                                <option value="cancelada">CANCELADA</option>
                                <option value="vencido">VENCIDO</option>
                            </select>
                        ) : (
                            <span style={{fontWeight:'bold', color: getStatusStyle(derivePolizaEstado(selectedRecord.poliza)).text, textTransform:'uppercase'}}>
                                {derivePolizaEstado(selectedRecord.poliza)}
                            </span>
                        )}
                    </div>
                  </div>

                  <div style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:'10px'}}>
                    <div>
                      <span className="info-label" style={{display:'block'}}>No. Recibo</span>
                      <div style={{fontWeight:'500'}}>{selectedRecord.poliza.numero_recibo || `1/${editRecibos.length}`}</div>
                    </div>
                    <div>
                      <span className="info-label" style={{display:'block'}}>Forma Pago</span>
                      {isEditing ? (
                        <select value={editFormData.forma_pago} onChange={e => handleEditFormaPagoChange(e.target.value)} className="edit-input">
                          <option>Mensual</option>
                          <option>Bimestral</option>
                          <option>Trimestral</option>
                          <option>Cuatrimestral</option>
                          <option>Semestral</option>
                          <option>Anual</option>
                        </select>
                      ) : (
                        <div style={{fontWeight:'500'}}>{selectedRecord.poliza.forma_pago}</div>
                      )}
                    </div>
                  </div>

                  {/* VIGENCIAS DE RECIBOS */}
                  <div>
                    <span className="info-label" style={{display:'block', marginBottom:'8px'}}>
                      Vigencias de Recibos
                      {isEditing && (
                        <span style={{marginLeft:'8px', fontSize:'10px', background:'#fff7ed', color:'#c2410c', border:'1px solid #fed7aa', borderRadius:'12px', padding:'1px 8px'}}>
                          {editRecibos.length} recibo{editRecibos.length > 1 ? 's' : ''} · {editFormData.forma_pago}
                        </span>
                      )}
                    </span>

                    {isEditing ? (
                      <table style={{width:'100%', borderCollapse:'collapse', fontSize:'12px'}}>
                        <thead>
                          <tr>
                            <th style={{textAlign:'left', fontSize:'10px', color:'#64748b', padding:'3px 6px', borderBottom:'2px solid #e2e8f0'}}>#</th>
                            <th style={{textAlign:'left', fontSize:'10px', color:'#64748b', padding:'3px 6px', borderBottom:'2px solid #e2e8f0'}}>Inicio</th>
                            <th style={{textAlign:'left', fontSize:'10px', color:'#64748b', padding:'3px 6px', borderBottom:'2px solid #e2e8f0'}}>Fin</th>
                          </tr>
                        </thead>
                        <tbody>
                          {editRecibos.map((recibo, index) => (
                            <tr key={index} style={{background: index === 0 ? '#fff7ed' : 'transparent'}}>
                              <td style={{padding:'3px 6px', color:'#c2410c', fontWeight:'bold', whiteSpace:'nowrap'}}>
                                {index + 1}/{editRecibos.length}
                              </td>
                              <td style={{padding:'2px 4px'}}>
                                <input
                                  type="date"
                                  value={recibo.inicio || ''}
                                  onChange={e => handleEditReciboChange(index, 'inicio', e.target.value)}
                                  style={{width:'100%', padding:'4px 5px', border:`1px solid ${index===0?'#fb923c':'#e2e8f0'}`, borderRadius:'4px', fontSize:'11px', boxSizing:'border-box'}}
                                />
                              </td>
                              <td style={{padding:'2px 4px'}}>
                                <input
                                  type="date"
                                  value={recibo.fin || ''}
                                  onChange={e => handleEditReciboChange(index, 'fin', e.target.value)}
                                  style={{width:'100%', padding:'4px 5px', border:`1px solid ${index===0?'#fb923c':'#e2e8f0'}`, borderRadius:'4px', fontSize:'11px', boxSizing:'border-box'}}
                                />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    ) : (() => {
                      const recibos = selectedRecord.poliza.recibos_vigencias?.length > 0
                        ? selectedRecord.poliza.recibos_vigencias
                        : [{ inicio: selectedRecord.poliza.recibo_inicio, fin: selectedRecord.poliza.recibo_fin }]
                      const today = new Date().toISOString().split('T')[0]
                      const currentIndex = recibos.findIndex(r => r.inicio <= today && r.fin >= today)
                      const currentRecibo = currentIndex >= 0 ? recibos[currentIndex] : null
                      const totalRecibos = recibos.length
                      return (
                        <div>
                          {/* RECIBO ACTUAL */}
                          {currentRecibo ? (
                            <div style={{background:'#eff6ff', border:'2px solid #3b82f6', borderRadius:'10px', padding:'10px 14px', marginBottom:'10px'}}>
                              <div style={{fontSize:'10px', fontWeight:'700', color:'#1e40af', textTransform:'uppercase', marginBottom:'4px', letterSpacing:'0.5px'}}>
                                Recibo Actual — {currentIndex + 1} de {totalRecibos}
                              </div>
                              <div style={{fontSize:'13px', color:'#1e3a5f', fontWeight:'600'}}>
                                {formatDate(currentRecibo.inicio)} → {formatDate(currentRecibo.fin)}
                              </div>
                            </div>
                          ) : (
                            <div style={{background:'#f8fafc', border:'1px dashed #cbd5e1', borderRadius:'8px', padding:'8px 12px', marginBottom:'10px', fontSize:'11px', color:'#94a3b8', textAlign:'center'}}>
                              Sin recibo en vigencia actualmente
                            </div>
                          )}

                          {/* LÍNEA DE TIEMPO */}
                          <div style={{display:'flex', flexDirection:'column', gap:'3px', maxHeight:'220px', overflowY:'auto', paddingRight:'2px'}}>
                            {recibos.map((r, i) => {
                              const est = getReciboEstado(r, derivePolizaEstado(selectedRecord.poliza))
                              const cfg = RECIBO_ESTADO_CONFIG[est]
                              const isCurrent = i === currentIndex
                              return (
                                <div key={i} style={{
                                  display:'flex', alignItems:'center', gap:'6px', padding:'5px 8px',
                                  background: isCurrent ? '#eff6ff' : cfg.bg,
                                  border: `1px solid ${isCurrent ? '#3b82f6' : cfg.border}`,
                                  borderRadius:'6px',
                                  opacity: est === 'por_pagar' ? 0.6 : 1,
                                }}>
                                  <span style={{fontSize:'12px', minWidth:'18px', textAlign:'center'}}>{cfg.icon}</span>
                                  <span style={{fontSize:'10px', color:'#94a3b8', fontWeight:'600', minWidth:'36px'}}>{i+1}/{totalRecibos}</span>
                                  <span style={{flex:1, fontSize:'11px', color:'#0f172a'}}>
                                    {formatDate(r.inicio)} — {formatDate(r.fin)}
                                  </span>
                                  <span style={{fontSize:'10px', fontWeight:'600', color: cfg.text, background:'white', border:`1px solid ${cfg.border}`, borderRadius:'8px', padding:'1px 6px', whiteSpace:'nowrap'}}>
                                    {cfg.label}
                                  </span>
                                  {/* Corrección de estado */}
                                  <div style={{display:'flex', gap:'2px', marginLeft:'2px'}}>
                                    {est === 'pagado' || est === 'cancelada' ? (
                                      <button
                                        onClick={() => handleQuickReciboEstado(i, 'pendiente')}
                                        title="Revertir a pendiente"
                                        style={{background:'#f1f5f9', border:'1px solid #cbd5e1', borderRadius:'4px', padding:'1px 6px', fontSize:'10px', cursor:'pointer', color:'#475569'}}
                                      >↩</button>
                                    ) : (
                                      <>
                                        <button
                                          onClick={() => handleQuickReciboEstado(i, 'pagado')}
                                          title="Marcar pagado"
                                          style={{background:'#dcfce7', border:'1px solid #86efac', borderRadius:'4px', padding:'1px 6px', fontSize:'10px', cursor:'pointer', color:'#166534', fontWeight:'700'}}
                                        >✓</button>
                                        <button
                                          onClick={() => handleQuickReciboEstado(i, 'cancelada')}
                                          title="Cancelar recibo"
                                          style={{background:'#fee2e2', border:'1px solid #fca5a5', borderRadius:'4px', padding:'1px 6px', fontSize:'10px', cursor:'pointer', color:'#991b1b'}}
                                        >✕</button>
                                      </>
                                    )}
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )
                    })()}
                  </div>
                  
                  <div className={`financial-box ${isEditing ? 'editing' : ''}`}>
                      <div className="financial-row"><span style={{color:'#475569', fontSize:'13px'}}>Prima Neta:</span>{isEditing ? <input type="number" value={editFormData.prima_neta} onChange={e=>setEditFormData({...editFormData, prima_neta:e.target.value})} className="edit-input small-money-input" /> : <span style={{fontWeight:'500'}}>{money(selectedRecord.poliza.prima_neta)}</span>}</div>
                      <div className="financial-total"><span className="total-label">Prima Total:</span>{isEditing ? <input type="number" value={editFormData.prima_total} onChange={e=>setEditFormData({...editFormData, prima_total:e.target.value})} className="edit-input small-money-input" /> : <span className="total-value">{money(selectedRecord.poliza.prima_total)}</span>}</div>
                  </div>

                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}