import { Router } from 'express';
import {
  cancelHikeRegistration, createHikeRegistration, getHikeRegistrations,
} from '../controllers/hikeRegistrationController.js';
import { notImplemented } from '../controllers/placeholderController.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

// Everything here needs a login (any account, including new read-only ones).
// GET    /api/hike-registrations          your hikes (rangers, staff and guides see everyone's; ?date=YYYY-MM-DD)
// POST   /api/hike-registrations          { trailId, hikeDate, groupSize?, notes? } register yourself
// DELETE /api/hike-registrations/:id      cancel (your own, or anyone's for rangers, staff and guides)
// GET and PUT /:id are not built yet.

router.get('/', requireAuth, getHikeRegistrations);
router.get('/:id', notImplemented);
router.post('/', requireAuth, createHikeRegistration);
router.put('/:id', notImplemented);
router.delete('/:id', requireAuth, cancelHikeRegistration);

export default router;
