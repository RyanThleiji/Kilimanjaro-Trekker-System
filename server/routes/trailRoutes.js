import { Router } from 'express';
import {
  getTrails,
  createTrail,
  updateTrail,
  deleteTrail,
} from '../controllers/trailController.js';

const router = Router();

router.get('/', getTrails);
router.post('/', createTrail);
router.put('/:id', updateTrail);
router.delete('/:id', deleteTrail);

export default router;
