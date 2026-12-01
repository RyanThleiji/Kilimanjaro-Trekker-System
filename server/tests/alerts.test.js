import assert from 'node:assert/strict';
import { afterEach, mock, test } from 'node:test';
import WeatherReading from '../models/WeatherReading.js';
import Event from '../models/Event.js';
import Broadcast from '../models/Broadcast.js';
import { recordWeather, warningReasons, fetchWeatherReading, WEATHER_LOCATIONS, queuePendingWarnings } from '../services/weatherWarnings.js';
import { receiveBroadcast } from '../controllers/broadcastController.js';
import { updateEvent } from '../controllers/eventController.js';
import { protectWrites } from '../middleware/auth.js';

const reading = { location: 'Uhuru Peak', timestamp: new Date('2026-12-01T12:15:00Z'), temperature: 20, weatherCode: 0 };
const previous = (minutes, temperature) => ({ temperature, timestamp: new Date(reading.timestamp - minutes * 60000) });
const response = () => ({ code: 200, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });
afterEach(() => mock.restoreAll());

test('temperature warnings include both directions and the exact 15-minute boundary', () => {
  assert.equal(warningReasons(reading, [previous(15, 35)]).length, 1);
  assert.equal(warningReasons(reading, [previous(10, 5)]).length, 1);
  assert.equal(warningReasons(reading, [previous(16, 35)]).length, 0);
  assert.equal(warningReasons(reading, [previous(0, 35)]).length, 0);
  assert.equal(warningReasons(reading, [previous(10, 34)]).length, 0);
});

test('storm and heavy rain codes produce explicit, model-based risk warnings', () => {
  for (const weatherCode of [95, 96, 97, 99]) assert.match(warningReasons({ ...reading, weatherCode }, [])[0].title, /Thunderstorm/);
  for (const weatherCode of [65, 82]) assert.match(warningReasons({ ...reading, weatherCode }, [])[0].description, /not been confirmed/);
  assert.deepEqual(warningReasons(reading, []), []);
});

test('repeated weather checks save one reading and one broadcast per active warning', async () => {
  let event;
  let stored = false;
  let broadcast = false;
  let created = 0;
  let messages = 0;
  mock.method(WeatherReading, 'find', async () => []);
  mock.method(WeatherReading, 'exists', async () => stored);
  mock.method(WeatherReading, 'create', async () => { stored = true; created++; });
  mock.method(Event, 'findOne', async () => event);
  mock.method(Event, 'create', async fields => { event = { ...fields, _id: 'event', save: async () => {} }; return event; });
  mock.method(Broadcast, 'exists', async () => broadcast);
  mock.method(Broadcast, 'create', async () => { broadcast = true; messages++; });
  await recordWeather({ ...reading, weatherCode: 95 });
  await recordWeather({ ...reading, weatherCode: 95 });
  assert.equal(created, 1);
  assert.equal(messages, 1);
  assert.equal(event.type, 'warning');
  assert.match(event.description, /model estimates/);
});

test('a failed broadcast can be retried without duplicating the saved weather event', async () => {
  let event;
  mock.method(WeatherReading, 'find', async () => []);
  mock.method(WeatherReading, 'exists', async () => false);
  mock.method(WeatherReading, 'create', async () => ({}));
  mock.method(Event, 'findOne', async () => event);
  const create = mock.method(Event, 'create', async fields => (event = { ...fields, _id: 'event', save: async () => {} }));
  mock.method(Broadcast, 'exists', async () => false);
  mock.method(Broadcast, 'create', async () => { throw new Error('Unavailable'); });
  await assert.rejects(recordWeather({ ...reading, weatherCode: 95 }));
  mock.method(Broadcast, 'create', async () => ({}));
  await recordWeather({ ...reading, weatherCode: 95 });
  assert.equal(create.mock.callCount(), 1);
});

test('weather fetch rejects provider failures, missing data, and stale readings', async () => {
  mock.method(globalThis, 'fetch', async () => ({ ok: false }));
  await assert.rejects(fetchWeatherReading(WEATHER_LOCATIONS[0]));
  mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ current: {} }) }));
  await assert.rejects(fetchWeatherReading(WEATHER_LOCATIONS[0]), /incomplete/);
  mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ current: { time: 1, temperature_2m: 20, weather_code: 0 } }) }));
  await assert.rejects(fetchWeatherReading(WEATHER_LOCATIONS[0]), /not current/);
});

test('signed-in public users may acknowledge delivery but cannot create broadcasts', () => {
  const res = response();
  let calls = 0;
  protectWrites({ method: 'POST', path: '/broadcasts/123/received', user: { role: 'public' } }, res, () => calls++);
  assert.equal(calls, 1);
  protectWrites({ method: 'POST', path: '/broadcasts', user: { role: 'public' } }, res, () => calls++);
  assert.equal(res.code, 403);
  protectWrites({ method: 'POST', path: '/broadcasts/123/received', user: null }, res, () => calls++);
  assert.equal(res.code, 401);
});

test('delivery uses a stable first-delivery timestamp and handles missing broadcasts', async () => {
  mock.method(Broadcast, 'findByIdAndUpdate', async (id, pipeline) => {
    assert.deepEqual(pipeline[0].$set.sentAt, { $ifNull: ['$sentAt', '$$NOW'] });
    return { _id: id, status: 'sent' };
  });
  const res = response();
  await receiveBroadcast({ params: { id: '123' } }, res);
  assert.equal(res.body.status, 'sent');
  mock.method(Broadcast, 'findByIdAndUpdate', async () => null);
  await receiveBroadcast({ params: { id: '123' } }, res);
  assert.equal(res.code, 404);
});

test('promoting an information event queues a warning but ordinary warning edits do not', async () => {
  let type = 'information';
  mock.method(Event, 'findById', async () => ({ type }));
  mock.method(Event, 'findByIdAndUpdate', async () => ({ _id: '123', title: 'Storm', type: 'warning' }));
  const create = mock.method(Broadcast, 'create', async () => ({}));
  await updateEvent({ params: { id: '123' }, body: { type: 'warning' } }, response());
  type = 'warning';
  await updateEvent({ params: { id: '123' }, body: { title: 'Changed' } }, response());
  assert.equal(create.mock.callCount(), 1);
});

test('pending manual warnings are retried while expired warnings stay in history', async () => {
  mock.method(Event, 'find', async () => [
    { _id: 'new', title: 'New warning' },
    { _id: 'sent', title: 'Existing warning' },
    { _id: 'expired', endDate: new Date('2020-01-01T12:00:00Z') },
    { _id: 'weather-expired', source: 'weather', endDate: new Date(new Date().toISOString().slice(0, 10) + 'T00:00:00Z') },
  ]);
  mock.method(Broadcast, 'exists', async ({ eventId }) => eventId === 'sent');
  const create = mock.method(Broadcast, 'create', async () => ({}));
  await queuePendingWarnings();
  assert.equal(create.mock.callCount(), 1);
  assert.equal(create.mock.calls[0].arguments[0].eventId, 'new');
});
