import { useEffect, useState, useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell } from 'recharts'
import { authFetch } from '../utils/authHeaders'
import { supabase } from '../supabaseClient'
import GridSpinner from './GridSpinner'
import '../styles/HistoryMetricsView.css'

const MONTH_NAMES = ['ENE','FEB','MAR','ABR','MAY','JUN','JUL','AGO','SEP','OCT','NOV','DIC']

const INSURER_COLORS = {
  'Banorte':            '#EB0029',
  'Qualitas':           '#6A1B9A',
  'Axa':                '#00008F',
  'HDI':                '#009640',
  'Atlas':              '#F37021',
  'Inbursa':            '#004A8F',
  'General de Seguros': '#00AEEF',
  'Latino':             '#89CFF0',
  'default':            '#999999',
}

const TIPO_COLORS = ['#3b82f6','#10b981','#f59e0b','#ef4444','#8b5cf6','#06b6d4']

const money = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val || 0)
const mesLabel = (mesStr) => { const [, m] = mesStr.split('-'); return MONTH_NAMES[parseInt(m) - 1] || mesStr }

export default function HistoryMetricsView({ onBack }) {
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'

  const [metrics, setMetrics]     = useState(null)
  const [allPolizas, setAllPolizas] = useState([])
  const [loading, setLoading]     = useState(true)

  const currentYear = new Date().getFullYear()
  const [year, setYear]                   = useState(currentYear)
  const [selectedMonths, setSelectedMonths] = useState([1,2,3,4,5,6,7,8,9,10,11,12])

  const MONTHS_LABELS = MONTH_NAMES.map((label, i) => ({ id: i + 1, label }))

  useEffect(() => {
    Promise.all([
      authFetch(`${API_URL}/metrics`).then(r => r.json()),
      supabase.from('polizas').select('vendedor, tipo_poliza, aseguradora, prima_total, prima_neta, poliza_inicio, estado'),
    ]).then(([financialData, { data: polizasData }]) => {
      setMetrics(financialData)
      setAllPolizas(polizasData || [])
      setLoading(false)
    }).catch(err => { console.error(err); setLoading(false) })
  }, [])

  const toggleMonth = (id) => setSelectedMonths(prev =>
    prev.includes(id) ? prev.filter(m => m !== id) : [...prev, id].sort((a, b) => a - b)
  )
  const selectAll    = () => setSelectedMonths([1,2,3,4,5,6,7,8,9,10,11,12])
  const clearAll     = () => setSelectedMonths([])

  // --- DATOS FINANCIEROS FILTRADOS ---
  const filteredData = useMemo(() => {
    if (!metrics) return []
    return metrics.monthlyData
      .filter(m => {
        const [y, mo] = m.mes.split('-').map(Number)
        return y === year && selectedMonths.includes(mo)
      })
      .map(m => ({ ...m, label: mesLabel(m.mes) }))
  }, [metrics, year, selectedMonths])

  const periodSummary = useMemo(() => filteredData.reduce(
    (acc, m) => ({ total: acc.total + m.total, neta: acc.neta + m.neta, count: acc.count + m.count }),
    { total: 0, neta: 0, count: 0 }
  ), [filteredData])

  const periodPieData = useMemo(() => {
    if (!metrics) return []
    const activeMes = filteredData.map(m => m.mes)
    return metrics.insurerDetailed
      .map(ins => ({ name: ins.name, value: activeMes.reduce((s, mes) => s + (ins.history[mes] || 0), 0) }))
      .filter(i => i.value > 0)
      .sort((a, b) => b.value - a.value)
  }, [filteredData, metrics])

  // --- PÓLIZAS FILTRADAS POR PERIODO (para BI) ---
  const filteredPolizas = useMemo(() => allPolizas.filter(p => {
    if (!p.poliza_inicio) return false
    const [py, pm] = p.poliza_inicio.split('-').map(Number)
    return py === year && selectedMonths.includes(pm)
  }), [allPolizas, year, selectedMonths])

  // BI 1 — Mejor y peor mes del periodo
  const bestWorst = useMemo(() => {
    if (filteredData.length < 2) return null
    const sorted = [...filteredData].sort((a, b) => b.total - a.total)
    return { best: sorted[0], worst: sorted[sorted.length - 1] }
  }, [filteredData])

  // BI 2 — Productividad por vendedor en el periodo
  const vendedorPeriod = useMemo(() => {
    const map = {}
    filteredPolizas.forEach(p => {
      const v = p.vendedor || 'Sin asignar'
      if (!map[v]) map[v] = { vendedor: v, total: 0, count: 0 }
      map[v].total += p.prima_total || 0
      map[v].count++
    })
    const total = Object.values(map).reduce((s, v) => s + v.total, 0)
    return Object.values(map)
      .map(v => ({ ...v, ticket: v.count ? v.total / v.count : 0, pct: total ? +((v.total / total) * 100).toFixed(1) : 0 }))
      .sort((a, b) => b.total - a.total)
  }, [filteredPolizas])

  // BI 3 — Tipo de póliza en el periodo
  const tipoPeriod = useMemo(() => {
    const map = {}
    filteredPolizas.forEach(p => {
      const t = p.tipo_poliza || 'Sin tipo'
      if (!map[t]) map[t] = { tipo: t, total: 0, count: 0 }
      map[t].total += p.prima_total || 0
      map[t].count++
    })
    const total = Object.values(map).reduce((s, v) => s + v.total, 0)
    return Object.values(map)
      .map(t => ({ ...t, pct: total ? +((t.total / total) * 100).toFixed(1) : 0 }))
      .sort((a, b) => b.total - a.total)
  }, [filteredPolizas])

  if (loading) return (
    <div style={{ height:'400px', display:'flex', flexDirection:'column', justifyContent:'center', alignItems:'center', gap:'20px' }}>
      <GridSpinner />
      <div style={{ color:'#64748b', fontSize:'14px', fontWeight:'500' }}>Cargando panel...</div>
    </div>
  )

  const yearOptions = [currentYear - 1, currentYear, currentYear + 1]

  return (
    <div className="history-container">

      {/* HEADER */}
      <div className="history-header">
        <button onClick={onBack} className="back-btn">←</button>
        <div>
          <h2 className="history-title">Historial y Comparativas</h2>
          <p className="history-subtitle">Selecciona el año y los meses que deseas analizar.</p>
        </div>
      </div>

      {/* FILTROS */}
      <div className="filters-bar">
        <div className="filters-top-row">
          <div className="year-selector-group">
            <span className="filter-label">AÑO:</span>
            <select value={year} onChange={e => setYear(Number(e.target.value))} className="year-select">
              {yearOptions.map(y => <option key={y} value={y}>{y}</option>)}
            </select>
          </div>
          <div className="selection-actions">
            <button onClick={selectAll} className="action-link select-all">Seleccionar Todo</button>
            <button onClick={clearAll}  className="action-link clear">Limpiar</button>
          </div>
        </div>
        <div className="months-grid">
          {MONTHS_LABELS.map(m => (
            <button key={m.id} onClick={() => toggleMonth(m.id)}
              className={`month-btn ${selectedMonths.includes(m.id) ? 'active' : 'inactive'}`}>
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* TARJETAS RESUMEN */}
      <div className="summary-grid">
        <div className="summary-card blue">
          <div className="summary-label">Venta (Meses Seleccionados)</div>
          <div className="summary-value">{money(periodSummary.total)}</div>
        </div>
        <div className="summary-card green">
          <div className="summary-label">Utilidad Neta</div>
          <div className="summary-value green-text">{money(periodSummary.neta)}</div>
        </div>
        <div className="summary-card orange">
          <div className="summary-label">Pólizas Colocadas</div>
          <div className="summary-value orange-text">{periodSummary.count}</div>
        </div>
      </div>

      {/* GRÁFICAS */}
      <div className="charts-layout">

        {/* Comparativa mensual */}
        <div className="chart-box">
          <h3 className="chart-title">Comparativa Mensual</h3>
          <p className="chart-desc">
            {filteredData.length > 1 ? `Comparando ${filteredData.length} meses seleccionados.` : 'Detalle del mes seleccionado.'}
          </p>
          {filteredData.length > 0 ? (
            <div className="chart-container">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={filteredData} margin={{ top: 5, right: 10, left: 10, bottom: 5 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} />
                  <XAxis dataKey="label" />
                  <YAxis tickFormatter={v => `$${(v/1000).toFixed(0)}k`} />
                  <Tooltip formatter={v => money(v)} labelFormatter={l => `Mes: ${l}`} />
                  <Legend />
                  <Bar dataKey="total" name="Prima Total"    fill="#003786" radius={[4,4,0,0]} />
                  <Bar dataKey="neta"  name="Utilidad Neta"  fill="#10b981" radius={[4,4,0,0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="no-data-placeholder">Selecciona al menos un mes con datos.</div>
          )}
        </div>

        {/* Participación por aseguradora */}
        <div className="chart-box">
          <h3 className="chart-title">Participación por Aseguradora</h3>
          <p className="chart-desc">Distribución de prima en el periodo.</p>
          {periodPieData.length > 0 ? (
            <>
              <div className="chart-container" style={{ minHeight: '220px' }}>
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie data={periodPieData} cx="50%" cy="50%" innerRadius={55} outerRadius={85} paddingAngle={4} dataKey="value">
                      {periodPieData.map((entry, i) => (
                        <Cell key={i} fill={INSURER_COLORS[entry.name] || INSURER_COLORS['default']} />
                      ))}
                    </Pie>
                    <Tooltip formatter={v => money(v)} />
                  </PieChart>
                </ResponsiveContainer>
              </div>
              <table className="insurer-table">
                <tbody>
                  {periodPieData.map((ins, i) => {
                    const total = periodPieData.reduce((s, x) => s + x.value, 0)
                    const pct   = total ? ((ins.value / total) * 100).toFixed(1) : 0
                    return (
                      <tr key={i}>
                        <td><span className="dot" style={{ background: INSURER_COLORS[ins.name] || INSURER_COLORS['default'] }}></span>{ins.name}</td>
                        <td style={{ fontWeight:'700', color:'#1e40af' }}>{money(ins.value)}</td>
                        <td style={{ color:'#64748b', fontSize:'12px' }}>{pct}%</td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </>
          ) : (
            <div className="no-data-placeholder">Sin datos para el periodo.</div>
          )}
        </div>
      </div>

      {/* BI 1 — MEJOR Y PEOR MES */}
      {bestWorst && (
        <div className="bi-card">
          <h3 className="bi-title">Mejor y Peor Mes del Periodo</h3>
          <div className="best-worst-grid">
            <div className="bw-box best">
              <div className="bw-label">Mejor Mes</div>
              <div className="bw-mes">{bestWorst.best.label}</div>
              <div className="bw-value">{money(bestWorst.best.total)}</div>
              <div className="bw-sub">{bestWorst.best.count} póliza{bestWorst.best.count !== 1 ? 's' : ''} · Neta {money(bestWorst.best.neta)}</div>
            </div>
            <div className="bw-divider"></div>
            <div className="bw-box worst">
              <div className="bw-label">Mes más bajo</div>
              <div className="bw-mes">{bestWorst.worst.label}</div>
              <div className="bw-value">{money(bestWorst.worst.total)}</div>
              <div className="bw-sub">{bestWorst.worst.count} póliza{bestWorst.worst.count !== 1 ? 's' : ''} · Neta {money(bestWorst.worst.neta)}</div>
            </div>
          </div>
        </div>
      )}

      {/* BI 2 — PRODUCTIVIDAD POR VENDEDOR EN EL PERIODO */}
      <div className="bi-card">
        <h3 className="bi-title">Productividad por Vendedor · {year}</h3>
        <p className="bi-subtitle">Solo meses seleccionados ({filteredPolizas.length} pólizas en el periodo).</p>
        {vendedorPeriod.length === 0 ? (
          <p style={{ color:'#94a3b8', textAlign:'center', padding:'16px' }}>Sin datos para el periodo.</p>
        ) : (
          <table className="bi-table-h">
            <thead>
              <tr><th>#</th><th>Vendedor</th><th>Prima Total</th><th>Pólizas</th><th>Ticket Prom.</th><th>Participación</th></tr>
            </thead>
            <tbody>
              {vendedorPeriod.map((v, i) => (
                <tr key={i}>
                  <td className="rank-cell">{i + 1}</td>
                  <td style={{ fontWeight:'600' }}>{v.vendedor}</td>
                  <td style={{ fontWeight:'700', color:'#1e40af' }}>{money(v.total)}</td>
                  <td>{v.count}</td>
                  <td>{money(v.ticket)}</td>
                  <td>
                    <div className="bar-wrap">
                      <div className="bar-fill" style={{ width:`${v.pct}%`, background:'#3b82f6' }}></div>
                      <span className="bar-label">{v.pct}%</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {/* BI 3 — TIPO DE PÓLIZA EN EL PERIODO */}
      <div className="bi-card">
        <h3 className="bi-title">Tipo de Póliza en el Periodo · {year}</h3>
        <p className="bi-subtitle">Distribución de prima y pólizas por tipo en los meses seleccionados.</p>
        {tipoPeriod.length === 0 ? (
          <p style={{ color:'#94a3b8', textAlign:'center', padding:'16px' }}>Sin datos para el periodo.</p>
        ) : (
          <div className="tipo-grid">
            {tipoPeriod.map((t, i) => (
              <div key={i} className="tipo-card">
                <div className="tipo-bar-line" style={{ background: TIPO_COLORS[i % TIPO_COLORS.length] }}></div>
                <div className="tipo-nombre">{t.tipo}</div>
                <div className="tipo-valor">{money(t.total)}</div>
                <div className="tipo-sub">{t.count} póliza{t.count !== 1 ? 's' : ''} · {t.pct}%</div>
                <div className="tipo-progress-bg">
                  <div className="tipo-progress-fill" style={{ width:`${t.pct}%`, background: TIPO_COLORS[i % TIPO_COLORS.length] }}></div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

    </div>
  )
}
