import assert from 'node:assert/strict';
import { after, afterEach, before, mock, test } from 'node:test';
import express from 'express';
import Trail from '../models/Trail.js';
import trailRoutes from '../routes/trailRoutes.js';

let server;
let base;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/trails', trailRoutes);
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  base = `http://127.0.0.1:${server.address().port}/api/trails`;
});

afterEach(() => mock.restoreAll());
after(() => new Promise(resolve => server.close(resolve)));

async function request(method, path = '', body) {
  const response = await fetch(`${base}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test('GET returns trail records and handles database failure', async () => {
  mock.method(Trail, 'find', async () => [{ name: 'Machame', distance: 12.5 }]);
  assert.deepEqual(await request('GET'), { status: 200, body: [{ name: 'Machame', distance: 12.5 }] });
  mock.method(Trail, 'find', async () => { throw new Error('Database unavailable'); });
  assert.deepEqual(await request('GET'), { status: 500, body: { message: 'Database unavailable' } });
});

test('POST validates required fields and returns a saved document', async () => {
  mock.method(Trail, 'create', async body => {
    const trail = new Trail(body);
    await trail.validate();
    return trail;
  });
  const saved = await request('POST', '', { name: 'Machame', distance: 0 });
  assert.equal(saved.status, 201);
  assert.equal(saved.body.name, 'Machame');
  assert.equal(saved.body.distance, 0);
  assert.equal(saved.body.status, 'open');
  assert.equal((await request('POST', '', {})).status, 400);
  assert.equal((await request('POST', '', { name: 'Route', status: 'invalid' })).status, 400);
});

test('PUT updates editable fields, clears distance, and enables schema validation', async () => {
  mock.method(Trail, 'findByIdAndUpdate', async (id, fields, options) => {
    assert.equal(id, '123');
    assert.deepEqual(options, { new: true, runValidators: true });
    assert.equal(fields.distance, null);
    assert.equal(fields.status, 'restricted');
    assert.equal(Object.hasOwn(fields, 'conditionUpdatedBy'), false);
    return { _id: id, ...fields };
  });
  const updated = await request('PUT', '/123', { name: 'Updated', distance: null, status: 'restricted', conditionUpdatedBy: 'untrusted' });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.name, 'Updated');
  assert.equal(updated.body.distance, null);
});

test('PUT returns 404 for missing trails and 400 for invalid updates', async () => {
  mock.method(Trail, 'findByIdAndUpdate', async () => null);
  assert.equal((await request('PUT', '/missing', { name: 'Route' })).status, 404);
  mock.method(Trail, 'findByIdAndUpdate', async () => { throw new Error('Invalid trail'); });
  assert.deepEqual(await request('PUT', '/invalid', {}), { status: 400, body: { message: 'Invalid trail' } });
});

test('DELETE removes a trail and handles missing records and failures', async () => {
  mock.method(Trail, 'findByIdAndDelete', async id => ({ _id: id }));
  assert.deepEqual(await request('DELETE', '/123'), { status: 200, body: { message: 'Trail deleted' } });
  mock.method(Trail, 'findByIdAndDelete', async () => null);
  assert.equal((await request('DELETE', '/missing')).status, 404);
  mock.method(Trail, 'findByIdAndDelete', async () => { throw new Error('Delete failed'); });
  assert.deepEqual(await request('DELETE', '/invalid'), { status: 400, body: { message: 'Delete failed' } });
});

test('PUT refreshes conditionUpdatedAt only when the condition text changed', async () => {
  const seen = [];
  mock.method(Trail, 'findByIdAndUpdate', async (id, fields) => {
    seen.push(fields);
    return { _id: id, ...fields };
  });
  await request('PUT', '/1', { name: 'Machame', condition: 'Muddy' });
  await request('PUT', '/1', { name: 'Machame', condition: 'Dry', conditionChanged: true });
  assert.equal(Object.hasOwn(seen[0], 'conditionUpdatedAt'), false);
  assert.ok(seen[1].conditionUpdatedAt instanceof Date);
  assert.equal(Object.hasOwn(seen[1], 'conditionChanged'), false);
});