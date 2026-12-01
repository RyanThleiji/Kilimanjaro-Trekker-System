import User, { STAFF_ROLES } from '../models/User.js';
import { COOKIE_NAME, parseCookies, verifySessionToken } from '../services/session.js';

// Runs on every /api request. Reads the login cookie and sets req.user (or null for a visitor).
// The user is looked up each time, so turning off an account or changing a role takes effect at once.
export async function loadUser(req, res, next) {
  req.user = null;
  const token = parseCookies(req.headers.cookie)[COOKIE_NAME];
  const session = token ? verifySessionToken(token) : null;
  if (session) {
    try {
      const user = await User.findById(session.sub).select('-passwordHash');
      if (user && user.isActive !== false) req.user = user;
    } catch {
      req.user = null; // for example an id that is not valid; treat as logged out
    }
  }
  next();
}

export function requireAuth(req, res, next) {
  if (!req.user) return res.status(401).json({ message: 'Please log in to do this.' });
  next();
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return res.status(401).json({ message: 'Please log in to do this.' });
    if (!roles.includes(req.user.role)) {
      return res.status(403).json({ message: 'You do not have permission to do this.' });
    }
    next();
  };
}

export const requireStaff = requireRole(...STAFF_ROLES);
export const requireAdmin = requireRole('admin');

// Requirement: rangers, park staff and guide leads can read, write and delete; everyone else is read-only.
// Mounted once in server.js on /api, so every add, edit or delete needs a staff login, including
// routes that are added later. Reading (GET) stays open to visitors, and /auth/* handles its own rules.
const READ_ONLY_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
export function protectWrites(req, res, next) {
  if (READ_ONLY_METHODS.has(req.method) || req.path.startsWith('/auth/')) return next();
  return requireStaff(req, res, next);
}
