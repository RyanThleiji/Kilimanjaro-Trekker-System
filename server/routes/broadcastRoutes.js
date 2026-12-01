import { Router } from 'express';
import { requireAuth } from '../middleware/auth.js';
import { getBroadcasts, createBroadcast, receiveBroadcast } from '../controllers/broadcastController.js';
import { notImplemented } from '../controllers/placeholderController.js';

const router = Router();

// Collection GET/POST are implemented; individual read/update/delete remain scaffolded.
// CRUD reference for Broadcast:
// GET    /api/broadcasts
// GET    /api/broadcasts/:id
// POST   /api/broadcasts
// PUT    /api/broadcasts/:id
// DELETE /api/broadcasts/:id

router.use(requireAuth);
router.get('/', getBroadcasts);
router.post('/:id/received', receiveBroadcast);
router.get('/:id', notImplemented);
router.post('/', createBroadcast);
router.put('/:id', notImplemented);
router.delete('/:id', notImplemented);

export default router;
