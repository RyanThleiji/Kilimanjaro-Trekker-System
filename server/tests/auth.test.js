import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import User from '../models/User.js';
import { login, logout, me, register } from '../controllers/authController.js';
import { loadUser, protectWrites, requireAdmin, requireStaff } from '../middleware/auth.js';
import { hashPassword } from '../services/password.js';
import { createLimiter } from '../services/rateLimit.js';
import { createSessionToken, verifySessionToken } from '../services/session.js';

afterEach(() => mock.restoreAll());

function fakeRes() {
  return {
    statusCode: 200, headers: {}, body: undefined,
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
    setHeader(name, value) { this.headers[name] = value; },
  };
}
let ipCounter = 0;
const nextIp = () => `10.0.0.${++ipCounter}`; // each test gets its own address, so the rate limiter never interferes
const good = { name: 'Amina Mushi', username: 'Amina.M', email: 'Amina@Example.com', password: 'a-good-password' };

test('register creates a read-only account, hashes the password, logs in, and never returns the hash', async () => {
  let created;
  mock.method(User, 'findOne', async () => null);
  mock.method(User, 'create', async data => { created = data; return { _id: 'u1', ...data }; });
  const res = fakeRes();
  await register({ ip: nextIp(), body: { ...good, role: 'admin', isActive: false } }, res);

  assert.equal(res.statusCode, 201);
  assert.deepEqual(res.body, { user: { id: 'u1', username: 'amina.m', name: 'Amina Mushi', email: 'amina@example.com', role: 'public' } });
  assert.equal(created.role, 'public'); // a role in the request body is ignored
  assert.notEqual(created.passwordHash, good.password);
  assert.match(created.passwordHash, /^scrypt\$/);
  assert.ok(!('password' in created));
  assert.ok(!JSON.stringify(res.body).includes('passwordHash'));
  assert.match(res.headers['Set-Cookie'], /^kts_session=.+; HttpOnly; SameSite=Lax/);
  const token = res.headers['Set-Cookie'].split(';')[0].split('=')[1];
  assert.equal(verifySessionToken(token).sub, 'u1');
});

test('register rejects bad input with a clear message and saves nothing', async () => {
  const create = mock.method(User, 'create', async () => ({}));
  mock.method(User, 'findOne', async () => null);
  const cases = [
    [{ ...good, name: '  ' }, /Name is required/],
    [{ ...good, username: 'ab' }, /Username must be/],
    [{ ...good, username: 'has space' }, /Username must be/],
    [{ ...good, email: 'not-an-email' }, /valid email/],
    [{ ...good, password: 'short' }, /at least 8/],
    [{ ...good, password: undefined }, /required/],
    [{ ...good, username: { $ne: '' } }, /Username must be/],
    [undefined, /Name is required/],
  ];
  for (const [body, message] of cases) {
    const res = fakeRes();
    await register({ ip: nextIp(), body }, res);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
    assert.match(res.body.message, message);
  }
  assert.equal(create.mock.callCount(), 0);
});

test('register returns 409 for a taken username or email, including a simultaneous sign-up', async () => {
  mock.method(User, 'findOne', async () => ({ _id: 'x' }));
  let res = fakeRes();
  await register({ ip: nextIp(), body: good }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(res.body.message, 'That username or email is already registered.');

  mock.method(User, 'findOne', async () => null);
  mock.method(User, 'create', async () => { throw Object.assign(new Error('E11000 duplicate key'), { code: 11000 }); });
  res = fakeRes();
  await register({ ip: nextIp(), body: good }, res);
  assert.equal(res.statusCode, 409);
});

test('register is limited to 20 sign-ups per hour from one address', async () => {
  mock.method(User, 'findOne', async () => ({ _id: 'x' }));
  const ip = nextIp();
  for (let i = 0; i < 20; i += 1) await register({ ip, body: good }, fakeRes());
  const res = fakeRes();
  await register({ ip, body: good }, res);
  assert.equal(res.statusCode, 429);
});

async function storedUser(extra = {}) {
  return { _id: 'u7', username: 'ranger1', name: 'Rita Ranger', email: 'rita@example.com', role: 'ranger', isActive: true, passwordHash: await hashPassword('right-password'), ...extra };
}

test('login works with a username or an email and returns the user without the hash', async () => {
  const user = await storedUser();
  const queries = [];
  mock.method(User, 'findOne', async query => { queries.push(query); return user; });
  const update = mock.method(User, 'updateOne', async () => ({}));

  let res = fakeRes();
  await login({ ip: nextIp(), body: { identifier: ' Ranger1 ', password: 'right-password' } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body, { user: { id: 'u7', username: 'ranger1', name: 'Rita Ranger', email: 'rita@example.com', role: 'ranger', isActive: true } });
  assert.match(res.headers['Set-Cookie'], /^kts_session=/);

  res = fakeRes();
  await login({ ip: nextIp(), body: { identifier: 'Rita@Example.com', password: 'right-password' } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(queries, [{ username: 'ranger1' }, { email: 'rita@example.com' }]);
  assert.equal(update.mock.callCount(), 2);
});

test('a wrong password, an unknown account and a turned-off account all get the same 401', async () => {
  const messages = [];
  for (const found of [await storedUser(), null, await storedUser({ isActive: false })]) {
    mock.method(User, 'findOne', async () => found);
    const res = fakeRes();
    await login({ ip: nextIp(), body: { identifier: 'ranger1', password: found?.isActive === false ? 'right-password' : 'wrong-password' } }, res);
    assert.equal(res.statusCode, 401);
    assert.equal(res.headers['Set-Cookie'], undefined);
    messages.push(res.body.message);
    mock.restoreAll();
  }
  assert.equal(new Set(messages).size, 1);
  assert.equal(messages[0], 'Incorrect username/email or password.');
});

test('login rejects missing, oversized and non-text input before touching the database', async () => {
  const find = mock.method(User, 'findOne', async () => null);
  for (const body of [{}, { identifier: '', password: 'x' }, { identifier: 'a' }, { identifier: 'a', password: '' },
    { identifier: { $ne: '' }, password: { $ne: '' } }, { identifier: 'a', password: 'x'.repeat(129) }, undefined]) {
    const res = fakeRes();
    await login({ ip: nextIp(), body }, res);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
  }
  assert.equal(find.mock.callCount(), 0);
});

test('8 wrong passwords lock that username from that address, but not other addresses', async () => {
  mock.method(User, 'findOne', async () => null);
  mock.method(User, 'updateOne', async () => ({}));
  const ip = nextIp();
  for (let i = 0; i < 8; i += 1) {
    const res = fakeRes();
    await login({ ip, body: { identifier: 'victim', password: 'guess-guess' } }, res);
    assert.equal(res.statusCode, 401);
  }
  const blocked = fakeRes();
  await login({ ip, body: { identifier: 'victim', password: 'guess-guess' } }, blocked);
  assert.equal(blocked.statusCode, 429);

  const other = fakeRes();
  await login({ ip: nextIp(), body: { identifier: 'victim', password: 'guess-guess' } }, other);
  assert.equal(other.statusCode, 401);
});

test('a correct login clears earlier failures', async () => {
  const user = await storedUser();
  mock.method(User, 'findOne', async () => user);
  mock.method(User, 'updateOne', async () => ({}));
  const ip = nextIp();
  for (let i = 0; i < 7; i += 1) await login({ ip, body: { identifier: 'ranger1', password: 'nope-nope' } }, fakeRes());
  const ok = fakeRes();
  await login({ ip, body: { identifier: 'ranger1', password: 'right-password' } }, ok);
  assert.equal(ok.statusCode, 200);
  for (let i = 0; i < 7; i += 1) await login({ ip, body: { identifier: 'ranger1', password: 'nope-nope' } }, fakeRes());
  const res = fakeRes();
  await login({ ip, body: { identifier: 'ranger1', password: 'nope-nope' } }, res);
  assert.equal(res.statusCode, 401); // would be 429 if the earlier 7 failures had still counted
});

test('the limiter forgets failures after its window', () => {
  let now = 0;
  const limiter = createLimiter({ max: 2, windowMs: 1000, now: () => now });
  limiter.fail('k'); limiter.fail('k');
  assert.equal(limiter.isBlocked('k'), true);
  now = 1000;
  assert.equal(limiter.isBlocked('k'), false);
});

test('logout clears the cookie, and me reports who is logged in', () => {
  const res = fakeRes();
  logout({}, res);
  assert.match(res.headers['Set-Cookie'], /^kts_session=; .*Max-Age=0/);

  const visitor = fakeRes();
  me({ user: null }, visitor);
  assert.deepEqual(visitor.body, { user: null });

  const member = fakeRes();
  me({ user: { _id: 'u7', username: 'ranger1', name: 'Rita', email: 'r@x.com', role: 'ranger', passwordHash: 'secret' } }, member);
  assert.equal(member.body.user.role, 'ranger');
  assert.ok(!JSON.stringify(member.body).includes('secret'));
});

// ---- middleware ----
const cookieFor = id => `kts_session=${createSessionToken(id)}`;
const runLoadUser = async headers => {
  const req = { headers };
  let called = false;
  await loadUser(req, {}, () => { called = true; });
  assert.ok(called);
  return req.user;
};
const selectable = value => ({ select: async () => value });

test('loadUser sets req.user from a valid cookie and leaves visitors as null', async () => {
  const find = mock.method(User, 'findById', () => selectable({ _id: 'u7', role: 'ranger', isActive: true }));
  assert.equal((await runLoadUser({ cookie: cookieFor('u7') })).role, 'ranger');
  assert.equal(find.mock.calls[0].arguments[0], 'u7');
  assert.equal(await runLoadUser({}), null);
  assert.equal(await runLoadUser({ cookie: 'kts_session=forged.token' }), null);
  assert.equal(await runLoadUser({ cookie: `kts_session=${createSessionToken('u7', { now: 0 })}` }), null); // long expired
  assert.equal(find.mock.callCount(), 1);
});

test('loadUser treats a deleted, turned-off or unreadable account as logged out', async () => {
  mock.method(User, 'findById', () => selectable(null));
  assert.equal(await runLoadUser({ cookie: cookieFor('gone') }), null);
  mock.method(User, 'findById', () => selectable({ _id: 'u8', role: 'ranger', isActive: false }));
  assert.equal(await runLoadUser({ cookie: cookieFor('u8') }), null);
  mock.method(User, 'findById', () => { throw new Error('Cast to ObjectId failed'); });
  assert.equal(await runLoadUser({ cookie: cookieFor('bad') }), null);
});

function check(middleware, req) {
  const res = fakeRes();
  let allowed = false;
  middleware(req, res, () => { allowed = true; });
  return { allowed, status: res.statusCode, message: res.body?.message };
}

test('only ranger, staff, guide and admin accounts can write; visitors and public accounts cannot', () => {
  const post = user => ({ method: 'POST', path: '/trails', user });
  assert.deepEqual(check(protectWrites, post(null)), { allowed: false, status: 401, message: 'Please log in to do this.' });
  assert.deepEqual(check(protectWrites, post({ role: 'public' })), { allowed: false, status: 403, message: 'You do not have permission to do this.' });
  for (const role of ['ranger', 'staff', 'guide', 'admin']) assert.equal(check(protectWrites, post({ role })).allowed, true, role);
  for (const method of ['PUT', 'DELETE', 'PATCH']) assert.equal(check(protectWrites, { method, path: '/events/1', user: null }).status, 401, method);
});

test('everyone can read, and the /auth routes handle their own rules', () => {
  for (const method of ['GET', 'HEAD', 'OPTIONS']) assert.equal(check(protectWrites, { method, path: '/trails', user: null }).allowed, true);
  for (const path of ['/auth/login', '/auth/register', '/auth/logout']) {
    assert.equal(check(protectWrites, { method: 'POST', path, user: null }).allowed, true, path);
  }
  assert.equal(check(protectWrites, { method: 'POST', path: '/authors', user: null }).status, 401); // only /auth/ is exempt
});

test('any logged-in account can register for hikes, but visitors cannot, and nothing else opens up', () => {
  for (const method of ['POST', 'DELETE']) {
    for (const path of ['/hike-registrations', '/hike-registrations/abc123']) {
      assert.equal(check(protectWrites, { method, path, user: { role: 'public' } }).allowed, true, `${method} ${path}`);
      assert.equal(check(protectWrites, { method, path, user: null }).status, 401, `${method} ${path} visitor`);
    }
  }
  // look-alike paths are still staff-only
  assert.equal(check(protectWrites, { method: 'POST', path: '/hike-registrations-admin', user: { role: 'public' } }).status, 403);
  assert.equal(check(protectWrites, { method: 'POST', path: '/trails', user: { role: 'public' } }).status, 403);
});

test('requireAdmin lets only admins through', () => {
  assert.equal(check(requireAdmin, { user: { role: 'admin' } }).allowed, true);
  assert.equal(check(requireAdmin, { user: { role: 'ranger' } }).status, 403);
  assert.equal(check(requireAdmin, { user: null }).status, 401);
  assert.equal(check(requireStaff, { user: { role: 'guide' } }).allowed, true);
});
