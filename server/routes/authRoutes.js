import { Router } from 'express';
import { getActiveUsers, login, logout, me, register } from '../controllers/authController.js';
import { requireStaff } from '../middleware/auth.js';

const router = Router();

// POST /api/auth/register   create a read-only account and log in
// POST /api/auth/login      log in with username or email
// POST /api/auth/logout     log out
// GET  /api/auth/me         who is logged in (or { user: null })
router.post('/register', register);
router.post('/login', login);
router.post('/logout', logout);
router.get('/me', me);
router.get('/active-users', requireStaff, getActiveUsers);

export default router;
