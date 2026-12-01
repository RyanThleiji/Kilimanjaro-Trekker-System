import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import User from '../models/User.js';
import { createUser, deleteUser, getUsers, updateUser } from '../controllers/userController.js';

afterEach(() => mock.restoreAll());

function fakeRes() {
  return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
const admin = { _id: 'admin1', role: 'admin' };
const row = (id, extra = {}) => ({ _id: id, username: `user${id}`, name: `User ${id}`, email: `${id}@x.com`, role: 'public', isActive: true, passwordHash: 'SECRET-HASH', ...extra });

test('getUsers lists accounts without password hashes', async () => {
  mock.method(User, 'find', () => ({ select: () => ({ sort: async () => [row('1'), row('2', { role: 'ranger' })] }) }));
  const res = fakeRes();
  await getUsers({ user: admin }, res);
  assert.equal(res.body.length, 2);
  assert.equal(res.body[1].role, 'ranger');
  assert.ok(!JSON.stringify(res.body).includes('SECRET-HASH'));
});

test('an admin can create an account with a chosen role; the password is hashed', async () => {
  let saved;
  mock.method(User, 'findOne', async () => null);
  mock.method(User, 'create', async data => { saved = data; return { _id: 'n1', ...data }; });
  const res = fakeRes();
  await createUser({ user: admin, body: { name: 'Gus Guide', username: 'gus', email: 'gus@x.com', password: 'guide-password', role: 'guide' } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(res.body.role, 'guide');
  assert.match(saved.passwordHash, /^scrypt\$/);
  assert.ok(!JSON.stringify(res.body).includes('passwordHash'));
});

test('createUser rejects an unknown role, weak password and duplicates', async () => {
  const create = mock.method(User, 'create', async () => ({}));
  mock.method(User, 'findOne', async () => null);
  const base = { name: 'A B', username: 'abc', email: 'a@b.co', password: 'long-enough-pw' };
  let res = fakeRes();
  await createUser({ user: admin, body: { ...base, role: 'superuser' } }, res);
  assert.equal(res.statusCode, 400);
  res = fakeRes();
  await createUser({ user: admin, body: { ...base, password: 'short' } }, res);
  assert.equal(res.statusCode, 400);
  mock.method(User, 'findOne', async () => ({ _id: 'x' }));
  res = fakeRes();
  await createUser({ user: admin, body: base }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(create.mock.callCount(), 0);
});

test('an admin can change another account\'s role or turn it off', async () => {
  let seen;
  mock.method(User, 'findByIdAndUpdate', (id, fields, options) => {
    seen = { id, fields, options };
    return { select: async () => row(id, fields) };
  });
  let res = fakeRes();
  await updateUser({ user: admin, params: { id: 'u2' }, body: { role: 'ranger', isActive: true, passwordHash: 'x', username: 'hacked' } }, res);
  assert.equal(res.statusCode, 200);
  assert.deepEqual(seen.fields, { role: 'ranger', isActive: true }); // nothing else can be changed
  assert.equal(seen.options.runValidators, true);
  assert.equal(res.body.role, 'ranger');
  assert.ok(!JSON.stringify(res.body).includes('SECRET-HASH'));
});

test('updateUser validates input and protects the acting admin', async () => {
  const update = mock.method(User, 'findByIdAndUpdate', () => ({ select: async () => null }));
  for (const [id, body, status] of [
    ['u2', { role: 'superuser' }, 400], ['u2', { isActive: 'no' }, 400], ['u2', {}, 400], ['u2', undefined, 400],
    ['admin1', { role: 'public' }, 400], ['admin1', { isActive: false }, 400],
    ['missing', { role: 'staff' }, 404],
  ]) {
    const res = fakeRes();
    await updateUser({ user: admin, params: { id }, body }, res);
    assert.equal(res.statusCode, status, `${id} ${JSON.stringify(body)}`);
  }
  assert.equal(update.mock.callCount(), 1); // only the 404 case reached the database
});

test('an admin can delete another account but not their own', async () => {
  mock.method(User, 'findByIdAndDelete', async id => (id === 'gone' ? null : row(id)));
  let res = fakeRes();
  await deleteUser({ user: admin, params: { id: 'u2' } }, res);
  assert.deepEqual(res, { ...res, statusCode: 200, body: { message: 'User deleted' } });
  res = fakeRes();
  await deleteUser({ user: admin, params: { id: 'admin1' } }, res);
  assert.equal(res.statusCode, 400);
  res = fakeRes();
  await deleteUser({ user: admin, params: { id: 'gone' } }, res);
  assert.equal(res.statusCode, 404);
});
