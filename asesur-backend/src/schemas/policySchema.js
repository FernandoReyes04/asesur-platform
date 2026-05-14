const Joi = require('joi');

const createPolicySchema = Joi.object({
  // Relación obligatoria
  cliente_id: Joi.string().required().messages({
    'any.required': 'La póliza debe estar asociada a un cliente'
  }),

  // Datos Generales
  numero_poliza: Joi.string().required(),
  aseguradora: Joi.string().required(),
  tipo_poliza: Joi.string().optional().allow(''),
  forma_pago: Joi.string()
    .valid('Anual', 'Semestral', 'Trimestral', 'Bimestral', 'Cuatrimestral', 'Mensual', 'Contado')
    .optional(),
  vendedor: Joi.string().optional().allow(''),

  // Vigencia general de póliza
  poliza_inicio: Joi.date().iso().required(),
  poliza_fin: Joi.date().iso().required().greater(Joi.ref('poliza_inicio')).messages({
    'date.greater': 'La fecha fin de póliza debe ser posterior al inicio'
  }),

  // Recibos subsecuentes: array de {inicio, fin, estado}
  recibos_vigencias: Joi.array()
    .items(
      Joi.object({
        inicio: Joi.date().iso().required(),
        fin:    Joi.date().iso().required(),
        estado: Joi.string()
          .valid('pendiente', 'pagado', 'cancelada', 'vencido')
          .optional(),
      })
    )
    .optional(),

  // Atajos del primer/último recibo (derivados del array, para compatibilidad y búsquedas)
  recibo_inicio: Joi.date().iso().optional().allow('', null),
  recibo_fin: Joi.date().iso().optional().allow('', null),

  // Dineros
  prima_neta: Joi.number().min(0).optional(),
  prima_total: Joi.number().min(0).required(),
  numero_recibo: Joi.string().optional().allow(''),

  // Estado
  estado: Joi.string().valid('pendiente', 'activa', 'pagado', 'expediente', 'cancelada', 'vencido', 'renovada').optional()
});

const updatePolicySchema = createPolicySchema.fork(
  Object.keys(createPolicySchema.describe().keys),
  (schema) => schema.optional()
);

module.exports = { createPolicySchema, updatePolicySchema };
