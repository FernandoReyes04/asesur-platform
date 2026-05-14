const express = require('express');
const router = express.Router();
const resetController = require('../controllers/resetController');

router.post('/request', resetController.requestReset);
router.get('/verify', resetController.verifyReset);
router.get('/check-token', resetController.checkToken);
router.post('/confirm', resetController.confirmReset);

module.exports = router;
