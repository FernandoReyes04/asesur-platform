import { useEffect, useState } from 'react'
import { PieChart, Pie, Cell, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import { supabase } from '../supabaseClient'
import { authFetch } from '../utils/authHeaders'
import GridSpinner from './GridSpinner'
import '../styles/DashboardHome.css'

export default function DashboardHome({ userName }) {
  const [loading, setLoading] = useState(true)
  const [birthdays, setBirthdays] = useState([])
  const [reminders, setReminders] = useState([])
  const [pieData, setPieData] = useState([])
  const [team, setTeam] = useState([])
  
  const [exchangeRates, setExchangeRates] = useState({
      usd: { today: 0, yesterday: 0 }, 
      udi: { today: 0, yesterday: 0 } 
  })

  // URL dinámica: usa variable de entorno, si no cae en dataService URL
  const API_URL = import.meta.env.VITE_API_URL || 'https://asesur-platform.onrender.com/api';

  const INSURER_COLORS = {
    'Banorte': '#EB0029', 'Qualitas': '#6A1B9A', 'Axa': '#00008F', 'HDI': '#009640',                
    'Atlas': '#F37021', 'Inbursa': '#004A8F', 'General de Seguros': '#00AEEF', 'Latino': '#89CFF0',             
    'default': '#999999'             
  }

  useEffect(() => {
    const fetchData = async () => {
      try {
        const today = new Date()
        const currentMonth = today.getMonth() + 1 
        const currentYear = today.getFullYear()
        const currentMonthStr = `${currentYear}-${String(currentMonth).padStart(2, '0')}`
        const todayStr = today.toISOString().split('T')[0]
        
        // 1. FINANZAS — proxy backend → Banxico SIE (oficial)
        const fetchFinancials = async () => {
            try {
                const res = await fetch(`${API_URL}/exchange`);
                if (!res.ok) throw new Error(`exchange error ${res.status}`);
                return await res.json();
            } catch (err) {
                console.error("Error obteniendo divisas desde Banxico:", err.message);
                return { usd: { today: 0, yesterday: 0 }, udi: { today: 0, yesterday: 0 } };
            }
        };
        const ratesData = await fetchFinancials();

        // 2. COBRANZA (Supabase directo está bien)
        const limitDate = new Date()
        limitDate.setDate(limitDate.getDate() + 15)
        const limitStr = limitDate.toISOString().split('T')[0]

        const { data: polizasVenc } = await supabase
          .from('polizas')
          .select('numero_poliza, aseguradora, recibo_inicio, clientes(nombre, apellido)')
          .gte('recibo_inicio', todayStr)
          .lte('recibo_inicio', limitStr)
          .neq('estado', 'pagado')
          .order('recibo_inicio', { ascending: true })
          .limit(5)

        // 3. VENTAS (USAMOS API_URL CON RUTA CORRECTA)
        const resMetrics = await authFetch(`${API_URL}/metrics`) 
        
        let chartData = []
        if(resMetrics.ok) {
            const metricsData = await resMetrics.json()
            if(metricsData && metricsData.insurerDetailed) {
                chartData = metricsData.insurerDetailed.map(ins => ({
                    name: ins.name,
                    value: ins.history[currentMonthStr] || 0
                })).filter(i => i.value > 0)
            }
        }

        // 4. EQUIPO
        const { data: profiles } = await supabase.from('profiles').select('id, nombre, email, rol').order('nombre', { ascending: true })

        // 5. CUMPLEAÑOS
        const { data: clients } = await supabase.from('clientes').select('nombre, apellido, fecha_nacimiento, telefono')
        
        const mesActualBirthdays = (clients || []).filter(c => {
            if(!c.fecha_nacimiento) return false;
            const dob = new Date(c.fecha_nacimiento)
            return (dob.getMonth() + 1) === currentMonth
        }).sort((a,b) => {
            const dayA = new Date(a.fecha_nacimiento).getDate()
            const dayB = new Date(b.fecha_nacimiento).getDate()
            return dayA - dayB
        }).slice(0, 5) 

        setExchangeRates(ratesData || { usd: {today:0, yesterday:0}, udi: {today:0, yesterday:0} })
        setReminders(polizasVenc || [])
        setPieData(chartData || [])
        setTeam(profiles || [])
        setBirthdays(mesActualBirthdays || [])
        setLoading(false)

      } catch (error) {
        console.error("Error dashboard:", error)
        setLoading(false)
      }
    }
    fetchData()
  }, [API_URL])

  const getInitials = (name) => name ? name.charAt(0).toUpperCase() : 'U'

  if (loading) {
    return (
      <div style={{height: '400px', display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'center', gap: '20px'}}>
        <GridSpinner />
        <div style={{color:'#64748b', fontSize:'14px', fontWeight:'500'}}>Cargando panel...</div>
      </div>
    )
  }

  return (
    <div className="dashboard-home-container">
      <h2 className="welcome-title">
         ¡Hola de nuevo, <span className="highlight-name">{userName || 'Usuario'}</span>!
      </h2>
      <p className="welcome-subtitle">Aquí tienes un resumen rápido de lo que pasa hoy en Grupo Asesur.</p>

      <div className="dashboard-grid">
        
        {/* 1. TIPO DE CAMBIO */}
        <div className="dashboard-card">
            <h3 className="card-title">Tipo de cambio</h3>
            <div className="table-container">
                <table className="dashboard-table">
                    <thead>
                        <tr><th>Divisa</th><th>Hoy</th><th>Ayer</th></tr>
                    </thead>
                    <tbody>
                        <tr className="row-border">
                            <td className="td-label">USD</td>
                            <td className="td-value-green">${exchangeRates?.usd?.today}</td>
                            <td className="td-value-gray">${exchangeRates?.usd?.yesterday}</td>
                        </tr>
                        <tr>
                            <td className="td-label">UDI's</td>
                            <td className="td-value-green">{exchangeRates?.udi?.today}</td>
                            <td className="td-value-gray">{exchangeRates?.udi?.yesterday}</td>
                        </tr>
                    </tbody>
                </table>
            </div>
            <p className="card-footer-note">* Fuente: Open Exchange & Banxico (Oficial)</p>
        </div>

        {/* 2. COBRANZA */}
        <div className="dashboard-card">
            <h3 className="card-title">Cobranza Urgente (15 días)</h3>
            {reminders.length === 0 ? (
                <div className="empty-state">Todo al día. ¡Excelente!</div>
            ) : (
                <ul className="list-container">
                    {reminders.map((p, i) => {
                        const diff = new Date(p.recibo_inicio) - new Date()
                        const days = Math.ceil(diff / (1000 * 60 * 60 * 24))
                        const isUrgent = days <= 3
                        return (
                            <li key={i} className="list-item">
                                <div>
                                    <strong className="item-primary">{p.clientes?.nombre} {p.clientes?.apellido}</strong>
                                    <span className="item-secondary">{p.aseguradora} • {p.numero_poliza}</span>
                                </div>
                                <div className={`days-badge ${isUrgent ? 'urgent' : 'warning'}`}>
                                    {days} días <br/><span className="days-label">restantes</span>
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}
        </div>

        {/* 3. VENTAS */}
        <div className="dashboard-card">
            <h3 className="card-title">Ventas del Mes Actual</h3>
            {pieData.length === 0 ? (
                <div className="empty-state">Sin ventas registradas este mes.</div>
            ) : (
                <div className="chart-wrapper">
                    <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <Pie 
                                data={pieData} cx="50%" cy="50%" innerRadius={50} outerRadius={80} paddingAngle={5} dataKey="value"
                            >
                                {pieData.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={INSURER_COLORS[entry.name] || INSURER_COLORS['default']} />
                                ))}
                            </Pie>
                            <Tooltip formatter={(val) => `$${val}`} />
                            <Legend layout="vertical" verticalAlign="middle" align="right" wrapperStyle={{fontSize:'11px'}}/>
                        </PieChart>
                    </ResponsiveContainer>
                </div>
            )}
        </div>

        {/* 4. EQUIPO */}
        <div className="dashboard-card">
            <h3 className="card-title">Equipo de Trabajo</h3>
            {team.length === 0 ? (
                <p className="empty-state">No hay usuarios.</p>
            ) : (
                <ul className="list-container">
                    {team.map((member, i) => (
                        <li key={i} className="list-item">
                            <div className="avatar-circle-large">{getInitials(member.nombre)}</div>
                            <div style={{flex:1}}>
                                <strong className="item-primary">{member.nombre}</strong>
                                <div className="item-secondary">{member.email}</div>
                            </div>
                        </li>
                    ))}
                </ul>
            )}
        </div>

        {/* 5. CUMPLEAÑOS */}
        <div className="dashboard-card">
            <h3 className="card-title">Cumpleaños del Mes</h3>
            {birthdays.length === 0 ? (
                <p className="empty-state">No hay cumpleañeros este mes.</p>
            ) : (
                <ul className="list-container">
                    {birthdays.map((c, i) => {
                        const dob = new Date(c.fecha_nacimiento)
                        const day = dob.getDate()
                        const ageTurning = new Date().getFullYear() - dob.getFullYear()
                        return (
                            <li key={i} className="list-item">
                                <div>
                                    <strong className="item-primary">{c.nombre} {c.apellido}</strong>
                                    <span className="item-secondary">Tel: {c.telefono || '-'}</span>
                                </div>
                                <div className="birthday-badge">Día {day} • {ageTurning} años</div>
                            </li>
                        )
                    })}
                </ul>
            )}
        </div>

      </div>
    </div>
  )
}