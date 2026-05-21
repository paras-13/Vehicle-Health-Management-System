import express from 'express'
import csvRoutes from './csvRoutes.js';
import healthRoutes from './healthRoutes.js';
const router = express.Router();

router.use('/', csvRoutes);
router.use('/', healthRoutes);

export default router;
