import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import User from '../models/User.js';
import { activeUserIds, createSessionToken, endSession, trackSession, verifySessionToken } from '../services/session.js';
import { getActiveUsers } from '../controllers/authController.js';

afterEach(() => mock.restoreAll());

test('active users are unique across sessions; logout and expiry remove only the affected session', () => {
  const first = createSessionToken('session-user');
  const second = createSessionToken('session-user');
  assert.notEqual(first, second);
  trackSession(first, verifySessionToken(first));
  trackSession(second, verifySessionToken(second));
  assert.equal(activeUserIds().filter(id => id === 'session-user').length, 1);
  endSession(first);
  assert.equal(verifySessionToken(first), null);
  assert.ok(activeUserIds().includes('session-user'));
  endSession(second);
  assert.ok(!activeUserIds().includes('session-user'));
  const expired = createSessionToken('expired-user', { now: 0 });
  trackSession(expired, { sub: 'expired-user', exp: 1000 });
  assert.ok(!activeUserIds().includes('expired-user'));
});

test('active user responses query signed-in enabled accounts and omit email, password and session data', async () => {
  mock.method(User, 'find', query => {
    assert.deepEqual(query.isActive, { $ne: false });
    return { select: async () => [{ _id: '1', name: 'Trekker', username: 'trekker', role: 'public', email: 'hidden@example.com', passwordHash: 'hidden' }] };
  });
  const response = { json(body) { this.body = body; } };
  await getActiveUsers({}, response);
  assert.deepEqual(response.body, [{ id: '1', name: 'Trekker', username: 'trekker', role: 'public' }]);
});
