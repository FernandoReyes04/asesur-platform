const express = require('express');
const router = express.Router();
const configController = require('../controllers/configController');

const authMiddleware = require('../middlewares/authMiddleware');
const adminOnly = require('../middlewares/adminOnly');
const validateSchema = require('../middlewares/validateSchema');

const { updateConfigSchema } = require('../schemas/configSchema');

// --- RUTAS EXISTENTES ---

// GET: Solo requiere estar logueado
router.get('/', authMiddleware, configController.getConfig);

// PUT: Requiere estar logueado y enviar datos validos
router.put(
  '/',
  authMiddleware,
  validateSchema(updateConfigSchema),
  configController.updateConfig
);

// --- RUTAS ADMIN ---

// Empleados
router.get('/employees', authMiddleware, adminOnly, configController.getEmployees);
router.put('/employees/:id', authMiddleware, adminOnly, configController.updateEmployee);
router.delete('/employees/:id', authMiddleware, adminOnly, configController.deactivateEmployee);

// Catalogos
router.get('/catalogs', authMiddleware, adminOnly, configController.getCatalogs);
router.put('/catalogs/:key', authMiddleware, adminOnly, configController.updateCatalog);

module.exports = router;
