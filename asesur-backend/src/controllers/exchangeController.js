const BANXICO_BASE = 'https://www.banxico.org.mx/SieAPIRest/service/v1/series';
// SP68257 = UDI, SF43718 = USD/MXN FIX
const SERIES = 'SP68257,SF43718';

let cache = { data: null, timestamp: 0 };
const CACHE_TTL = 60 * 60 * 1000; // 1 hora (UDI cambia una vez al día)

const getExchangeRates = async (req, res, next) => {
  try {
    if (cache.data && (Date.now() - cache.timestamp) < CACHE_TTL) {
      return res.json(cache.data);
    }

    const token = process.env.BANXICO_TOKEN;
    if (!token) {
      return res.status(503).json({ error: 'BANXICO_TOKEN no configurado en .env' });
    }

    // Últimos 7 días para cubrir fines de semana/festivos sin datos
    const today = new Date();
    const weekAgo = new Date(today);
    weekAgo.setDate(weekAgo.getDate() - 7);
    const fmt = (d) => d.toISOString().split('T')[0];

    const res_ = await fetch(
      `${BANXICO_BASE}/${SERIES}/datos/${fmt(weekAgo)}/${fmt(today)}`,
      { headers: { 'Bmx-Token': token } }
    );
    const data = await res_.json();

    if (data.error) {
      return res.status(502).json({ error: data.error.mensaje || 'Error Banxico' });
    }

    const parse = (series) => {
      const valid = series.datos.filter(d => d.dato !== 'N/E');
      return {
        today: valid.at(-1)?.dato ?? '0',
        yesterday: valid.at(-2)?.dato ?? valid.at(-1)?.dato ?? '0',
      };
    };

    const udiSeries = data.bmx.series.find(s => s.idSerie === 'SP68257');
    const usdSeries = data.bmx.series.find(s => s.idSerie === 'SF43718');

    const result = {
      udi: parse(udiSeries),
      usd: parse(usdSeries),
    };

    cache = { data: result, timestamp: Date.now() };
    res.json(result);
  } catch (error) {
    next(error);
  }
};

module.exports = { getExchangeRates };
