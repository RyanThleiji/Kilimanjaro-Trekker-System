import Trail from '../models/Trail.js';

export const getTrails = async (req, res) => {
  try {
    const trails = await Trail.find();
    res.json(trails);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const createTrail = async (req, res) => {
  try {
    const data = { ...req.body };
    if (data.condition) data.conditionUpdatedAt = new Date();
    const trail = await Trail.create(data);
    res.status(201).json(trail);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
export const updateTrail = async (req, res) => {
  try {
    const {
      name, description, difficulty, distance, status, condition,
      duration, startPoint, infoUrl, imageUrl, imageCredit, conditionChanged,
    } = req.body;
    const fields = {
      name, description, difficulty, distance, status, condition,
      duration, startPoint, infoUrl, imageUrl, imageCredit,
    };
    // The page tells us when the condition text was actually edited,
    // so changing only the name does not refresh the "condition updated" time.
    if (conditionChanged === true) fields.conditionUpdatedAt = new Date();
    const trail = await Trail.findByIdAndUpdate(req.params.id, fields, {
      new: true,
      runValidators: true,
    });
    if (!trail) return res.status(404).json({ message: 'Trail not found' });
    res.json(trail);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteTrail = async (req, res) => {
  try {
    const trail = await Trail.findByIdAndDelete(req.params.id);
    if (!trail) return res.status(404).json({ message: 'Trail not found' });
    res.json({ message: 'Trail deleted' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

// PUT /api/trails/reorder   body: { ids: ['<trail id>', ...] }
// Saves the position of every trail in the list. TODO: admin only once accounts exist.
export const reorderTrails = async (req, res) => {
  try {
    const { ids } = req.body;
    if (
      !Array.isArray(ids) || ids.length === 0 || ids.length > 500
      || ids.some(id => typeof id !== 'string')
      || new Set(ids).size !== ids.length
    ) {
      return res.status(400).json({ message: 'ids must be a list of unique trail ids.' });
    }
    await Trail.bulkWrite(ids.map((id, index) => ({
      updateOne: { filter: { _id: id }, update: { $set: { order: index } } },
    })));
    res.json({ message: 'Trail order saved' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};