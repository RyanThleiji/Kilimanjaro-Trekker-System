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
    const trail = await Trail.create(req.body);
    res.status(201).json(trail);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
export const updateTrail = async (req, res) => {
  try {
    const { name, description, difficulty, distance, status, condition } = req.body;
    const trail = await Trail.findByIdAndUpdate(
      req.params.id,
      { name, description, difficulty, distance, status, condition },
      { new: true, runValidators: true }
    );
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
