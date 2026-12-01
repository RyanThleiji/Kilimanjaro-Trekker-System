import { Router } from 'express';
import {
  getFacilities,
  getFacility,
  createFacility,
  updateFacility,
  deleteFacility,
} from '../controllers/facilityController.js';

const router = Router();

// GET    /api/facilities          (optional ?type=ranger_station&status=open&hasWorkstation=true)
// GET    /api/facilities/:id
// POST   /api/facilities
// PUT    /api/facilities/:id
// DELETE /api/facilities/:id
router.get('/', getFacilities);
router.get('/:id', getFacility);
router.post('/', createFacility);
router.put('/:id', updateFacility);
router.delete('/:id', deleteFacility);

export default router;