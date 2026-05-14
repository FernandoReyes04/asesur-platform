const { supabase } = require('../config/supabase');

class PolicyService {

  // --- LÓGICA PRIVADA: AUTOMATIZACIÓN DE ESTADOS ---
  // Estados inmunes al auto-update (los gestiona el agente manualmente)
  static IMMUNE_STATES = ['pagado', 'cancelada', 'activa', 'expediente'];

  async _enforcePolicyStatuses() {
    const today = new Date().toISOString().split('T')[0];

    // Construimos la query excluyendo todos los estados inmunes
    const buildImmune = (query) =>
      PolicyService.IMMUNE_STATES.reduce((q, s) => q.neq('estado', s), query);

    // 1. Marcar VENCIDO si pasó la fecha fin del último recibo
    const { error: errorVencido } = await buildImmune(
      supabase.from('polizas').update({ estado: 'vencido' }).lt('recibo_fin', today)
    );

    // 2. Marcar PENDIENTE si sigue en vigencia (corrige vencidos con fecha extendida)
    const { error: errorPendiente } = await buildImmune(
      supabase.from('polizas').update({ estado: 'pendiente' })
        .gte('recibo_fin', today)
        .neq('estado', 'vencido')
    );

    if (errorVencido || errorPendiente) {
      console.error("⚠️ Error actualizando estados automáticos:",
        errorVencido?.message || errorPendiente?.message);
    }
  }

  // --- MÉTODOS PÚBLICOS ---

  async getAllPolicies() {
    // Primero aseguramos que los estados estén al día
    await this._enforcePolicyStatuses();

    const { data, error } = await supabase
      .from('polizas')
      .select(`*, clientes ( nombre, apellido, telefono )`)
      .order('recibo_fin', { ascending: true });

    if (error) throw new Error(error.message);
    return data;
  }

  async getPoliciesByClientId(clienteId) {
    await this._enforcePolicyStatuses();

    const { data, error } = await supabase
        .from('polizas')
        .select('*')
        .eq('cliente_id', clienteId)
        .order('recibo_fin', { ascending: true }); // Agregué orden también aquí
    
    if (error) throw new Error(error.message);
    return data;
  }

  async createPolicy(policyData) {
    const recibos = policyData.recibos_vigencias || []
    const newPolicy = {
      ...policyData,
      estado: policyData.estado || 'pendiente',
      // Derivar inicio/fin del primer y último recibo si el front los omitió
      recibo_inicio: policyData.recibo_inicio || recibos[0]?.inicio || null,
      recibo_fin: policyData.recibo_fin || recibos[recibos.length - 1]?.fin || null,
    }

    const { data, error } = await supabase
      .from('polizas')
      .insert([newPolicy])
      .select()

    if (error) throw new Error(error.message)
    return data[0]
  }

  async updatePolicy(id, updates) {
    const { data, error } = await supabase
        .from('polizas')
        .update(updates)
        .eq('id', id)
        .select();

    if (error) throw new Error(error.message);
    return data[0];
  }
  // Eliminar una póliza por ID
    async deletePolicy(id) {
        const { error } = await supabase
            .from('polizas')
            .delete()
            .eq('id', id);

        if (error) {
            throw new Error(`Error al eliminar póliza: ${error.message}`);
        }

        return { message: "Póliza eliminada correctamente" };
    }

  // Método unificado para cambios de estado rápidos
  async changeStatus(id, newStatus) {
    const { data, error } = await supabase
        .from('polizas')
        .update({ estado: newStatus })
        .eq('id', id)
        .select();

    if (error) throw new Error(error.message);
    return { message: `Póliza marcada como ${newStatus}`, data: data[0] };
  }
}

module.exports = new PolicyService();