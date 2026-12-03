import { Router } from 'express';
import {
  cancelHikeRegistration, createHikeRegistration, getHikeRegistrations, getHikeRegistration, updateHikeRegistration,
} from '../controllers/hikeRegistrationController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// Everything here needs a login (any account, including new read-only ones).
// GET    /api/hike-registrations          your hikes (rangers, staff and guides see everyone's; ?date=YYYY-MM-DD)
// POST   /api/hike-registrations          { trailId, hikeDate, groupSize?, notes? } register yourself
// DELETE /api/hike-registrations/:id      cancel (your own, or anyone's for rangers, staff and guides)

router.get('/', requireAuth, getHikeRegistrations);
router.get('/:id', requireAuth, getHikeRegistration);
router.post('/', requireAuth, createHikeRegistration);
router.put('/:id', requireAuth, updateHikeRegistration);
router.delete('/:id', requireAuth, cancelHikeRegistration);

export default router;
