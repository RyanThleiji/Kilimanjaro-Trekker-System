import Facility from '../models/Facility.js';

// The fields a ranger can change when editing a facility.
const EDITABLE_FIELDS = ['name', 'type', 'location', 'status', 'description', 'hasWorkstation', 'contactInfo'];

function pickEditable(body) {
  const fields = {};
  for (const key of EDITABLE_FIELDS) {
    if (body[key] !== undefined) fields[key] = body[key];
  }
  return fields;
}

// GET /api/facilities                         all facilities
// GET /api/facilities?type=ranger_station     one type
// GET /api/facilities?status=open             one status
// GET /api/facilities?hasWorkstation=true     only facilities with a ranger workstation
export const getFacilities = async (req, res) => {
  try {
    const filter = {};
    // Only plain strings are accepted, so a request cannot sneak in database operators.
    for (const key of ['type', 'status']) {
      if (typeof req.query[key] === 'string' && req.query[key]) filter[key] = req.query[key];
    }
    if (req.query.hasWorkstation === 'true' || req.query.hasWorkstation === 'false') {
      filter.hasWorkstation = req.query.hasWorkstation === 'true';
    }
    const items = await Facility.find(filter);
    res.json(items);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

export const getFacility = async (req, res) => {
  try {
    const facility = await Facility.findById(req.params.id);
    if (!facility) return res.status(404).json({ message: 'Facility not found' });
    res.json(facility);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const createFacility = async (req, res) => {
  try {
    const facility = await Facility.create(req.body);
    res.status(201).json(facility);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const updateFacility = async (req, res) => {
  try {
    const facility = await Facility.findByIdAndUpdate(req.params.id, pickEditable(req.body), {
      new: true,
      runValidators: true,
    });
    if (!facility) return res.status(404).json({ message: 'Facility not found' });
    res.json(facility);
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteFacility = async (req, res) => {
  try {
    const facility = await Facility.findByIdAndDelete(req.params.id);
    if (!facility) return res.status(404).json({ message: 'Facility not found' });
    res.json({ message: 'Facility deleted' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};