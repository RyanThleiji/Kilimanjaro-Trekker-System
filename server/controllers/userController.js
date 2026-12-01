import User, { ROLES } from '../models/User.js';
import { checkNewAccount, createAccount, NAME_TAKEN, publicUser } from './authController.js';

// Everything here is admin-only (server.js applies requireAdmin to /api/users).

export const getUsers = async (req, res) => {
  try {
    const users = await User.find().select('-passwordHash').sort({ createdAt: 1 });
    res.json(users.map(publicUser));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/users   body: { name, username, email, password, role }
export const createUser = async (req, res) => {
  try {
    const role = req.body?.role ?? 'public';
    if (!ROLES.includes(role)) return res.status(400).json({ message: `Role must be one of: ${ROLES.join(', ')}.` });
    const { error, values } = checkNewAccount(req.body);
    if (error) return res.status(400).json({ message: error });
    const { user, conflict } = await createAccount(values, role);
    if (conflict) return res.status(409).json({ message: NAME_TAKEN });
    res.status(201).json(publicUser(user));
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// PUT /api/users/:id   body: { role?, isActive? }
export const updateUser = async (req, res) => {
  try {
    const { role, isActive } = req.body ?? {};
    const fields = {};
    if (role !== undefined) {
      if (!ROLES.includes(role)) return res.status(400).json({ message: `Role must be one of: ${ROLES.join(', ')}.` });
      fields.role = role;
    }
    if (isActive !== undefined) {
      if (typeof isActive !== 'boolean') return res.status(400).json({ message: 'isActive must be true or false.' });
      fields.isActive = isActive;
    }
    if (Object.keys(fields).length === 0) return res.status(400).json({ message: 'Nothing to change.' });
    // An admin cannot demote or turn off their own account, so there is always at least one admin.
    if (String(req.user._id) === req.params.id) {
      return res.status(400).json({ message: 'You cannot change your own role or turn off your own account.' });
    }
    const user = await User.findByIdAndUpdate(req.params.id, fields, { new: true, runValidators: true }).select('-passwordHash');
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json(publicUser(user));
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};

export const deleteUser = async (req, res) => {
  try {
    if (String(req.user._id) === req.params.id) {
      return res.status(400).json({ message: 'You cannot delete your own account.' });
    }
    const user = await User.findByIdAndDelete(req.params.id);
    if (!user) return res.status(404).json({ message: 'User not found' });
    res.json({ message: 'User deleted' });
  } catch (error) {
    res.status(400).json({ message: error.message });
  }
};
