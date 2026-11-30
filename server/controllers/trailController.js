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
      duration, startPoint, infoUrl, conditionChanged,
    } = req.body;
    const fields = {
      name, description, difficulty, distance, status, condition,
      duration, startPoint, infoUrl,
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