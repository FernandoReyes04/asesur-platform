import { useState, useEffect } from 'react'
import { authFetch } from '../utils/authHeaders'
import '../styles/PolicyForm.css'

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

// Suma N meses a una fecha 'YYYY-MM-DD' sin problemas de zona horaria
const addMonths = (dateStr, months) => {
  if (!dateStr) return ''
  const [y, m, d] = dateStr.split('-').map(Number)
  const result = new Date(y, m - 1 + months, d)
  const ry = result.getFullYear()
  const rm = String(result.getMonth() + 1).padStart(2, '0')
  const rd = String(result.getDate()).padStart(2, '0')
  return `${ry}-${rm}-${rd}`
}

// Genera todos los recibos a partir del inicio del primero
const autoGenerateRecibos = (primerInicio, formaPago, count) => {
  if (!primerInicio) return buildEmptyRecibos(count)
  const interval = MESES_POR_FORMA_PAGO[formaPago] || 1
  return Array.from({ length: count }, (_, i) => ({
    inicio: addMonths(primerInicio, i * interval),
    fin:    addMonths(primerInicio, (i + 1) * interval),
    estado: 'pendiente',
  }))
}

const DEFAULT_CATALOGS = {
  aseguradoras: ['Banorte','Atlas','Qualitas','Inbursa','General de Seguros','Latino','HDI','Axa'],
  tipos_poliza: ['Seguro de Vida','Seguro de Auto','Seguro de Gastos Médicos Mayores','Seguro de Daños','Plan Personal de Retiro'],
  vendedores: ['Oficina'],
}

export default function PolicyForm() {
  const [searchTerm, setSearchTerm] = useState('')
  const [clientsList, setClientsList] = useState([])
  const [selectedClient, setSelectedClient] = useState(null)
  const [loading, setLoading] = useState(false)
  const [showRecibosModal, setShowRecibosModal] = useState(false)
  const [catalogs, setCatalogs] = useState(DEFAULT_CATALOGS)

  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'

  useEffect(() => {
    authFetch(`${API_URL}/config/catalogs`)
      .then(r => r.ok ? r.json() : null)
      .then(data => {
        if (!data) return
        setCatalogs(prev => ({
          aseguradoras: data.aseguradoras?.length ? data.aseguradoras : prev.aseguradoras,
          tipos_poliza: data.tipos_poliza?.length  ? data.tipos_poliza  : prev.tipos_poliza,
          vendedores:   data.vendedores?.length    ? data.vendedores    : prev.vendedores,
        }))
      })
      .catch(() => {})
  }, [API_URL])

  const [policyData, setPolicyData] = useState({
    numero_poliza: '',
    aseguradora: 'Banorte',
    tipo_poliza: 'Seguro de Vida',
    vendedor: 'Oficina',
    estado: 'pendiente',
    forma_pago: 'Anual',
    prima_neta: '',
    prima_total: '',
    poliza_inicio: '',
    poliza_fin: '',
  })

  const [recibosVigencias, setRecibosVigencias] = useState(buildEmptyRecibos(1))

  const handleFormaPagoChange = (forma_pago) => {
    const count = RECIBOS_POR_FORMA_PAGO[forma_pago] || 1
    setRecibosVigencias(prev => {
      const primerInicio = prev[0]?.inicio
      if (primerInicio) {
        // Recalcular recibos y sincronizar vigencia de póliza
        setPolicyData(p => ({
          ...p,
          forma_pago,
          poliza_inicio: primerInicio,
          poliza_fin: addMonths(primerInicio, 12),
        }))
      } else {
        setPolicyData(p => ({ ...p, forma_pago }))
      }
      return autoGenerateRecibos(primerInicio, forma_pago, count)
    })
  }

  const handleReciboChange = (index, field, value) => {
    // Al cambiar el inicio del primer recibo → auto-llenar recibos Y vigencia de póliza
    if (index === 0 && field === 'inicio') {
      setRecibosVigencias(prev =>
        autoGenerateRecibos(value, policyData.forma_pago, prev.length)
      )
      setPolicyData(prev => ({
        ...prev,
        poliza_inicio: value,
        poliza_fin: addMonths(value, 12),
      }))
      return
    }
    // Cualquier otro campo → edición manual libre
    setRecibosVigencias(prev => {
      const updated = [...prev]
      updated[index] = { ...updated[index], [field]: value }
      return updated
    })
  }

  // --- LÓGICA MONEDA ---
  const formatCurrency = (value) => {
    if (!value) return ''
    const number = parseFloat(value.toString().replace(/[^0-9.]/g, ''))
    if (isNaN(number)) return ''
    return new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(number)
  }

  const handleMoneyBlur = (e, field) => {
    setPolicyData(prev => ({ ...prev, [field]: formatCurrency(e.target.value) }))
  }

  const handleMoneyFocus = (e, field) => {
    const val = e.target.value.replace(/[^0-9.]/g, '')
    setPolicyData(prev => ({ ...prev, [field]: val }))
  }

  // --- BÚSQUEDA DE CLIENTES ---
  const handleSearch = async (term) => {
    setSearchTerm(term)
    if (term.length < 3) {
      setClientsList([])
      return
    }
    try {
      const res = await authFetch(`${API_URL}/clientes/search?q=${term}`)
      if (res.ok) {
        const data = await res.json()
        setClientsList(data)
      }
    } catch (e) {
      console.error("Error buscando clientes:", e)
    }
  }

  const handleSelectClient = (c) => {
    setSelectedClient(c)
    setClientsList([])
    setSearchTerm('')
  }

  // --- SUBMIT ---
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!selectedClient) return alert("Selecciona cliente")

    setLoading(true)
    try {
      const cleanPrimaNeta = parseFloat(policyData.prima_neta.toString().replace(/[^0-9.]/g, '')) || 0
      const cleanPrimaTotal = parseFloat(policyData.prima_total.toString().replace(/[^0-9.]/g, '')) || 0

      const numRecibos = recibosVigencias.length

      const payload = {
        ...policyData,
        prima_neta: cleanPrimaNeta,
        prima_total: cleanPrimaTotal,
        cliente_id: selectedClient.id,
        recibos_vigencias: recibosVigencias,
        recibo_inicio: recibosVigencias[0]?.inicio || '',
        recibo_fin: recibosVigencias[numRecibos - 1]?.fin || '',
        numero_recibo: `1/${numRecibos}`,
      }

      const res = await authFetch(`${API_URL}/polizas`, {
        method: 'POST',
        body: JSON.stringify(payload)
      })

      const responseData = await res.json()

      if (!res.ok) {
        throw new Error(responseData.error || responseData.message || "Error desconocido al registrar")
      }

      alert("Póliza registrada correctamente")

      setPolicyData({
        numero_poliza: '', aseguradora: 'Banorte',
        tipo_poliza: 'Seguro de Vida', vendedor: 'Oficina',
        estado: 'pendiente', forma_pago: 'Anual',
        prima_neta: '', prima_total: '',
        poliza_inicio: '', poliza_fin: '',
      })
      setShowRecibosModal(false)
      setRecibosVigencias(buildEmptyRecibos(1))
      setSelectedClient(null)
      setSearchTerm('')

    } catch (e) {
      console.error("Error completo:", e)
      alert("Error: " + e.message)
    } finally {
      setLoading(false)
    }
  }

  const numRecibos = recibosVigencias.length

  return (
    <div className="policy-form-container">
      <h2 className="page-title">Registrar Nueva Póliza</h2>

      <div className="form-grid">

        {/* COLUMNA 1: BUSCADOR */}
        <div className="search-card">
          <h3 className="card-title">1. Cliente</h3>
          <input
            className="search-input"
            type="text"
            placeholder=" Buscar cliente..."
            value={searchTerm}
            onChange={(e) => handleSearch(e.target.value)}
          />

          <div className="clients-results">
            {clientsList.map(c => (
              <div key={c.id} onClick={() => handleSelectClient(c)} className="client-item">
                <div className="client-name">{c.nombre} {c.apellido}</div>
              </div>
            ))}
          </div>

          {selectedClient && (
            <div className="selected-client-info">
              <div className="selected-name">{selectedClient.nombre} {selectedClient.apellido}</div>
              <div className="selected-note">Se asignará la póliza a este cliente.</div>
            </div>
          )}
        </div>

        {/* COLUMNA 2: FORMULARIO */}
        <div className={`details-card ${!selectedClient ? 'disabled' : ''}`}>
          <h3 className="card-title">2. Detalles de Póliza</h3>
          <form onSubmit={handleSubmit} className="policy-form">

            {/* FILA 1: Aseguradora y Tipo */}
            <div className="form-row">
              <div>
                <label className="input-label">Aseguradora</label>
                <select className="form-input" value={policyData.aseguradora} onChange={e => setPolicyData(p => ({...p, aseguradora: e.target.value}))}>
                  {catalogs.aseguradoras.map(a => <option key={a}>{a}</option>)}
                </select>
              </div>
              <div>
                <label className="input-label">Tipo de Póliza</label>
                <select className="form-input" value={policyData.tipo_poliza} onChange={e => setPolicyData(p => ({...p, tipo_poliza: e.target.value}))}>
                  {catalogs.tipos_poliza.map(t => <option key={t}>{t}</option>)}
                </select>
              </div>
            </div>

            {/* FILA 2: Vendedor y Estado */}
            <div className="form-row">
              <div>
                <label className="input-label">Vendedor</label>
                <select className="form-input" value={policyData.vendedor} onChange={e => setPolicyData(p => ({...p, vendedor: e.target.value}))}>
                  {catalogs.vendedores.map(v => <option key={v}>{v}</option>)}
                </select>
              </div>
              <div>
                <label className="input-label">Estado Inicial</label>
                <select
                  className="form-input"
                  value={policyData.estado}
                  onChange={e => setPolicyData(p => ({...p, estado: e.target.value}))}
                  style={{ fontWeight: 'bold', color: {
                    pendiente:  '#854d0e',
                    activa:     '#1e40af',
                    expediente: '#6b7280',
                  }[policyData.estado] || '#854d0e' }}
                >
                  <option value="pendiente">Pendiente</option>
                  <option value="activa">Activa</option>
                  <option value="expediente">Expediente</option>
                </select>
              </div>
            </div>

            {/* FILA 3: Forma Pago y No. Póliza */}
            <div className="form-row">
              <div>
                <label className="input-label">Forma de Pago</label>
                <select
                  className="form-input"
                  value={policyData.forma_pago}
                  onChange={e => handleFormaPagoChange(e.target.value)}
                >
                  <option>Mensual</option>
                  <option>Bimestral</option>
                  <option>Trimestral</option>
                  <option>Cuatrimestral</option>
                  <option>Semestral</option>
                  <option>Anual</option>
                </select>
              </div>
              <div>
                <label className="input-label">No. Póliza</label>
                <input
                  className="form-input"
                  type="text"
                  required
                  placeholder="Ej: I59-1-1-11490"
                  value={policyData.numero_poliza}
                  onChange={e => setPolicyData(p => ({...p, numero_poliza: e.target.value}))}
                />
              </div>
            </div>

            {/* SECCIÓN: VIGENCIAS DE RECIBOS */}
            <div className="receipts-section">
              <div className="receipts-section-header">
                <span className="receipts-title">Vigencias de Recibos</span>
                <span className="receipts-badge">
                  {numRecibos} recibo{numRecibos > 1 ? 's' : ''} · {policyData.forma_pago}
                </span>
              </div>

              {/* Único input manual: inicio del primer recibo */}
              <div className="form-row">
                <div>
                  <label className="mini-label">Inicio del Recibo 1 — los demás se calculan solos</label>
                  <input
                    className="form-input"
                    type="date"
                    required
                    value={recibosVigencias[0]?.inicio || ''}
                    onChange={e => handleReciboChange(0, 'inicio', e.target.value)}
                  />
                </div>
                <div style={{ display: 'flex', alignItems: 'flex-end' }}>
                  {recibosVigencias[0]?.inicio && (
                    <button
                      type="button"
                      className="edit-receipts-btn"
                      onClick={() => setShowRecibosModal(true)}
                    >
                      Ajustar fechas
                    </button>
                  )}
                </div>
              </div>

              {/* Tabla compacta de solo lectura */}
              {recibosVigencias[0]?.inicio && (
                <table className="receipts-compact-table">
                  <thead>
                    <tr><th>#</th><th>Inicio</th><th>Fin</th></tr>
                  </thead>
                  <tbody>
                    {recibosVigencias.map((r, i) => (
                      <tr key={i}>
                        <td className="recibo-num">{i + 1}/{numRecibos}</td>
                        <td>{r.inicio}</td>
                        <td>{r.fin}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>

            {/* MODAL: ajuste fino de fechas */}
            {showRecibosModal && (
              <div className="receipts-modal-overlay" onClick={() => setShowRecibosModal(false)}>
                <div className="receipts-modal" onClick={e => e.stopPropagation()}>
                  <div className="receipts-modal-header">
                    <div>
                      <h3 className="receipts-modal-title">Fechas de Recibos</h3>
                      <p className="receipts-modal-hint">
                        Cambiar el Inicio del Recibo 1 recalcula todos · Los demás son editables de forma independiente
                      </p>
                    </div>
                    <button className="receipts-modal-close" onClick={() => setShowRecibosModal(false)}>✕</button>
                  </div>

                  <table className="receipts-edit-table">
                    <thead>
                      <tr><th>#</th><th>Inicio</th><th>Fin</th></tr>
                    </thead>
                    <tbody>
                      {recibosVigencias.map((r, i) => (
                        <tr key={i} className={i === 0 ? 'row-first' : ''}>
                          <td className="recibo-num">{i + 1}/{numRecibos}</td>
                          <td>
                            <input
                              type="date"
                              className="table-date-input"
                              value={r.inicio}
                              onChange={e => handleReciboChange(i, 'inicio', e.target.value)}
                            />
                          </td>
                          <td>
                            <input
                              type="date"
                              className="table-date-input"
                              value={r.fin}
                              onChange={e => handleReciboChange(i, 'fin', e.target.value)}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  <div className="receipts-modal-footer">
                    <button className="save-btn" style={{ width: 'auto', padding: '8px 28px' }} onClick={() => setShowRecibosModal(false)}>
                      Confirmar fechas
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* VIGENCIA GENERAL DE PÓLIZA */}
            <div className="date-group policy">
              <label className="group-label policy">Vigencia General de Póliza</label>
              <div className="form-row">
                <div>
                  <label className="mini-label">Inicio</label>
                  <input
                    className="form-input"
                    type="date"
                    required
                    value={policyData.poliza_inicio}
                    onChange={e => setPolicyData(p => ({...p, poliza_inicio: e.target.value}))}
                  />
                </div>
                <div>
                  <label className="mini-label">Fin</label>
                  <input
                    className="form-input"
                    type="date"
                    required
                    value={policyData.poliza_fin}
                    onChange={e => setPolicyData(p => ({...p, poliza_fin: e.target.value}))}
                  />
                </div>
              </div>
            </div>

            {/* PRIMAS */}
            <div className="form-row">
              <div>
                <label className="input-label">Prima Neta</label>
                <input
                  className="form-input money-input"
                  type="text"
                  required
                  placeholder="$0.00"
                  value={policyData.prima_neta}
                  onChange={e => setPolicyData(p => ({...p, prima_neta: e.target.value}))}
                  onBlur={e => handleMoneyBlur(e, 'prima_neta')}
                  onFocus={e => handleMoneyFocus(e, 'prima_neta')}
                />
              </div>
              <div>
                <label className="input-label">Prima Total</label>
                <input
                  className="form-input money-input"
                  type="text"
                  required
                  placeholder="$0.00"
                  value={policyData.prima_total}
                  onChange={e => setPolicyData(p => ({...p, prima_total: e.target.value}))}
                  onBlur={e => handleMoneyBlur(e, 'prima_total')}
                  onFocus={e => handleMoneyFocus(e, 'prima_total')}
                />
              </div>
            </div>

            <button disabled={loading} className="save-btn">
              {loading ? 'Guardando...' : 'Registrar Póliza'}
            </button>
          </form>
        </div>
      </div>
    </div>
  )
}
