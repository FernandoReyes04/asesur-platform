const { supabase } = require('../config/supabase');

module.exports = async (req, res, next) => {
  try {
    const { data: profile } = await supabase
      .from('profiles')
      .select('rol')
      .eq('id', req.user?.id)
      .maybeSingle();

    if (!profile || profile.rol !== 'admin') {
      return res.status(403).json({ error: 'Solo administradores.' });
    }

    next();
  } catch (error) {
    next(error);
  }
};
