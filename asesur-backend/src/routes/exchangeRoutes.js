const express = require('express');
const router = express.Router();
const exchangeController = require('../controllers/exchangeController');

// GET /api/exchange — público, datos financieros no requieren auth
router.get('/', exchangeController.getExchangeRates);

module.exports = router;
