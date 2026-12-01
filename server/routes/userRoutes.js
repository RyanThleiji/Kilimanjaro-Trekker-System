import { Router } from 'express';
import { getUsers, createUser, updateUser, deleteUser } from '../controllers/userController.js';
import { notImplemented } from '../controllers/placeholderController.js';

const router = Router();

// Admin-only: server.js puts requireAdmin in front of this whole router.
// GET    /api/users
// POST   /api/users          (admin creates an account with a password and a role)
// PUT    /api/users/:id      ({ role, isActive })
// DELETE /api/users/:id
router.get('/', getUsers);
router.get('/:id', notImplemented);
router.post('/', createUser);
router.put('/:id', updateUser);
router.delete('/:id', deleteUser);

export default router;
