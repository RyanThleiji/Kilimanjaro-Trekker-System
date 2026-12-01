import assert from 'node:assert/strict';

const baseUrl = process.env.KTS_API_URL || 'http://localhost:5001/api';
const label = `KTS smoke test ${Date.now()}`;
const ids = {};
// The API now needs a login for every write. Use an admin account (see create-user in the README notes):
//   KTS_SMOKE_USER=<username> KTS_SMOKE_PASSWORD=<password> npm run test:smoke --prefix server
const smokeUser = process.env.KTS_SMOKE_USER;
const smokePassword = process.env.KTS_SMOKE_PASSWORD;
if (!smokeUser || !smokePassword) {
  console.error('Set KTS_SMOKE_USER and KTS_SMOKE_PASSWORD to an admin account before running the smoke test.');
  process.exit(1);
}
let cookie = '';
let failures = 0;

const cases = [
  ['users', () => ({ name: label, username: `smoke${Date.now()}`, email: `kts-smoke-${Date.now()}@example.com`, password: 'smoke-test-password', role: 'public' })],
  ['trails', () => ({ name: label, distance: 10 })],
  ['events', () => ({ title: label, type: 'information', category: 'trail', createdBy: ids.users, relatedTrailId: ids.trails })],
  ['facilities', () => ({ name: label, type: 'ranger_station', location: 'Smoke test location' })],
  ['weather-readings', () => ({ location: label, temperature: 42, conditions: 'Smoke test' })],
  ['broadcasts', () => {
    assert.ok(ids.events, 'Event creation must succeed first');
    return { eventId: ids.events, message: label };
  }],
  ['hike-registrations', () => {
    assert.ok(ids.users && ids.trails, 'User and Trail creation must succeed first');
    return { userId: ids.users, trailId: ids.trails, hikeDate: new Date(Date.now() + 2 * 86400000).toISOString().slice(0, 10) };
  }],
];

async function request(path, options = {}) {
  return fetch(`${baseUrl}/${path}`, {
    ...options,
    headers: { ...options.headers, ...(cookie ? { Cookie: cookie } : {}) },
    signal: AbortSignal.timeout(20000),
  });
}

{
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ identifier: smokeUser, password: smokePassword }),
    signal: AbortSignal.timeout(20000),
  });
  if (!response.ok) {
    console.error(`Smoke test login failed (${response.status}). Check the username and password.`);
    process.exit(1);
  }
  cookie = response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ');
}

console.log(`Testing ${baseUrl}; records labeled "${label}" remain for inspection.`);
for (const [path, payload] of cases) {
  try {
    const data = payload();
    const response = await request(path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
    });
    assert.equal(response.status, 201, `${path} POST status`);
    const created = await response.json();
    ids[path] = created._id || created.id;
    assert.ok(ids[path], 'POST must return a document ID');
    for (const [key, value] of Object.entries(data)) {
      // A hike registration always belongs to whoever is logged in, and is returned with names, not ids.
      if (path === 'hike-registrations' && (key === 'userId' || key === 'trailId')) continue;
      if (key !== 'password' && key !== 'hikeDate') assert.equal(created[key], value);
    }
    if (path === 'users') assert.ok(!('passwordHash' in created) && !('password' in created));
    console.log(`PASS POST /api/${path} (${ids[path]})`);
  } catch (error) {
    failures++;
    console.error(`FAIL POST /api/${path}: ${error.message}`);
  }
  try {
    const response = await request(path);
    assert.equal(response.status, 200, `${path} GET status`);
    const collection = await response.json();
    assert.ok(Array.isArray(collection));
    assert.ok(ids[path], 'No created document to verify');
    assert.ok(collection.some(item => (item._id || item.id) === ids[path]), 'GET must include the created document');
    if (path === 'users') assert.ok(collection.every(item => !('passwordHash' in item)));
    console.log(`PASS GET /api/${path}`);
  } catch (error) {
    failures++;
    console.error(`FAIL GET /api/${path}: ${error.message}`);
  }
}
console.log(`${14 - failures}/14 POST/GET checks passed.`);
process.exitCode = failures ? 1 : 0;
