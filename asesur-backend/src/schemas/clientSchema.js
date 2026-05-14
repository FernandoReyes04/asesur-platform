const Joi = require('joi');

const createClientSchema = Joi.object({
  nombre: Joi.string().min(2).max(50).required().messages({
    'string.empty': 'El nombre es obligatorio',
    'string.min': 'El nombre debe tener al menos 2 letras'
  }),

  apellido: Joi.string().min(2).max(50).required(),

  email: Joi.string().email().allow('').optional(),

  // Acepta 10 dígitos puros o formato (+52) XXX-XXX-XXXX
  telefono: Joi.string()
    .pattern(/^(\(\+52\)\s?\d{3}-\d{3}-\d{4}|\d{10})$/)
    .required()
    .messages({ 'string.pattern.base': 'El teléfono debe tener 10 dígitos' }),

  rfc: Joi.string()
    .pattern(/^[A-ZÑ&]{3,4}\d{6}(?:[A-Z\d]{3})?$/)
    .allow('')
    .optional()
    .messages({ 'string.pattern.base': 'El formato del RFC no es válido' }),

  tipo_persona: Joi.string().valid('Física', 'Moral').default('Física'),

  direccion:        Joi.string().allow('').optional(),
  colonia:          Joi.string().allow('').optional(),
  municipio:        Joi.string().allow('').optional(),
  estado_direccion: Joi.string().allow('').optional(),

  // Campos adicionales que envía el frontend
  fecha_nacimiento: Joi.string().allow('', null).optional(),
  ine_url:          Joi.string().allow('', null).optional(),
  fecha_limite:     Joi.string().allow('', null).optional(),
  agente_id:        Joi.string().allow('', null).optional(),
}).options({ allowUnknown: true });

module.exports = { createClientSchema };