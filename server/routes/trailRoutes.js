import { Router } from 'express';
import {
  getTrails,
  createTrail,
  updateTrail,
  deleteTrail,
  reorderTrails,
} from '../controllers/trailController.js';

const router = Router();

router.get('/', getTrails);
router.post('/', createTrail);
// This must come before '/:id', or "reorder" would be treated as a trail id.
router.put('/reorder', reorderTrails);
router.put('/:id', updateTrail);
router.delete('/:id', deleteTrail);

export default router;