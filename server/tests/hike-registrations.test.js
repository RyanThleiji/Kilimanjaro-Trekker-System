import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import HikeRegistration from '../models/HikeRegistration.js';
import Trail from '../models/Trail.js';
import {
  cancelHikeRegistration, createHikeRegistration, getHikeRegistrations, parseDay, todayInPark,
} from '../controllers/hikeRegistrationController.js';

afterEach(() => mock.restoreAll());

function fakeRes() {
  return { statusCode: 200, body: undefined, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
}
const id = n => String(n).padStart(24, '0');
let userCounter = 100;
const newTrekker = (role = 'public') => ({ _id: id(++userCounter), name: 'Tess Trekker', username: `tess${userCounter}`, email: 'tess@example.com', role });
const futureDay = (days = 10) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const trail = (extra = {}) => ({ _id: id(7), name: 'Machame Route', status: 'open', ...extra });

// find(...).populate(...).populate(...).sort(...) resolves to the rows
function mockFind(rows) {
  const calls = [];
  const chain = { populate: () => chain, sort: async () => rows };
  mock.method(HikeRegistration, 'find', filter => { calls.push(filter); return chain; });
  return calls;
}

test('parseDay accepts real calendar days only', () => {
  assert.equal(parseDay('2026-12-24').toISOString(), '2026-12-24T00:00:00.000Z');
  for (const bad of ['2026-02-31', '2026-13-01', '12/24/2026', '2026-12-24T10:00:00Z', '', undefined, null, 20261224, { $gt: '' }]) {
    assert.equal(parseDay(bad), null, String(bad));
  }
});

test("today is worked out in park time (UTC+3), so late evening in the US is already tomorrow there", () => {
  assert.equal(todayInPark(Date.parse('2026-12-01T20:59:00Z')), '2026-12-01');
  assert.equal(todayInPark(Date.parse('2026-12-01T21:00:00Z')), '2026-12-02');
});

test('a logged-in trekker can register, and is always recorded as the person who is logged in', async () => {
  const trekker = newTrekker();
  mock.method(Trail, 'findById', async () => trail());
  mock.method(HikeRegistration, 'findOne', async () => null);
  let saved;
  mock.method(HikeRegistration, 'create', async data => { saved = data; return { _id: id(50), createdAt: 'now', status: 'planned', ...data }; });
  const res = fakeRes();
  await createHikeRegistration({
    user: trekker,
    body: { trailId: id(7), hikeDate: futureDay(), groupSize: 3, notes: '  Vegetarian meals  ', userId: id(999), status: 'completed' },
  }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(saved.userId, trekker._id); // the userId in the request is ignored
  assert.equal(saved.groupSize, 3);
  assert.equal(saved.notes, 'Vegetarian meals');
  assert.equal(saved.status, undefined); // status cannot be set by the trekker
  assert.equal(saved.hikeDate.toISOString().slice(0, 10), futureDay());
  assert.deepEqual(res.body.trail, { _id: id(7), name: 'Machame Route' });
  assert.equal(res.body.trekker.username, trekker.username);
  assert.equal(res.body.status, 'planned');
});

test('group size defaults to 1 and notes are optional', async () => {
  mock.method(Trail, 'findById', async () => trail());
  mock.method(HikeRegistration, 'findOne', async () => null);
  let saved;
  mock.method(HikeRegistration, 'create', async data => { saved = data; return { _id: id(51), ...data }; });
  const res = fakeRes();
  await createHikeRegistration({ user: newTrekker(), body: { trailId: id(7), hikeDate: futureDay() } }, res);
  assert.equal(res.statusCode, 201);
  assert.equal(saved.groupSize, 1);
  assert.equal(saved.notes, '');
});

test('bad registrations are refused with a clear message and nothing is saved', async () => {
  const find = mock.method(Trail, 'findById', async () => trail());
  mock.method(HikeRegistration, 'findOne', async () => null);
  const create = mock.method(HikeRegistration, 'create', async () => ({}));
  const cases = [
    [{ hikeDate: futureDay() }, /Choose a trail/],
    [{ trailId: 'not-an-id', hikeDate: futureDay() }, /Choose a trail/],
    [{ trailId: { $ne: '' }, hikeDate: futureDay() }, /Choose a trail/],
    [{ trailId: id(7) }, /day your hike starts/],
    [{ trailId: id(7), hikeDate: '2026-02-31' }, /day your hike starts/],
    [{ trailId: id(7), hikeDate: '2020-01-01' }, /in the past/],
    [{ trailId: id(7), hikeDate: futureDay(900) }, /two years/],
    [{ trailId: id(7), hikeDate: futureDay(), groupSize: 0 }, /Group size/],
    [{ trailId: id(7), hikeDate: futureDay(), groupSize: 21 }, /Group size/],
    [{ trailId: id(7), hikeDate: futureDay(), groupSize: 2.5 }, /Group size/],
    [{ trailId: id(7), hikeDate: futureDay(), groupSize: '3' }, /Group size/],
    [{ trailId: id(7), hikeDate: futureDay(), notes: 'x'.repeat(501) }, /500/],
    [{ trailId: id(7), hikeDate: futureDay(), notes: { a: 1 } }, /500/],
    [undefined, /Choose a trail/],
  ];
  for (const [body, message] of cases) {
    const res = fakeRes();
    await createHikeRegistration({ user: newTrekker(), body }, res);
    assert.equal(res.statusCode, 400, JSON.stringify(body));
    assert.match(res.body.message, message);
  }
  assert.equal(create.mock.callCount(), 0);
  assert.equal(find.mock.callCount(), 0); // all of these are caught before the database is asked
});

test('today is allowed as a hike date', async () => {
  mock.method(Trail, 'findById', async () => trail());
  mock.method(HikeRegistration, 'findOne', async () => null);
  mock.method(HikeRegistration, 'create', async data => ({ _id: id(52), ...data }));
  const res = fakeRes();
  await createHikeRegistration({ user: newTrekker(), body: { trailId: id(7), hikeDate: todayInPark() } }, res);
  assert.equal(res.statusCode, 201);
});

test('a missing trail gives 404, a closed trail is refused, a restricted trail is allowed', async () => {
  mock.method(HikeRegistration, 'findOne', async () => null);
  mock.method(HikeRegistration, 'create', async data => ({ _id: id(53), ...data }));
  const body = { trailId: id(7), hikeDate: futureDay() };

  mock.method(Trail, 'findById', async () => null);
  let res = fakeRes();
  await createHikeRegistration({ user: newTrekker(), body }, res);
  assert.equal(res.statusCode, 404);

  mock.restoreAll();
  mock.method(Trail, 'findById', async () => trail({ status: 'closed' }));
  const create = mock.method(HikeRegistration, 'create', async () => ({}));
  res = fakeRes();
  await createHikeRegistration({ user: newTrekker(), body }, res);
  assert.equal(res.statusCode, 400);
  assert.match(res.body.message, /closed/);
  assert.equal(create.mock.callCount(), 0);

  mock.restoreAll();
  mock.method(Trail, 'findById', async () => trail({ status: 'restricted' }));
  mock.method(HikeRegistration, 'findOne', async () => null);
  mock.method(HikeRegistration, 'create', async data => ({ _id: id(54), ...data }));
  res = fakeRes();
  await createHikeRegistration({ user: newTrekker(), body }, res);
  assert.equal(res.statusCode, 201);
});

test('registering twice for the same trail and day returns 409 (cancelled ones do not count)', async () => {
  const trekker = newTrekker();
  mock.method(Trail, 'findById', async () => trail());
  const lookups = [];
  mock.method(HikeRegistration, 'findOne', async query => { lookups.push(query); return { _id: id(60) }; });
  const create = mock.method(HikeRegistration, 'create', async () => ({}));
  const res = fakeRes();
  await createHikeRegistration({ user: trekker, body: { trailId: id(7), hikeDate: futureDay() } }, res);
  assert.equal(res.statusCode, 409);
  assert.equal(create.mock.callCount(), 0);
  assert.equal(lookups[0].userId, trekker._id);
  assert.deepEqual(lookups[0].status, { $ne: 'cancelled' });
});

test('one account can register at most 30 hikes an hour', async () => {
  const trekker = newTrekker();
  mock.method(Trail, 'findById', async () => trail());
  mock.method(HikeRegistration, 'findOne', async () => null);
  mock.method(HikeRegistration, 'create', async data => ({ _id: id(61), ...data }));
  for (let i = 0; i < 30; i += 1) {
    const ok = fakeRes();
    await createHikeRegistration({ user: trekker, body: { trailId: id(7), hikeDate: futureDay(5 + i) } }, ok);
    assert.equal(ok.statusCode, 201);
  }
  const res = fakeRes();
  await createHikeRegistration({ user: trekker, body: { trailId: id(7), hikeDate: futureDay(50) } }, res);
  assert.equal(res.statusCode, 429);
});

const row = (n, userId, extra = {}) => ({
  _id: id(n), hikeDate: new Date('2026-12-24T00:00:00Z'), groupSize: 2, notes: '', status: 'planned',
  userId: { _id: userId, name: 'Someone', username: 'someone', email: 'someone@example.com' },
  trailId: { _id: id(7), name: 'Machame Route' }, ...extra,
});

test('a trekker only ever asks for their own registrations', async () => {
  const trekker = newTrekker();
  const calls = mockFind([row(1, trekker._id)]);
  const res = fakeRes();
  await getHikeRegistrations({ user: trekker, query: {} }, res);
  assert.deepEqual(calls[0], { userId: trekker._id });
  assert.equal(res.body.length, 1);
  assert.equal(res.body[0].trail.name, 'Machame Route');
  assert.ok(!JSON.stringify(res.body).includes('passwordHash'));
});

test('a trekker cannot see other people by filtering by date', async () => {
  const trekker = newTrekker();
  const calls = mockFind([]);
  await getHikeRegistrations({ user: trekker, query: { date: '2026-12-24' } }, fakeRes());
  assert.equal(calls[0].userId, trekker._id);
  assert.equal(calls[0].hikeDate.toISOString(), '2026-12-24T00:00:00.000Z');
});

test('rangers, park staff, guide leads and admins see everyone, and can pick one day', async () => {
  for (const role of ['ranger', 'staff', 'guide', 'admin']) {
    mock.restoreAll();
    const calls = mockFind([row(2, id(300)), row(3, id(301))]);
    const res = fakeRes();
    await getHikeRegistrations({ user: newTrekker(role), query: {} }, res);
    assert.deepEqual(calls[0], {}, role);
    assert.equal(res.body.length, 2);
    assert.equal(res.body[0].trekker.email, 'someone@example.com');
  }
  mock.restoreAll();
  const calls = mockFind([]);
  await getHikeRegistrations({ user: newTrekker('ranger'), query: { date: '2026-12-24' } }, fakeRes());
  assert.equal(calls[0].hikeDate.toISOString(), '2026-12-24T00:00:00.000Z');
});

test('a bad ?date= is refused, and registrations whose trail or trekker was deleted still list', async () => {
  mockFind([]);
  let res = fakeRes();
  await getHikeRegistrations({ user: newTrekker('ranger'), query: { date: 'tomorrow' } }, res);
  assert.equal(res.statusCode, 400);

  mock.restoreAll();
  mockFind([row(4, id(300), { trailId: null, userId: null })]);
  res = fakeRes();
  await getHikeRegistrations({ user: newTrekker('ranger'), query: {} }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body[0].trail, null);
  assert.equal(res.body[0].trekker, null);
});

function stored(n, userId, status = 'planned') {
  const doc = { _id: id(n), userId, status, saved: 0, async save() { this.saved += 1; } };
  return doc;
}

test('a trekker can cancel their own registration', async () => {
  const trekker = newTrekker();
  const doc = stored(70, trekker._id);
  mock.method(HikeRegistration, 'findById', async () => doc);
  const res = fakeRes();
  await cancelHikeRegistration({ user: trekker, params: { id: id(70) } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(doc.status, 'cancelled');
  assert.equal(doc.saved, 1);
  assert.equal(res.body.status, 'cancelled');
});

test("a trekker cannot cancel someone else's registration, and gets the same 404 as for a missing one", async () => {
  const doc = stored(71, id(500));
  mock.method(HikeRegistration, 'findById', async () => doc);
  let res = fakeRes();
  await cancelHikeRegistration({ user: newTrekker(), params: { id: id(71) } }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(doc.status, 'planned');
  assert.equal(doc.saved, 0);

  mock.restoreAll();
  mock.method(HikeRegistration, 'findById', async () => null);
  res = fakeRes();
  await cancelHikeRegistration({ user: newTrekker(), params: { id: id(72) } }, res);
  assert.equal(res.statusCode, 404);
});

test("rangers, staff and guides can cancel anyone's registration", async () => {
  for (const role of ['ranger', 'staff', 'guide', 'admin']) {
    mock.restoreAll();
    const doc = stored(73, id(500));
    mock.method(HikeRegistration, 'findById', async () => doc);
    const res = fakeRes();
    await cancelHikeRegistration({ user: newTrekker(role), params: { id: id(73) } }, res);
    assert.equal(res.statusCode, 200, role);
    assert.equal(doc.status, 'cancelled');
  }
});

test('completed hikes cannot be cancelled, already-cancelled ones are left alone, bad ids are 404', async () => {
  const trekker = newTrekker();
  const done = stored(74, trekker._id, 'completed');
  mock.method(HikeRegistration, 'findById', async () => done);
  let res = fakeRes();
  await cancelHikeRegistration({ user: trekker, params: { id: id(74) } }, res);
  assert.equal(res.statusCode, 400);
  assert.equal(done.status, 'completed');

  mock.restoreAll();
  const again = stored(75, trekker._id, 'cancelled');
  mock.method(HikeRegistration, 'findById', async () => again);
  res = fakeRes();
  await cancelHikeRegistration({ user: trekker, params: { id: id(75) } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(again.saved, 0);

  mock.restoreAll();
  const find = mock.method(HikeRegistration, 'findById', async () => null);
  res = fakeRes();
  await cancelHikeRegistration({ user: trekker, params: { id: '{"$ne":1}' } }, res);
  assert.equal(res.statusCode, 404);
  assert.equal(find.mock.callCount(), 0);
});
