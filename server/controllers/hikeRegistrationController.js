import HikeRegistration from '../models/HikeRegistration.js';
import Trail from '../models/Trail.js';
import { STAFF_ROLES } from '../models/User.js';
import { createLimiter } from '../services/rateLimit.js';

export const MAX_GROUP_SIZE = 20;
const MAX_DAYS_AHEAD = 730;
const DAY = 24 * 60 * 60 * 1000;
const OBJECT_ID = /^[0-9a-f]{24}$/i;

// 30 new registrations per hour per account, so one account cannot flood the list.
const createLimiter30 = createLimiter({ max: 30, windowMs: 60 * 60 * 1000 });

// "Today" in the park (East Africa Time, UTC+3), as YYYY-MM-DD.
export const todayInPark = (now = Date.now()) => new Date(now + 3 * 60 * 60 * 1000).toISOString().slice(0, 10);

// Turns "2026-12-24" into a Date at midnight UTC. Returns null for anything else,
// including days that do not exist such as 2026-02-31.
export function parseDay(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value ? null : date;
}

const isStaff = user => STAFF_ROLES.includes(user?.role);
const idOf = value => String(value?._id ?? value ?? '');

// The shape the website receives. Never includes anything but names, so no password data can leak.
function present(registration) {
  const trail = registration.trailId && typeof registration.trailId === 'object' && registration.trailId.name !== undefined
    ? { _id: idOf(registration.trailId), name: registration.trailId.name } : null;
  const trekker = registration.userId && typeof registration.userId === 'object' && registration.userId.username !== undefined
    ? {
      _id: idOf(registration.userId),
      name: registration.userId.name,
      username: registration.userId.username,
      email: registration.userId.email || '',
    } : null;
  return {
    _id: idOf(registration),
    hikeDate: registration.hikeDate,
    groupSize: registration.groupSize ?? 1,
    notes: registration.notes || '',
    status: registration.status,
    createdAt: registration.createdAt,
    trail,
    trekker,
  };
}

// Trekkers see their own hikes. Rangers, park staff and guide leads see everyone's,
// and can narrow the list to one day with ?date=YYYY-MM-DD.
export const getHikeRegistrations = async (req, res) => {
  try {
    const filter = isStaff(req.user) ? {} : { userId: req.user._id };
    if (req.query?.date !== undefined) {
      const day = parseDay(req.query.date);
      if (!day) return res.status(400).json({ message: 'Date must look like 2026-12-24.' });
      filter.hikeDate = day;
    }
    const items = await HikeRegistration.find(filter)
      .populate('userId', 'name username email')
      .populate('trailId', 'name')
      .sort({ hikeDate: 1, createdAt: 1 });
    res.json(items.map(present));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// Any logged-in account can register itself. The trekker is always the person logged in,
// whatever the request says.
export const createHikeRegistration = async (req, res) => {
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const userKey = idOf(req.user);
    if (createLimiter30.isBlocked(userKey)) {
      return res.status(429).json({ message: 'You have registered too many hikes. Please try again later.' });
    }

    const { trailId } = body;
    if (typeof trailId !== 'string' || !OBJECT_ID.test(trailId)) {
      return res.status(400).json({ message: 'Choose a trail to hike.' });
    }
    const day = parseDay(body.hikeDate);
    if (!day) return res.status(400).json({ message: 'Choose the day your hike starts.' });
    const today = parseDay(todayInPark());
    if (day < today) return res.status(400).json({ message: 'The hike date cannot be in the past.' });
    if (day - today > MAX_DAYS_AHEAD * DAY) {
      return res.status(400).json({ message: 'Hikes can be registered up to two years ahead.' });
    }

    const groupSize = body.groupSize === undefined ? 1 : body.groupSize;
    if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > MAX_GROUP_SIZE) {
      return res.status(400).json({ message: `Group size must be a whole number from 1 to ${MAX_GROUP_SIZE}.` });
    }
    const notes = body.notes === undefined || body.notes === null ? '' : body.notes;
    if (typeof notes !== 'string' || notes.trim().length > 500) {
      return res.status(400).json({ message: 'Notes must be text of 500 characters or fewer.' });
    }

    const trail = await Trail.findById(trailId);
    if (!trail) return res.status(404).json({ message: 'That trail was not found.' });
    if (trail.status === 'closed') {
      return res.status(400).json({ message: 'That trail is closed, so hikes cannot be registered for it.' });
    }

    const duplicate = await HikeRegistration.findOne({
      userId: req.user._id, trailId, hikeDate: day, status: { $ne: 'cancelled' },
    });
    if (duplicate) {
      return res.status(409).json({ message: 'You are already registered for this trail on that day.' });
    }

    const created = await HikeRegistration.create({
      userId: req.user._id, trailId, hikeDate: day, groupSize, notes: notes.trim(),
    });
    createLimiter30.fail(userKey);
    res.status(201).json(present({
      ...(created.toObject ? created.toObject() : created),
      _id: created._id,
      trailId: { _id: trail._id, name: trail.name },
      userId: { _id: req.user._id, name: req.user.name, username: req.user.username, email: req.user.email },
    }));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const getHikeRegistration = async (req, res) => {
  try {
    if (!OBJECT_ID.test(String(req.params.id))) return res.status(404).json({ message: 'Registration not found.' });
    const registration = await HikeRegistration.findById(req.params.id)
      .populate('userId', 'name username email').populate('trailId', 'name');
    if (!registration || (!isStaff(req.user) && idOf(registration.userId) !== idOf(req.user))) {
      return res.status(404).json({ message: 'Registration not found.' });
    }
    res.json(present(registration));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const updateHikeRegistration = async (req, res) => {
  try {
    if (!OBJECT_ID.test(String(req.params.id))) return res.status(404).json({ message: 'Registration not found.' });
    const registration = await HikeRegistration.findById(req.params.id);
    if (!registration || (!isStaff(req.user) && idOf(registration.userId) !== idOf(req.user))) {
      return res.status(404).json({ message: 'Registration not found.' });
    }
    if (registration.status !== 'planned') {
      return res.status(400).json({ message: 'Only planned hikes can be edited.' });
    }
    const body = req.body || {};
    const trailId = body.trailId ?? idOf(registration.trailId);
    const day = parseDay(body.hikeDate ?? new Date(registration.hikeDate).toISOString().slice(0, 10));
    const today = parseDay(todayInPark());
    const groupSize = body.groupSize ?? registration.groupSize;
    const notes = body.notes ?? registration.notes;
    if (typeof trailId !== 'string' || !OBJECT_ID.test(trailId)) return res.status(400).json({ message: 'Choose a trail to hike.' });
    if (!day || day < today || day - today > MAX_DAYS_AHEAD * DAY) {
      return res.status(400).json({ message: 'Choose a hike date from today through two years ahead.' });
    }
    if (!Number.isInteger(groupSize) || groupSize < 1 || groupSize > MAX_GROUP_SIZE) {
      return res.status(400).json({ message: `Group size must be a whole number from 1 to ${MAX_GROUP_SIZE}.` });
    }
    if (typeof notes !== 'string' || notes.trim().length > 500) return res.status(400).json({ message: 'Notes must be text of 500 characters or fewer.' });
    const trail = await Trail.findById(trailId);
    if (!trail) return res.status(404).json({ message: 'That trail was not found.' });
    if (trail.status === 'closed') return res.status(400).json({ message: 'That trail is closed, so hikes cannot be registered for it.' });
    const duplicate = await HikeRegistration.findOne({
      _id: { $ne: registration._id }, userId: registration.userId, trailId, hikeDate: day, status: { $ne: 'cancelled' },
    });
    if (duplicate) return res.status(409).json({ message: 'You are already registered for this trail on that day.' });
    Object.assign(registration, { trailId, hikeDate: day, groupSize, notes: notes.trim() });
    await registration.save();
    await registration.populate('userId', 'name username email');
    await registration.populate('trailId', 'name');
    res.json(present(registration));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// DELETE cancels the registration (the record is kept, marked "cancelled").
// A trekker can cancel their own; rangers, park staff and guide leads can cancel anyone's.
export const cancelHikeRegistration = async (req, res) => {
  try {
    if (!OBJECT_ID.test(String(req.params.id))) {
      return res.status(404).json({ message: 'Registration not found.' });
    }
    const registration = await HikeRegistration.findById(req.params.id);
    // Someone else's registration looks the same as one that does not exist.
    if (!registration || (!isStaff(req.user) && idOf(registration.userId) !== idOf(req.user))) {
      return res.status(404).json({ message: 'Registration not found.' });
    }
    if (registration.status === 'completed') {
      return res.status(400).json({ message: 'A completed hike cannot be cancelled.' });
    }
    if (registration.status !== 'cancelled') {
      registration.status = 'cancelled';
      await registration.save();
    }
    res.json({ _id: idOf(registration), status: 'cancelled', message: 'Registration cancelled' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};
