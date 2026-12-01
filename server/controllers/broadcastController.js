import Broadcast from '../models/Broadcast.js';

export const getBroadcasts = async (req, res) => {
  try {
    const items = await Broadcast.find().populate('eventId').sort({ createdAt: -1 });
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createBroadcast = async (req, res) => {
  try {
    const broadcast = await Broadcast.create(req.body);
    res.status(201).json(broadcast);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const receiveBroadcast = async (req, res) => {
  try {
    const broadcast = await Broadcast.findByIdAndUpdate(req.params.id, [
      { $set: { status: 'sent', sentAt: { $ifNull: ['$sentAt', '$$NOW'] } } },
    ], { new: true });
    if (!broadcast) return res.status(404).json({ message: 'Broadcast not found' });
    res.json(broadcast);
  } catch {
    res.status(400).json({ message: 'Unable to confirm broadcast delivery' });
  }
};
