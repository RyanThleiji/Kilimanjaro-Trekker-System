import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import HikeRegistration from '../models/HikeRegistration.js';
import Trail from '../models/Trail.js';
import { getHikeRegistration, updateHikeRegistration } from '../controllers/hikeRegistrationController.js';

afterEach(() => mock.restoreAll());
const id = n => String(n).padStart(24, '0');
const day = n => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);
const user = { _id: id(1), role: 'public' };
const res = () => ({ statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } });
function document(extra = {}) {
  return { _id: id(3), userId: id(1), trailId: id(2), hikeDate: `${day(10)}T00:00:00Z`, groupSize: 1, notes: '', status: 'planned',
    async save() { this.saved = true; }, async populate() {}, ...extra };
}

test('registration reads hide other trekkers records and return only safe populated fields', async () => {
  let item = document({ userId: { _id: id(1), username: 'trekker', name: 'Test', passwordHash: 'private' }, trailId: { _id: id(2), name: 'Route' } });
  const query = { populate() { return this; }, then(resolve) { return Promise.resolve(item).then(resolve); } };
  mock.method(HikeRegistration, 'findById', () => query);
  let response = res();
  await getHikeRegistration({ user, params: { id: id(3) } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(response.body.trail.name, 'Route');
  assert.ok(!JSON.stringify(response.body).includes('passwordHash'));
  item.userId._id = id(9);
  response = res();
  await getHikeRegistration({ user, params: { id: id(3) } }, response);
  assert.equal(response.statusCode, 404);
});

test('planned registration edits preserve ownership and status and exclude themselves from duplicate lookup', async () => {
  const item = document();
  mock.method(HikeRegistration, 'findById', async () => item);
  mock.method(Trail, 'findById', async () => ({ _id: id(2), status: 'open' }));
  mock.method(HikeRegistration, 'findOne', async query => { assert.equal(query._id.$ne, item._id); assert.equal(query.userId, user._id); return null; });
  const response = res();
  await updateHikeRegistration({ user, params: { id: id(3) }, body: { hikeDate: day(12), groupSize: 4, notes: '  New notes  ', userId: id(99), status: 'completed' } }, response);
  assert.equal(response.statusCode, 200);
  assert.equal(item.userId, user._id);
  assert.equal(item.status, 'planned');
  assert.equal(item.groupSize, 4);
  assert.equal(item.notes, 'New notes');
  assert.equal(item.hikeDate.toISOString().slice(0, 10), day(12));
});

test('invalid, duplicate, closed-trail, finished and unauthorized registration edits never save', async () => {
  let item;
  let route;
  let duplicate;
  mock.method(HikeRegistration, 'findById', async () => item);
  mock.method(Trail, 'findById', async () => route);
  mock.method(HikeRegistration, 'findOne', async () => duplicate);
  for (const [extra, fields, trail, existing, expected] of [
    [{ userId: id(9) }, {}, { status: 'open' }, null, 404],
    [{ status: 'cancelled' }, {}, { status: 'open' }, null, 400],
    [{ status: 'completed' }, {}, { status: 'open' }, null, 400],
    [{}, { groupSize: 0 }, { status: 'open' }, null, 400],
    [{}, { groupSize: 1.5 }, { status: 'open' }, null, 400],
    [{}, { notes: 'x'.repeat(501) }, { status: 'open' }, null, 400],
    [{}, { hikeDate: '2026-02-31' }, { status: 'open' }, null, 400],
    [{}, { hikeDate: '2020-01-01' }, { status: 'open' }, null, 400],
    [{}, { hikeDate: day(900) }, { status: 'open' }, null, 400],
    [{}, {}, { status: 'closed' }, null, 400],
    [{}, {}, null, null, 404],
    [{}, {}, { status: 'open' }, { _id: id(4) }, 409],
  ]) {
    item = document(extra); route = trail; duplicate = existing;
    const response = res();
    await updateHikeRegistration({ user, params: { id: id(3) }, body: fields }, response);
    assert.equal(response.statusCode, expected, JSON.stringify(fields));
    assert.ok(!item.saved);
  }
});
