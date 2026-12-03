import User from '../models/User.js';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from '../services/password.js';
import { activeUserIds, COOKIE_NAME, clearedSessionCookie, createSessionToken, endSession, parseCookies, sessionCookie, trackSession, verifySessionToken } from '../services/session.js';
import { loginLimiter, registerLimiter } from '../services/rateLimit.js';

const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// The only user fields the website ever receives. Never includes passwordHash.
export function publicUser(user) {
  return {
    id: String(user._id),
    username: user.username,
    name: user.name,
    email: user.email,
    role: user.role,
    ...(user.isActive === undefined ? {} : { isActive: user.isActive }),
  };
}

const text = value => (typeof value === 'string' ? value.trim() : '');

// Checks the fields for a new account. Returns { error } or { values }.
export function checkNewAccount(body = {}) {
  const username = text(body.username).toLowerCase();
  const email = text(body.email).toLowerCase();
  const name = text(body.name);
  if (!name) return { error: 'Name is required.' };
  if (name.length > 100) return { error: 'Name must be at most 100 characters.' };
  if (!USERNAME_PATTERN.test(username)) {
    return { error: 'Username must be 3-30 characters: letters, numbers, dots, dashes or underscores.' };
  }
  if (!EMAIL_PATTERN.test(email) || email.length > 254) return { error: 'Enter a valid email address.' };
  const problem = passwordProblem(body.password);
  if (problem) return { error: problem };
  return { values: { username, email, name, password: body.password } };
}

export async function createAccount({ username, email, name, password }, role = 'public') {
  const taken = await User.findOne({ $or: [{ username }, { email }] });
  if (taken) return { conflict: true };
  try {
    const user = await User.create({ username, email, name, role, passwordHash: await hashPassword(password) });
    return { user };
  } catch (error) {
    if (error.code === 11000) return { conflict: true }; // someone else registered the same name at the same moment
    throw error;
  }
}

function startSession(res, user) {
  const token = createSessionToken(user._id);
  trackSession(token, verifySessionToken(token));
  res.setHeader('Set-Cookie', sessionCookie(token));
}

export const NAME_TAKEN = 'That username or email is already registered.';

// POST /api/auth/register
// Always creates a read-only "public" account. Roles are only ever given by an admin.
export const register = async (req, res) => {
  try {
    if (registerLimiter.isBlocked(req.ip)) {
      return res.status(429).json({ message: 'Too many sign-ups from this address. Please try again later.' });
    }
    registerLimiter.fail(req.ip);
    const { error, values } = checkNewAccount(req.body);
    if (error) return res.status(400).json({ message: error });
    const { user, conflict } = await createAccount(values, 'public');
    if (conflict) return res.status(409).json({ message: NAME_TAKEN });
    startSession(res, user);
    res.status(201).json({ user: publicUser(user) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/auth/login   body: { identifier: username or email, password }
export const login = async (req, res) => {
  try {
    const identifier = text(req.body?.identifier).toLowerCase();
    const password = req.body?.password;
    if (!identifier || typeof password !== 'string' || !password || password.length > 128) {
      return res.status(400).json({ message: 'Enter your username (or email) and password.' });
    }
    const key = `${req.ip}|${identifier}`;
    if (loginLimiter.isBlocked(key)) {
      return res.status(429).json({ message: 'Too many failed attempts. Please wait 15 minutes and try again.' });
    }

    const user = await User.findOne(identifier.includes('@') ? { email: identifier } : { username: identifier });
    const valid = user && user.isActive !== false
      ? await verifyPassword(password, user.passwordHash)
      : (await burnPasswordCheck(password), false);
    if (!valid) {
      loginLimiter.fail(key);
      return res.status(401).json({ message: 'Incorrect username/email or password.' });
    }

    loginLimiter.reset(key);
    await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
    startSession(res, user);
    res.json({ user: publicUser(user) });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
};

// POST /api/auth/logout
export const logout = (req, res) => {
  endSession(parseCookies(req.headers?.cookie)[COOKIE_NAME]);
  res.setHeader('Set-Cookie', clearedSessionCookie());
  res.json({ message: 'Logged out' });
};

// GET /api/auth/me  -> { user } for someone logged in, { user: null } for a visitor
export const me = (req, res) => {
  res.json({ user: req.user ? publicUser(req.user) : null });
};

export const getActiveUsers = async (req, res) => {
  try {
    const users = await User.find({ _id: { $in: activeUserIds() }, isActive: { $ne: false } })
      .select('name username role');
    res.json(users.map(user => ({ id: String(user._id), name: user.name, username: user.username, role: user.role })));
  } catch (error) {
    res.status(500).json({ message: 'Unable to load active users.' });
  }
};
