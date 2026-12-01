import assert from 'node:assert/strict';
import { after, afterEach, before, mock, test } from 'node:test';
import express from 'express';
import Facility from '../models/Facility.js';
import facilityRoutes from '../routes/facilityRoutes.js';

let server;
let base;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/facilities', facilityRoutes);
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  base = `http://127.0.0.1:${server.address().port}/api/facilities`;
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

test('GET returns facilities, passes filters, and handles database failure', async () => {
  const filters = [];
  mock.method(Facility, 'find', async filter => { filters.push(filter); return [{ name: 'Marangu Gate' }]; });
  assert.deepEqual(await request('GET'), { status: 200, body: [{ name: 'Marangu Gate' }] });
  await request('GET', '?type=ranger_station&status=open&hasWorkstation=true');
  await request('GET', '?hasWorkstation=false');
  await request('GET', '?hasWorkstation=maybe');
  // Anything that is not a plain string (for example an operator object) must be ignored.
  await request('GET', '?type[$ne]=other');
  assert.deepEqual(filters, [
    {},
    { type: 'ranger_station', status: 'open', hasWorkstation: true },
    { hasWorkstation: false },
    {},
    {},
  ]);

  mock.method(Facility, 'find', async () => { throw new Error('Database unavailable'); });
  assert.deepEqual(await request('GET'), { status: 500, body: { message: 'Database unavailable' } });
});

test('GET /:id returns one facility or 404', async () => {
  mock.method(Facility, 'findById', async id => (id === '1' ? { _id: '1', name: 'Marangu Gate' } : null));
  assert.deepEqual(await request('GET', '/1'), { status: 200, body: { _id: '1', name: 'Marangu Gate' } });
  assert.deepEqual(await request('GET', '/2'), { status: 404, body: { message: 'Facility not found' } });
});

test('POST creates a facility and returns validation errors', async () => {
  mock.method(Facility, 'create', async body => ({ _id: '1', ...body }));
  const result = await request('POST', '', { name: 'Horombo Hut', type: 'ranger_station', location: 'Marangu route' });
  assert.equal(result.status, 201);
  assert.equal(result.body.name, 'Horombo Hut');

  mock.method(Facility, 'create', async () => { throw new Error('Facility validation failed'); });
  assert.deepEqual(await request('POST', '', {}), { status: 400, body: { message: 'Facility validation failed' } });
});

test('PUT updates only the editable fields', async () => {
  let saved;
  mock.method(Facility, 'findByIdAndUpdate', async (id, fields, options) => {
    saved = { id, fields, options };
    return { _id: id, ...fields };
  });
  const result = await request('PUT', '/1', { name: 'Updated', status: 'limited', hasWorkstation: true, createdAt: 'x' });
  assert.equal(result.status, 200);
  assert.deepEqual(saved.fields, { name: 'Updated', status: 'limited', hasWorkstation: true });
  assert.equal(saved.options.runValidators, true);
});

test('PUT returns 404 for a missing facility and 400 for invalid data', async () => {
  mock.method(Facility, 'findByIdAndUpdate', async () => null);
  assert.deepEqual(await request('PUT', '/9', { name: 'x' }), { status: 404, body: { message: 'Facility not found' } });
  mock.method(Facility, 'findByIdAndUpdate', async () => { throw new Error('Cast to ObjectId failed'); });
  assert.equal((await request('PUT', '/bad', { name: 'x' })).status, 400);
});

test('DELETE removes a facility or returns 404', async () => {
  mock.method(Facility, 'findByIdAndDelete', async id => (id === '1' ? { _id: '1' } : null));
  assert.deepEqual(await request('DELETE', '/1'), { status: 200, body: { message: 'Facility deleted' } });
  assert.deepEqual(await request('DELETE', '/2'), { status: 404, body: { message: 'Facility not found' } });
});