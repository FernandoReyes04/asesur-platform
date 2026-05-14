import { useEffect, useState, useMemo } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer, PieChart, Pie, Cell, AreaChart, Area } from 'recharts'
import { supabase } from '../supabaseClient'
import { authFetch } from '../utils/authHeaders'
import GridSpinner from './GridSpinner'
import '../styles/MetricsView.css'

export default function MetricsView({ onViewHistory }) {
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api'

  const [metrics, setMetrics] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  
  const [rawPolicyData, setRawPolicyData]           = useState([])
  const [selectedTipoPoliza, setSelectedTipoPoliza] = useState('Todos')
  const [tiposPoliza, setTiposPoliza]               = useState(['Todos'])
  const [selectedInsurer, setSelectedInsurer]       = useState('Banorte')
  const [allPolizasBI, setAllPolizasBI]             = useState([])
  const ASEGURADORAS_LIST = ['Banorte', 'Atlas', 'Qualitas', 'Inbursa', 'General de Seguros', 'Latino', 'HDI', 'Axa']

  // Defining color mapping for insurers
  const INSURER_COLORS = {
    'Banorte': '#EB0029',            // Rojo
    'Qualitas': '#6A1B9A',           // Morado
    'Axa': '#00008F',                // Azul (AXA usa un azul oscuro característico)
    'HDI': '#009640',                // Verde
    'Atlas': '#F37021',              // Naranja
    'Inbursa': '#004A8F',            // Azul Fuerte
    'General de Seguros': '#00AEEF', // Azul Cian
    'Latino': '#89CFF0',             // Azul Claro (Baby Blue)
    // Fallback color for unknown insurers
    'default': '#999999' 
  }

  useEffect(() => {
    // 1. Carga Métricas
    const fetchFinancials = authFetch(`${API_URL}/metrics`)
      .then(res => {
        if (!res.ok) throw new Error('Error conectando al servidor')
        return res.json()       
      })

    // 2. Carga Demografía (cruzada con tipo_poliza)
    const fetchDemographics = async () => {
        const { data: polizas } = await supabase
            .from('polizas')
            .select('tipo_poliza, clientes(id, fecha_nacimiento)')

        if (!polizas || polizas.length === 0) return

        const TIPOS_FIJOS = ['Seguro de Vida', 'Seguro de Auto', 'Seguro de Gastos Médicos Mayores', 'Seguro de Daños', 'Plan Personal de Retiro']
        const tiposDB = polizas.map(p => p.tipo_poliza).filter(Boolean)
        const tipos = ['Todos', ...Array.from(new Set([...TIPOS_FIJOS, ...tiposDB])).sort()]
        setTiposPoliza(tipos)
        setRawPolicyData(polizas)
    }

    // 3. Carga datos BI (vendedor, riesgo, pareto)
    const fetchBI = async () => {
      const { data } = await supabase
        .from('polizas')
        .select('id, cliente_id, vendedor, tipo_poliza, aseguradora, prima_total, poliza_fin, estado, clientes(id, nombre, apellido)')
      setAllPolizasBI(data || [])
    }

    Promise.all([fetchFinancials, fetchDemographics(), fetchBI()])
      .then(([financialData]) => {
        setMetrics(financialData)
        if(financialData.insurerDetailed?.length > 0) setSelectedInsurer(financialData.insurerDetailed[0].name)
        setLoading(false)
      })
      .catch(err => {
        console.error(err)
        setError(err.message)
        setLoading(false)
      })
  }, [])

  const currentStats = useMemo(() => {
      if (!metrics) return { total: 0, neta: 0, count: 0, monthName: '' };
      
      const today = new Date();
      const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;
      
      const stats = metrics.monthlyData.find(m => m.mes === currentMonthStr) || { total: 0, neta: 0, count: 0 };
      const monthName = today.toLocaleString('es-MX', { month: 'long' });
      
      return { ...stats, monthName: monthName.charAt(0).toUpperCase() + monthName.slice(1) };
  }, [metrics])

  const demographics = useMemo(() => {
    const source = selectedTipoPoliza === 'Todos'
      ? rawPolicyData
      : rawPolicyData.filter(p => p.tipo_poliza === selectedTipoPoliza)

    // Deduplicar por cliente para no contar el mismo cliente dos veces
    const seenIds = new Set()
    const clients = []
    source.forEach(p => {
      if (p.clientes && !seenIds.has(p.clientes.id)) {
        seenIds.add(p.clientes.id)
        clients.push(p.clientes)
      }
    })

    let totalAge = 0, validCount = 0, minAge = 100, maxAge = 0
    const ranges = { '18-30': 0, '31-45': 0, '46-60': 0, '60+': 0 }

    clients.forEach(c => {
      if (c.fecha_nacimiento) {
        const age = new Date().getFullYear() - new Date(c.fecha_nacimiento).getFullYear()
        if (age > 0 && age < 110) {
          totalAge += age; validCount++
          if (age < minAge) minAge = age
          if (age > maxAge) maxAge = age
          if (age <= 30) ranges['18-30']++
          else if (age <= 45) ranges['31-45']++
          else if (age <= 60) ranges['46-60']++
          else ranges['60+']++
        }
      }
    })

    const avg = validCount > 0 ? (totalAge / validCount).toFixed(1) : 0
    const groups = [
      { range: 'Jóvenes (18-30)',        count: ranges['18-30'], pct: validCount ? ((ranges['18-30']/validCount)*100).toFixed(0) : 0 },
      { range: 'Adultos Jóvenes (31-45)', count: ranges['31-45'], pct: validCount ? ((ranges['31-45']/validCount)*100).toFixed(0) : 0 },
      { range: 'Adultos Maduros (46-60)', count: ranges['46-60'], pct: validCount ? ((ranges['46-60']/validCount)*100).toFixed(0) : 0 },
      { range: 'Adultos Mayores (60+)',   count: ranges['60+'],   pct: validCount ? ((ranges['60+']/validCount)*100).toFixed(0) : 0 },
    ].sort((a, b) => b.count - a.count)

    return { average: avg, youngest: minAge === 100 ? 0 : minAge, oldest: maxAge, groups, total: validCount }
  }, [rawPolicyData, selectedTipoPoliza])

  const currentMonthPieData = useMemo(() => {
      if (!metrics) return [];
      const today = new Date();
      const currentMonthStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}`;

      return metrics.insurerDetailed.map(insurer => ({
          name: insurer.name,
          value: insurer.history[currentMonthStr] || 0
      })).filter(item => item.value > 0)
  }, [metrics])

  // --- BI: PRODUCTIVIDAD POR VENDEDOR ---
  const vendedorStats = useMemo(() => {
    const map = {}
    allPolizasBI.forEach(p => {
      const v = p.vendedor || 'Sin asignar'
      if (!map[v]) map[v] = { vendedor: v, total: 0, count: 0 }
      map[v].total += p.prima_total || 0
      map[v].count++
    })
    return Object.values(map)
      .map(v => ({ ...v, ticket: v.count > 0 ? v.total / v.count : 0 }))
      .sort((a, b) => b.total - a.total)
  }, [allPolizasBI])

  // --- BI: PROYECCIÓN DE INGRESOS EN RIESGO ---
  const riesgoData = useMemo(() => {
    const today = new Date().toISOString().split('T')[0]
    const d30 = new Date(); d30.setDate(d30.getDate() + 30)
    const d60 = new Date(); d60.setDate(d60.getDate() + 60)
    const s30 = d30.toISOString().split('T')[0]
    const s60 = d60.toISOString().split('T')[0]

    let riesgo30 = 0, count30 = 0, riesgo60 = 0, count60 = 0, perdido = 0, countPerdido = 0

    allPolizasBI.forEach(p => {
      if (!p.poliza_fin) return
      const activa = !['cancelada', 'renovada'].includes(p.estado)
      if (activa && p.poliza_fin >= today && p.poliza_fin <= s30) { riesgo30 += p.prima_total || 0; count30++ }
      if (activa && p.poliza_fin >= today && p.poliza_fin <= s60) { riesgo60 += p.prima_total || 0; count60++ }
      if (p.estado === 'cancelada' || (p.poliza_fin < today && !['renovada'].includes(p.estado))) {
        perdido += p.prima_total || 0; countPerdido++
      }
    })
    return { riesgo30, count30, riesgo60, count60, perdido, countPerdido }
  }, [allPolizasBI])

  // --- BI: CONCENTRACIÓN DE CARTERA (PARETO) ---
  const paretoData = useMemo(() => {
    const clientMap = {}
    allPolizasBI.forEach(p => {
      const id = p.cliente_id
      const nombre = p.clientes ? `${p.clientes.nombre} ${p.clientes.apellido}` : 'Desconocido'
      if (!clientMap[id]) clientMap[id] = { nombre, total: 0, count: 0 }
      clientMap[id].total  += p.prima_total || 0
      clientMap[id].count++
    })
    const clients = Object.values(clientMap).sort((a, b) => b.total - a.total)
    const totalRevenue = clients.reduce((s, c) => s + c.total, 0)
    let cumulative = 0
    const ranked = clients.map((c, i) => {
      cumulative += c.total
      return { ...c, rank: i + 1, pct: totalRevenue ? +((c.total / totalRevenue) * 100).toFixed(1) : 0, cumPct: totalRevenue ? +((cumulative / totalRevenue) * 100).toFixed(1) : 0 }
    })
    const top20n = Math.max(1, Math.ceil(clients.length * 0.2))
    const top20Rev = clients.slice(0, top20n).reduce((s, c) => s + c.total, 0)
    const top20Pct = totalRevenue ? +((top20Rev / totalRevenue) * 100).toFixed(1) : 0

    const insurerMap = {}
    allPolizasBI.forEach(p => {
      const a = p.aseguradora || 'Otra'
      if (!insurerMap[a]) insurerMap[a] = { name: a, total: 0, count: 0 }
      insurerMap[a].total += p.prima_total || 0
      insurerMap[a].count++
    })
    const insurers = Object.values(insurerMap).sort((a, b) => b.total - a.total)

    return { clients: ranked.slice(0, 10), top20n, top20Pct, totalClients: clients.length, insurers, totalRevenue }
  }, [allPolizasBI])

  if (loading) {
    return (
      <div style={{
        height: '400px', 
        display: 'flex', 
        flexDirection: 'column', 
        justifyContent: 'center', 
        alignItems: 'center', 
        gap: '20px'
      }}>
        <GridSpinner />
        <div style={{color:'#64748b', fontSize:'14px', fontWeight:'500'}}>
          Cargando panel...
        </div>
      </div>
    )
  }
  if (error) return <div className="error-container"><h2>Error de conexión</h2><p>{error}</p></div>

  const money = (val) => new Intl.NumberFormat('es-MX', { style: 'currency', currency: 'MXN' }).format(val)
  const currentInsurerData = metrics.insurerDetailed?.find(i => i.name === selectedInsurer)
  const availableOptions = Array.from(new Set([...ASEGURADORAS_LIST, ...(metrics.insurerDetailed?.map(i => i.name) || [])])).sort()

  return (
    <div className="metrics-container">
      
      {/* HEADER */}
      <div className="header-row">
        <div>
            <h2 className="page-title">Reporte Financiero</h2>
            <p className="page-subtitle">
                Panorama actual de <strong>{currentStats.monthName}</strong> y acumulados.
            </p>
        </div>
        
        <button onClick={onViewHistory} className="history-btn">
            Ver Historial Comparativo
        </button>
      </div>

      {/* 1. TARJETAS (ENFOQUE: MES ACTUAL) */}
      <div className="kpi-grid">
        <div className="kpi-card">
            <div className="kpi-title">Ventas de {currentStats.monthName}</div>
            <div className="kpi-value blue">{money(currentStats.total)}</div>
            <div className="kpi-subtitle">Prima Total colocada</div>
        </div>
        
        <div className="kpi-card">
            <div className="kpi-title">Pólizas {currentStats.monthName}</div>
            <div className="kpi-value">{currentStats.count}</div>
            <div className="kpi-subtitle">Cerradas este mes</div>
        </div>

        <div className="kpi-card dark">
            <div className="kpi-title dark">
                Utilidad Neta {currentStats.monthName}
            </div>
            <div className="kpi-value green">{money(currentStats.neta)}</div>
            <div className="kpi-subtitle dark">Ganancia del periodo</div>
        </div>
      </div>

      <div className="charts-grid">
        
        {/* 2. GRÁFICA DE BARRAS */}
        <div className="chart-card">
            <div className="chart-header">
                <h3 className="chart-title">Historial Anual</h3>
                <p className="chart-subtitle">Tendencia de ventas mes a mes.</p>
            </div>
            <div className="chart-wrapper">
                <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={metrics.monthlyData}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="mes" />
                        <YAxis />
                        <Tooltip formatter={(value) => money(value)} />
                        <Legend />
                        <Bar dataKey="total" name="Prima Total" fill="#003786" radius={[4, 4, 0, 0]} />
                        <Bar dataKey="neta" name="Utilidad Neta" fill="#166be5" radius={[4, 4, 0, 0]} />
                    </BarChart>
                </ResponsiveContainer>
            </div>
        </div>

        {/* 3. GRÁFICA DE PASTEL (ACTUALIZADA CON COLORES) */}
        <div className="chart-card">
            <div className="chart-header">
                <h3 className="chart-title">Participación por Aseguradora: {currentStats.monthName}</h3>
                <p className="chart-subtitle">Participación de mercado actual.</p>
            </div>
            
            {currentMonthPieData.length === 0 ? (
                <div className="empty-chart">
                    Sin ventas este mes.
                </div>
            ) : (
                <div className="chart-wrapper">
                    <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <Pie 
                                data={currentMonthPieData} 
                                cx="50%" 
                                cy="50%" 
                                innerRadius={60} 
                                outerRadius={100} 
                                paddingAngle={5} 
                                dataKey="value"
                            >
                                {/* Mapping colors based on entry name */}
                                {currentMonthPieData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={INSURER_COLORS[entry.name] || INSURER_COLORS['default']} />
                                ))}
                            </Pie>
                            <Tooltip formatter={(value) => money(value)} />
                            <Legend />
                        </PieChart>
                    </ResponsiveContainer>
                </div>
            )}
        </div>
      </div>

      {/* --- DEMOGRAFÍA --- */}
      <div className="demographics-section">
          <div className="section-header" style={{ display:'flex', alignItems:'center', justifyContent:'space-between', flexWrap:'wrap', gap:'12px' }}>
             <div>
               <h3 className="section-title">Perfil Demográfico</h3>
               <p className="section-subtitle">
                 {selectedTipoPoliza === 'Todos'
                   ? `Cartera completa · ${demographics.total} clientes`
                   : `${selectedTipoPoliza} · ${demographics.total} clientes`}
               </p>
             </div>
             <select
               value={selectedTipoPoliza}
               onChange={e => setSelectedTipoPoliza(e.target.value)}
               className="filter-select"
             >
               {tiposPoliza.map(t => <option key={t} value={t}>{t === 'Todos' ? 'Todos los tipos' : t}</option>)}
             </select>
          </div>

          <div className="demographics-grid">
              <div className="stats-column">
                  <div className="avg-card">
                      <div className="avg-label">Edad Promedio</div>
                      <div className="avg-value">{demographics.average} <span className="avg-unit">años</span></div>
                  </div>
                  <div className="min-max-row">
                      <div className="stat-box green">
                          <div className="stat-label green">MÁS JOVEN</div>
                          <div className="stat-number green">{demographics.youngest}</div>
                      </div>
                      <div className="stat-box red">
                          <div className="stat-label red">MÁS GRANDE</div>
                          <div className="stat-number red">{demographics.oldest}</div>
                      </div>
                  </div>
              </div>

              <div className="table-column">
                  <h4>Distribución por Rango de Edad</h4>
                  <table className="demographics-table">
                      <thead>
                          <tr>
                              <th>Grupo</th>
                              <th>Clientes</th>
                              <th>Porcentaje</th>
                          </tr>
                      </thead>
                      <tbody>
                          {demographics.groups.map((g, i) => (
                              <tr key={i}>
                                  <td style={{fontWeight:'500', color:'#334155'}}>
                                      <span className="legend-dot" style={{ background: i===0?'#3b82f6':'#cbd5e1' }}></span>
                                      {g.range}
                                  </td>
                                  <td style={{fontWeight:'bold'}}>{g.count}</td>
                                  <td>
                                      <div style={{display:'flex', alignItems:'center', gap:'10px'}}>
                                          <div className="progress-bar-bg">
                                              <div className="progress-bar-fill" style={{width:`${g.pct}%`}}></div>
                                          </div>
                                          <span className="progress-text">{g.pct}%</span>
                                      </div>
                                  </td>
                              </tr>
                          ))}
                      </tbody>
                  </table>
              </div>
          </div>
      </div>

      {/* 4. FILTRO DETALLADO POR ASEGURADORA */}
      <div className="chart-card" style={{minHeight:'auto'}}>
         <div className="filter-header">
            <h3 className="chart-title">Detalle por Aseguradora (Histórico)</h3>
            <select 
                value={selectedInsurer} 
                onChange={(e) => setSelectedInsurer(e.target.value)}
                className="filter-select"
            >
                {availableOptions.map(name => <option key={name} value={name}>{name}</option>)}
            </select>
         </div>

         {currentInsurerData ? (
             <div className="detail-grid">
                 <div className="detail-stats">
                     <div className="detail-box">
                         <div className="detail-label">VENTAS TOTALES</div>
                         <div className="detail-value blue">{money(currentInsurerData.totalSales)}</div>
                     </div>
                     <div className="detail-box">
                         <div className="detail-label">PÓLIZAS TOTALES</div>
                         <div className="detail-value dark">{currentInsurerData.totalCount}</div>
                     </div>
                 </div>
                 <div className="detail-chart-container">
                    <ResponsiveContainer width="100%" height="100%">
                        <AreaChart data={currentInsurerData.chartData}>
                            <defs>
                                <linearGradient id="colorVenta" x1="0" y1="0" x2="0" y2="1">
                                    <stop offset="5%" stopColor={INSURER_COLORS[selectedInsurer] || '#003786'} stopOpacity={0.8}/>
                                    <stop offset="95%" stopColor={INSURER_COLORS[selectedInsurer] || '#166be5'} stopOpacity={0}/>
                                </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="mes" />
                            <YAxis />
                            <Tooltip formatter={(value) => money(value)} />
                            <Area type="monotone" dataKey="venta" stroke={INSURER_COLORS[selectedInsurer] || '#166be5'} fillOpacity={1} fill="url(#colorVenta)" />
                        </AreaChart>
                    </ResponsiveContainer>
                 </div>
             </div>
         ) : (
             <div className="empty-detail">
                <p>No hay ventas registradas para <strong>{selectedInsurer}</strong>.</p>
             </div>
         )}
      </div>

      {/* BI 1: PROYECCIÓN DE INGRESOS EN RIESGO */}
      <div className="bi-section">
        <div className="bi-section-header">
          <h3 className="chart-title">Proyección de Ingresos en Riesgo</h3>
          <p className="chart-subtitle">Primas en riesgo por vencimiento y ya perdidas por cancelación.</p>
        </div>
        <div className="riesgo-grid">
          <div className="riesgo-card riesgo-30">
            <div className="riesgo-label">Vencen en 30 días</div>
            <div className="riesgo-value">{money(riesgoData.riesgo30)}</div>
            <div className="riesgo-count">{riesgoData.count30} póliza{riesgoData.count30 !== 1 ? 's' : ''}</div>
          </div>
          <div className="riesgo-card riesgo-60">
            <div className="riesgo-label">Vencen en 60 días</div>
            <div className="riesgo-value">{money(riesgoData.riesgo60)}</div>
            <div className="riesgo-count">{riesgoData.count60} póliza{riesgoData.count60 !== 1 ? 's' : ''}</div>
          </div>
          <div className="riesgo-card riesgo-perdido">
            <div className="riesgo-label">Ya perdido (canceladas/vencidas)</div>
            <div className="riesgo-value perdido">{money(riesgoData.perdido)}</div>
            <div className="riesgo-count">{riesgoData.countPerdido} póliza{riesgoData.countPerdido !== 1 ? 's' : ''}</div>
          </div>
        </div>
      </div>

      {/* BI 2: PRODUCTIVIDAD POR VENDEDOR */}
      <div className="bi-section">
        <div className="bi-section-header">
          <h3 className="chart-title">Productividad por Vendedor</h3>
          <p className="chart-subtitle">Ranking de colocación de prima total, pólizas cerradas y ticket promedio.</p>
        </div>
        {vendedorStats.length === 0 ? (
          <p style={{color:'#94a3b8', textAlign:'center', padding:'20px'}}>Sin datos de vendedores.</p>
        ) : (
          <div className="vendedor-table-wrap">
            <table className="bi-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Vendedor</th>
                  <th>Prima Total</th>
                  <th>Pólizas</th>
                  <th>Ticket Promedio</th>
                  <th>Participación</th>
                </tr>
              </thead>
              <tbody>
                {vendedorStats.map((v, i) => {
                  const totalGlobal = vendedorStats.reduce((s, x) => s + x.total, 0)
                  const pct = totalGlobal ? ((v.total / totalGlobal) * 100).toFixed(1) : 0
                  return (
                    <tr key={i}>
                      <td style={{fontWeight:'700', color:'#64748b'}}>{i + 1}</td>
                      <td style={{fontWeight:'600'}}>{v.vendedor}</td>
                      <td style={{fontWeight:'700', color:'#1e40af'}}>{money(v.total)}</td>
                      <td>{v.count}</td>
                      <td>{money(v.ticket)}</td>
                      <td>
                        <div style={{display:'flex', alignItems:'center', gap:'8px'}}>
                          <div style={{flex:1, height:'6px', background:'#e2e8f0', borderRadius:'3px'}}>
                            <div style={{width:`${pct}%`, height:'100%', background:'#3b82f6', borderRadius:'3px'}}></div>
                          </div>
                          <span style={{fontSize:'11px', color:'#475569', minWidth:'36px'}}>{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* BI 3: CONCENTRACIÓN DE CARTERA (PARETO) */}
      <div className="bi-section">
        <div className="bi-section-header">
          <h3 className="chart-title">Concentración de Cartera</h3>
          <p className="chart-subtitle">
            El <strong>{paretoData.top20Pct}%</strong> de los ingresos proviene del top {paretoData.top20n} cliente{paretoData.top20n !== 1 ? 's' : ''} ({paretoData.totalClients > 0 ? ((paretoData.top20n / paretoData.totalClients) * 100).toFixed(0) : 0}% de la cartera).
          </p>
        </div>
        <div className="pareto-grid">
          <div>
            <h4 style={{fontSize:'13px', fontWeight:'600', color:'#374151', marginBottom:'10px'}}>Top 10 Clientes por Prima</h4>
            <table className="bi-table">
              <thead>
                <tr><th>#</th><th>Cliente</th><th>Prima Total</th><th>% Acumulado</th></tr>
              </thead>
              <tbody>
                {paretoData.clients.map((c, i) => (
                  <tr key={i} style={{background: c.cumPct <= 80 ? '#eff6ff' : undefined}}>
                    <td style={{fontWeight:'700', color:'#64748b'}}>{c.rank}</td>
                    <td style={{fontWeight:'500'}}>{c.nombre}</td>
                    <td style={{fontWeight:'700', color:'#1e40af'}}>{money(c.total)}</td>
                    <td>
                      <span style={{
                        fontSize:'11px', fontWeight:'600', padding:'2px 7px', borderRadius:'8px',
                        background: c.cumPct <= 80 ? '#dbeafe' : '#f1f5f9',
                        color: c.cumPct <= 80 ? '#1e40af' : '#475569'
                      }}>{c.cumPct}%</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div>
            <h4 style={{fontSize:'13px', fontWeight:'600', color:'#374151', marginBottom:'10px'}}>Concentración por Aseguradora</h4>
            <table className="bi-table">
              <thead>
                <tr><th>Aseguradora</th><th>Prima</th><th>Pólizas</th><th>%</th></tr>
              </thead>
              <tbody>
                {paretoData.insurers.map((ins, i) => {
                  const pct = paretoData.totalRevenue ? ((ins.total / paretoData.totalRevenue) * 100).toFixed(1) : 0
                  return (
                    <tr key={i}>
                      <td style={{fontWeight:'500'}}>{ins.name}</td>
                      <td style={{fontWeight:'700', color:'#1e40af'}}>{money(ins.total)}</td>
                      <td>{ins.count}</td>
                      <td>
                        <div style={{display:'flex', alignItems:'center', gap:'6px'}}>
                          <div style={{flex:1, height:'6px', background:'#e2e8f0', borderRadius:'3px'}}>
                            <div style={{width:`${pct}%`, height:'100%', background: INSURER_COLORS[ins.name] || '#6366f1', borderRadius:'3px'}}></div>
                          </div>
                          <span style={{fontSize:'11px', color:'#475569', minWidth:'32px'}}>{pct}%</span>
                        </div>
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

    </div>
  )
}