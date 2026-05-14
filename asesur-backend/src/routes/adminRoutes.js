const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');

// POST /api/auth/admin/request-verify — solicitar email de verificación
router.post('/request-verify', adminController.requestVerify);

// GET /api/auth/admin/verify?token=xxx — clic desde el email
router.get('/verify', adminController.verifyAdmin);

// GET /api/auth/admin/check-token?token=xxx — polling desde el frontend
router.get('/check-token', adminController.checkToken);

// POST /api/auth/admin/register-employee — crear la cuenta del empleado
router.post('/register-employee', adminController.registerEmployee);

module.exports = router;
