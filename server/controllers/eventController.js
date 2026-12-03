import Event from '../models/Event.js';
import { sendWarningBroadcast } from '../services/broadcastService.js';

// The fields a ranger can change when editing an event.
const EDITABLE_FIELDS = ['title', 'description', 'type', 'category', 'location', 'startDate', 'endDate', 'allDay'];

function pickEditable(body) {
  const fields = {};
  for (const key of EDITABLE_FIELDS) {
    if (body[key] !== undefined) fields[key] = body[key];
  }
  return fields;
}

function dateProblem({ startDate, endDate }) {
  if (startDate && endDate && new Date(endDate) < new Date(startDate)) {
    return 'The end date cannot be before the start date.';
  }
  return null;
}

// GET /api/events                      all events
// GET /api/events?type=warning         only warnings
// GET /api/events?category=weather     only one category (can be combined with type)
export const getEvents = async (req, res) => {
  try {
    const filter = {};
    // Only plain strings are accepted, so a request cannot sneak in database operators.
    for (const key of ['type', 'category']) {
      if (typeof req.query[key] === 'string' && req.query[key]) filter[key] = req.query[key];
    }
    const items = await Event.find(filter);
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getEvent = async (req, res) => {
  try {
    const event = await Event.findById(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });
    res.json(event);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const createEvent = async (req, res) => {
  try {
    const problem = dateProblem(req.body);
    if (problem) return res.status(400).json({ message: problem });

    const event = await Event.create(req.body);

    // Requirement: every warning event is broadcast to everyone logged in.
    // For now this saves a queued Broadcast record; delivering it to screens comes later.
    if (event.type === 'warning') {
      try {
        await sendWarningBroadcast(event);
      } catch (broadcastError) {
        // The event is already saved, so do not fail the whole request.
        console.error('Could not create the warning broadcast:', broadcastError.message);
      }
    }

    res.status(201).json(event);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const updateEvent = async (req, res) => {
  try {
    const fields = pickEditable(req.body);
    const existing = await Event.findById(req.params.id);
    if (!existing) return res.status(404).json({ message: 'Event not found' });
    const problem = dateProblem({
      startDate: existing.startDate, endDate: existing.endDate, ...fields,
    });
    if (problem) return res.status(400).json({ message: problem });

    const event = await Event.findByIdAndUpdate(req.params.id, fields, {
      new: true,
      runValidators: true,
    });
    if (!event) return res.status(404).json({ message: 'Event not found' });
    if (existing.type !== 'warning' && event.type === 'warning') {
      try {
        await sendWarningBroadcast(event);
      } catch {
        console.error('Could not queue the warning broadcast.');
      }
    }
    res.json(event);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteEvent = async (req, res) => {
  try {
    const event = await Event.findByIdAndDelete(req.params.id);
    if (!event) return res.status(404).json({ message: 'Event not found' });
    res.json({ message: 'Event deleted' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
