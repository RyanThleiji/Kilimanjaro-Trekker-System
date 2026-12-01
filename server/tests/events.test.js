import assert from 'node:assert/strict';
import { after, afterEach, before, mock, test } from 'node:test';
import express from 'express';
import Event from '../models/Event.js';
import Broadcast from '../models/Broadcast.js';
import eventRoutes from '../routes/eventRoutes.js';

let server;
let base;

before(async () => {
  const app = express();
  app.use(express.json());
  app.use('/api/events', eventRoutes);
  server = await new Promise(resolve => {
    const listener = app.listen(0, '127.0.0.1', () => resolve(listener));
  });
  base = `http://127.0.0.1:${server.address().port}/api/events`;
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

test('GET returns events, passes type/category filters, and handles database failure', async () => {
  const filters = [];
  mock.method(Event, 'find', async filter => { filters.push(filter); return [{ title: 'Storm' }]; });
  assert.deepEqual(await request('GET'), { status: 200, body: [{ title: 'Storm' }] });
  await request('GET', '?type=warning&category=weather');
  // Anything that is not a plain string (for example an operator object) must be ignored.
  await request('GET', '?type[$ne]=warning');
  assert.deepEqual(filters, [{}, { type: 'warning', category: 'weather' }, {}]);

  mock.method(Event, 'find', async () => { throw new Error('Database unavailable'); });
  assert.deepEqual(await request('GET'), { status: 500, body: { message: 'Database unavailable' } });
});

test('GET /:id returns one event or 404', async () => {
  mock.method(Event, 'findById', async id => (id === '1' ? { _id: '1', title: 'Storm' } : null));
  assert.deepEqual(await request('GET', '/1'), { status: 200, body: { _id: '1', title: 'Storm' } });
  assert.deepEqual(await request('GET', '/2'), { status: 404, body: { message: 'Event not found' } });
});

test('POST creates an information event without a broadcast', async () => {
  const broadcast = mock.method(Broadcast, 'create', async () => ({}));
  mock.method(Event, 'create', async body => ({ _id: '1', ...body }));
  const result = await request('POST', '', { title: 'Trail talk', type: 'information', category: 'local_event' });
  assert.equal(result.status, 201);
  assert.equal(result.body.title, 'Trail talk');
  assert.equal(broadcast.mock.callCount(), 0);
});

test('POST of a warning event also queues a broadcast', async () => {
  const broadcasts = [];
  mock.method(Broadcast, 'create', async body => { broadcasts.push(body); return body; });
  mock.method(Event, 'create', async body => ({ _id: '7', ...body }));
  const result = await request('POST', '', {
    title: 'Flooding', type: 'warning', category: 'weather', location: 'Mweka Gate',
  });
  assert.equal(result.status, 201);
  assert.equal(broadcasts.length, 1);
  assert.equal(broadcasts[0].eventId, '7');
  assert.equal(broadcasts[0].message, 'Warning: Flooding - Mweka Gate');
});

test('POST still succeeds when the broadcast cannot be saved', async () => {
  mock.method(console, 'error', () => {});
  mock.method(Broadcast, 'create', async () => { throw new Error('Broadcast failed'); });
  mock.method(Event, 'create', async body => ({ _id: '8', ...body }));
  const result = await request('POST', '', { title: 'Storm', type: 'warning', category: 'weather' });
  assert.equal(result.status, 201);
});

test('POST returns validation errors and rejects an end date before the start date', async () => {
  mock.method(Event, 'create', async () => { throw new Error('Event validation failed'); });
  assert.deepEqual(await request('POST', '', {}), { status: 400, body: { message: 'Event validation failed' } });

  const create = mock.method(Event, 'create', async body => body);
  const result = await request('POST', '', {
    title: 'Festival', type: 'information', category: 'local_event',
    startDate: '2026-12-10T00:00:00.000Z', endDate: '2026-12-05T00:00:00.000Z',
  });
  assert.deepEqual(result, { status: 400, body: { message: 'The end date cannot be before the start date.' } });
  assert.equal(create.mock.callCount(), 0);
});

test('PUT updates only the editable fields', async () => {
  mock.method(Event, 'findById', async () => ({ type: 'warning' }));
  let saved;
  mock.method(Event, 'findByIdAndUpdate', async (id, fields, options) => {
    saved = { id, fields, options };
    return { _id: id, ...fields };
  });
  const result = await request('PUT', '/1', { title: 'Updated', type: 'warning', createdBy: 'someone' });
  assert.equal(result.status, 200);
  assert.deepEqual(saved.fields, { title: 'Updated', type: 'warning' });
  assert.equal(saved.options.runValidators, true);
});

test('PUT returns 404 for a missing event and 400 for a bad date range', async () => {
  mock.method(Event, 'findById', async () => ({ type: 'information' }));
  mock.method(Event, 'findByIdAndUpdate', async () => null);
  assert.deepEqual(await request('PUT', '/9', { title: 'x' }), { status: 404, body: { message: 'Event not found' } });
  const result = await request('PUT', '/9', {
    startDate: '2026-12-10T00:00:00.000Z', endDate: '2026-12-01T00:00:00.000Z',
  });
  assert.equal(result.status, 400);
});

test('DELETE removes an event or returns 404', async () => {
  mock.method(Event, 'findByIdAndDelete', async id => (id === '1' ? { _id: '1' } : null));
  assert.deepEqual(await request('DELETE', '/1'), { status: 200, body: { message: 'Event deleted' } });
  assert.deepEqual(await request('DELETE', '/2'), { status: 404, body: { message: 'Event not found' } });
});