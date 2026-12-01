import { Router } from 'express';
import {
  getEvents,
  getEvent,
  createEvent,
  updateEvent,
  deleteEvent,
} from '../controllers/eventController.js';

const router = Router();

// GET    /api/events          (optional ?type=warning&category=weather)
// GET    /api/events/:id
// POST   /api/events
// PUT    /api/events/:id
// DELETE /api/events/:id
router.get('/', getEvents);
router.get('/:id', getEvent);
router.post('/', createEvent);
router.put('/:id', updateEvent);
router.delete('/:id', deleteEvent);

export default router;