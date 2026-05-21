import express from 'express';
import { healthCheck, predictHealth, predictSingle } from '../controllers/healthController.js';
const router = express.Router();

router.get('/health', healthCheck);
router.post('/predict-health', predictHealth);
router.post('/predict-single', predictSingle);

export default router;
