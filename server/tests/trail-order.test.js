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

async function reorder(body) {
  const response = await fetch(`${base}/reorder`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
}

test('PUT /reorder saves each trail position and does not treat "reorder" as a trail id', async () => {
  const bulk = mock.method(Trail, 'bulkWrite', async () => ({}));
  const byId = mock.method(Trail, 'findByIdAndUpdate', async () => ({}));
  const result = await reorder({ ids: ['c', 'a', 'b'] });
  assert.deepEqual(result, { status: 200, body: { message: 'Trail order saved' } });
  assert.deepEqual(bulk.mock.calls[0].arguments[0], [
    { updateOne: { filter: { _id: 'c' }, update: { $set: { order: 0 } } } },
    { updateOne: { filter: { _id: 'a' }, update: { $set: { order: 1 } } } },
    { updateOne: { filter: { _id: 'b' }, update: { $set: { order: 2 } } } },
  ]);
  assert.equal(byId.mock.callCount(), 0);
});

test('PUT /reorder rejects a missing, empty, duplicated or non-text id list', async () => {
  const bulk = mock.method(Trail, 'bulkWrite', async () => ({}));
  for (const body of [{}, { ids: 'a' }, { ids: [] }, { ids: ['a', 'a'] }, { ids: ['a', 5] }, { ids: [{ $ne: 1 }] }]) {
    const result = await reorder(body);
    assert.equal(result.status, 400);
  }
  assert.equal(bulk.mock.callCount(), 0);
});

test('PUT /reorder returns 400 when the database rejects an id', async () => {
  mock.method(Trail, 'bulkWrite', async () => { throw new Error('Cast to ObjectId failed'); });
  assert.deepEqual(await reorder({ ids: ['not-an-id'] }), { status: 400, body: { message: 'Cast to ObjectId failed' } });
});