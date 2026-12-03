import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import dotenv from 'dotenv';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)) });
const serverDir = fileURLToPath(new URL('..', import.meta.url));
const root = path.dirname(serverDir);
const runId = `${Date.now().toString(36)}_${randomBytes(3).toString('hex')}`;
const label = `SYSTEST ${runId}`;
const database = process.env.KTS_TEST_DB || `kts_systest_${runId}`;
const external = process.argv.includes('--external');
const only = process.argv.find(value => value.startsWith('--only='))?.slice(7);
const selected = only ? only.split(',') : Array.from({ length: 17 }, (_, i) => `ST-${String(i + 1).padStart(2, '0')}`);
if (!selected.every(id => /^ST-(0[1-9]|1[0-7])$/.test(id))) throw new Error('Use ST-01 through ST-17 with --only.');
if (!/^kts_systest_[a-z0-9_]+$/.test(database)) throw new Error('Refusing a database without the kts_systest_ prefix.');
const port = process.env.KTS_SYSTEM_PORT || '5002';
const base = external ? process.env.KTS_API_URL : `http://127.0.0.1:${port}/api`;
if (!base) throw new Error('--external requires KTS_API_URL and KTS_TEST_DB.');
if (external && !process.env.KTS_TEST_DB) throw new Error('--external requires the expected KTS_TEST_DB.');
const admin = { username: `systest_admin_${runId}`, password: randomBytes(24).toString('hex') };
const env = { ...process.env, NODE_ENV: 'test', KTS_TEST_DB: database, PORT: port, SESSION_SECRET: randomBytes(32).toString('hex'), CLIENT_ORIGIN: 'http://127.0.0.1:5176' };
const results = [];
const people = {};
let child;
let browserResult;
let referenceStub = false;
let control;
const controlToken = randomBytes(24).toString('hex');
const identity = value => value._id || value.id;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const future = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

async function request(method, resource, body, person, raw = false) {
  const response = await fetch(`${base}${resource}`, {
    method, signal: AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', ...(person?.cookie ? { Cookie: person.cookie } : {}) },
    body: body === undefined ? undefined : raw ? body : JSON.stringify(body),
  });
  const data = await response.json().catch(() => null);
  return { status: response.status, data, cookies: response.headers.getSetCookie().map(value => value.split(';')[0]).join('; ') };
}
async function checked(method, resource, body, person, expected = 200) {
  const response = await request(method, resource, body, person);
  assert.equal(response.status, expected, `${method} ${resource} expected ${expected}, got ${response.status}`);
  assert.ok(!JSON.stringify(response.data).includes('passwordHash'), 'Password hash leaked');
  function noPasswords(value) {
    if (!value || typeof value !== 'object') return;
    for (const [key, field] of Object.entries(value)) {
      assert.ok(key !== 'password' && key !== 'passwordHash', 'Sensitive password field returned');
      noPasswords(field);
    }
  }
  noPasswords(response.data);
  return response.data;
}
async function login(person) {
  const response = await request('POST', '/auth/login', { identifier: person.username, password: person.password });
  assert.equal(response.status, 200, 'Login failed');
  assert.ok(response.cookies, 'Login did not set a cookie');
  person.cookie = response.cookies;
}
async function trail(suffix = 'trail') {
  return checked('POST', '/trails', { name: `${label} ${suffix}`, distance: 12, difficulty: 'Moderate', condition: 'Dry', status: 'open' }, people.ranger, 201);
}
async function event(type, suffix, extra = {}) {
  return checked('POST', '/events', { title: `${label} ${suffix}`, type, category: 'local_event', location: 'Moshi', ...extra }, people.ranger, 201);
}
function command(script, extraEnv = env) {
  const process = spawn(globalThis.process.execPath, [script], { cwd: serverDir, env: extraEnv, stdio: ['ignore', 'pipe', 'pipe'] });
  process.stdout.resume(); process.stderr.resume();
  return process;
}
async function provision() {
  const process = spawn(globalThis.process.execPath, ['scripts/create-user.js'], { cwd: serverDir, env, stdio: ['pipe', 'pipe', 'pipe'] });
  const answers = [
    ['Full name:', `${label} Admin`], ['Username (', admin.username], ['Email:', `systest-${runId}@example.com`],
    ['Password (', admin.password], ['Type the password again:', admin.password],
  ];
  let buffer = '';
  process.stderr.resume();
  process.stdout.on('data', data => {
    buffer += data.toString();
    if (answers.length && buffer.includes(answers[0][0])) {
      const [, answer] = answers.shift(); buffer = ''; process.stdin.write(`${answer}\n`);
    }
  });
  const timer = setTimeout(() => process.kill(), 45000);
  const [code] = await once(process, 'exit'); clearTimeout(timer);
  assert.equal(code, 0, 'Could not provision isolated test admin using create-user CLI');
}
async function start() {
  child = command('server.js');
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null) throw new Error('Isolated backend exited during startup');
    try {
      const health = await request('GET', '/health');
      if (health.data?.databaseConnected) {
        assert.equal(health.data.testDatabase, database, 'Test database identity mismatch');
        return;
      }
    } catch (error) {
      if (error.code === 'ERR_ASSERTION') throw error;
    }
    await sleep(250);
  }
  throw new Error('Isolated backend did not become reachable');
}
async function stop() {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const exited = once(child, 'exit'); child.kill('SIGTERM');
  await exited;
}
async function run(id, fn) {
  if (!selected.includes(id)) return;
  const entry = { test: id, date: new Date().toISOString(), tester: 'Automated HTTP', result: 'Pass', checks: [], notes: '', defectIds: [] };
  try { await fn(entry); }
  catch (error) { entry.result = 'Fail'; entry.notes = error.code === 'ERR_ASSERTION' ? error.message : `Request failed (${error.name})`; }
  results.push(entry);
  console.log(`${entry.result === 'Pass' ? 'ok' : entry.result.toUpperCase()} ${id}: ${entry.notes || 'automated checks passed'}`);
}
async function save() {
  const dir = path.join(process.env.KTS_SYSTEM_RESULTS_DIR || path.join(root, 'test-results', 'system'), runId);
  await mkdir(dir, { recursive: true });
  for (const item of results) {
    const cases = browserResult?.cases?.filter(value => value.test === item.test && value.result !== 'skipped') || [];
    item.acceptanceResult = item.result;
    if (item.result === 'Pass' && (['ST-07', 'ST-14'].includes(item.test) || (['ST-01', 'ST-02', 'ST-04', 'ST-06', 'ST-08', 'ST-10', 'ST-11', 'ST-13', 'ST-15', 'ST-16'].includes(item.test) && !cases.length))) item.acceptanceResult = 'Pending';
    if (cases.length) item.tester = 'HTTP + Chrome/Firefox';
  }
  const report = { targetKind: referenceStub ? 'TEST TOOL REFERENCE STUB — NOT KTS' : 'KTS', runId, database, api: base, results, browser: browserResult, manualAcceptance: 'Pending; see system test checklist', testData: label };
  await writeFile(path.join(dir, 'results.json'), JSON.stringify(report, null, 2));
  const quote = value => `"${String(value ?? '').replaceAll('"', '""')}"`;
  const rows = [['Test', 'Date', 'Tester', 'Result', 'Defect IDs', 'Notes'], ...results.map(item => [item.test, item.date.slice(0, 10), item.tester, item.result, item.defectIds.join(';'), item.notes])];
  await writeFile(path.join(dir, 'results.csv'), rows.map(row => row.map(quote).join(',')).join('\n') + '\n');
  const acceptance = [rows[0], ...results.map(item => [item.test, item.date.slice(0, 10), item.tester, item.acceptanceResult, item.defectIds.join(';'), item.notes + (item.acceptanceResult === 'Pending' ? ' Required manual/physical-phone or browser acceptance remains pending.' : '')])];
  await writeFile(path.join(dir, 'acceptance.csv'), acceptance.map(row => row.map(quote).join(',')).join('\n') + '\n');
  console.log(`Results: ${path.relative(root, dir)}`);
}

try {
  if (!external) {
    if (!process.env.MONGO_URI) throw new Error('Configure MONGO_URI locally before running isolated system tests.');
    await provision();
    await start();
  } else {
    const health = await request('GET', '/health');
    assert.equal(health.data?.testDatabase, database, 'Refusing an unverified/shared database target');
    referenceStub = health.data.referenceStub === true;
    admin.username = process.env.KTS_SYSTEM_ADMIN_USER;
    admin.password = process.env.KTS_SYSTEM_ADMIN_PASSWORD;
  }
  await login(admin); people.admin = admin;
  for (const role of ['public', 'ranger']) {
    const person = { username: `systest_${role}_${runId}`, password: randomBytes(24).toString('hex') };
    const created = await checked('POST', '/users', { ...person, name: `${label} ${role}`, email: `${person.username}@example.com`, role }, admin, 201);
    person.id = identity(created); await login(person); people[role] = person;
  }
  if (!external) {
    const seed = command('scripts/seed-trails.js');
    assert.equal((await once(seed, 'exit'))[0], 0, 'Test database trail seed failed');
  }
  await run('ST-01', async out => {
    const route = await trail('registration');
    const day = future(19);
    const registration = await checked('POST', '/hike-registrations', { trailId: route._id, hikeDate: day }, people.public, 201);
    assert.equal(registration.status, 'planned');
    const other = await checked('POST', '/hike-registrations', { trailId: route._id, hikeDate: future(20) }, people.public, 201);
    const list = await checked('GET', `/hike-registrations?date=${day}`, undefined, people.ranger);
    assert.ok(list.some(item => item._id === registration._id));
    assert.ok(list.every(item => item.hikeDate.slice(0, 10) === day));
    await checked('POST', '/hike-registrations', { trailId: route._id, hikeDate: day }, people.public, 409);
    await checked('POST', '/hike-registrations', { trailId: '000000000000000000000000', hikeDate: day }, people.public, 404);
    const read = await checked('GET', `/hike-registrations/${registration._id}`, undefined, people.public);
    assert.equal(read._id, registration._id);
    const update = await checked('PUT', `/hike-registrations/${registration._id}`, { notes: 'Changed', groupSize: 3 }, people.public);
    assert.equal(update.notes, 'Changed'); assert.equal(update.groupSize, 3);
    await checked('PUT', `/hike-registrations/${registration._id}`, { hikeDate: future(20) }, people.public, 409);
    await checked('PUT', `/hike-registrations/${registration._id}`, { groupSize: 0 }, people.public, 400);
    await checked('DELETE', `/hike-registrations/${registration._id}`, undefined, people.public);
    await checked('DELETE', `/hike-registrations/${other._id}`, undefined, people.public);
    out.notes = 'Create, date filtering, read/edit, duplicate and invalid update rejection, and cancellation passed.';
  });
  await run('ST-02', async out => {
    const route = await trail('CRUD');
    await checked('PUT', `/trails/${route._id}`, { condition: 'Ice above 4,600 m', status: 'restricted', conditionChanged: true }, people.ranger);
    for (let i = 0; i < 2; i++) {
      const routes = await checked('GET', '/trails');
      assert.equal(routes.find(item => item._id === route._id).condition, 'Ice above 4,600 m');
    }
    await checked('PUT', `/trails/${route._id}`, { status: 'flooded' }, people.ranger, 400);
    await checked('POST', '/trails', {}, people.ranger, 400);
    await checked('DELETE', `/trails/${route._id}`, undefined, people.ranger);
    assert.ok(!(await checked('GET', '/trails')).some(item => item._id === route._id));
    const seeded = (await checked('GET', '/trails')).filter(item => !item.name.startsWith('SYSTEST'));
    out.checks.push('Trail CRUD, two visitor reads and validation passed');
    if (seeded.length !== 12) out.defectIds = ['D-02'];
    assert.equal(seeded.length, 12, `Canonical seed has ${seeded.length} trails; requirement expects 12`);
  });
  await run('ST-03', async () => {
    const route = await trail('permissions');
    for (const [person, status] of [[undefined, 401], [people.public, 403]]) {
      await checked('POST', '/trails', { name: `${label} forbidden` }, person, status);
      await checked('PUT', `/trails/${route._id}`, { status: 'closed' }, person, status);
      await checked('DELETE', `/trails/${route._id}`, undefined, person, status);
      await checked('GET', '/trails', undefined, person);
    }
    await checked('PUT', `/trails/${route._id}`, { condition: 'Ranger update' }, people.ranger);
    await checked('DELETE', `/trails/${route._id}`, undefined, people.ranger);
    await checked('GET', '/users', undefined, people.ranger, 403);
    await checked('GET', '/users', undefined, admin);
  });
  await run('ST-04', async out => {
    const before = await checked('GET', '/broadcasts', undefined, people.public);
    const warning = await event('warning', 'Flash flood at Barranco');
    const started = Date.now();
    let broadcasts;
    do { broadcasts = await checked('GET', '/broadcasts', undefined, people.public); if (broadcasts.some(item => item.eventId?._id === warning._id)) break; await sleep(100); } while (Date.now() - started < 5000);
    assert.ok(broadcasts.some(item => item.eventId?._id === warning._id), 'Warning not available within five seconds');
    const information = await event('information', 'Ranger talk');
    await sleep(1000);
    broadcasts = await checked('GET', '/broadcasts', undefined, people.public);
    assert.ok(!broadcasts.some(item => item.eventId?._id === information._id));
    assert.equal(broadcasts.length, before.length + 1);
    out.notes = 'Real API warning/information behavior passed; browser delivery timing is tested separately.';
  });
  await run('ST-05', async out => { out.result = 'Not Run'; out.notes = 'Offline queue persistence and automatic reconnect sync require the browser checks.'; });
  await run('ST-06', async () => {
    const item = await event('warning', 'Mweka trail closed', { startDate: future(1), endDate: future(2), category: 'trail' });
    assert.equal((await checked('GET', `/events/${item._id}`)).location, 'Moshi');
    assert.ok((await checked('GET', '/events')).some(value => value._id === item._id));
    assert.ok((await checked('GET', '/events?type=warning')).every(value => value.type === 'warning'));
    await checked('POST', '/events', { title: 'Invalid', type: 'bad' }, people.ranger, 400);
    const updated = await checked('PUT', `/events/${item._id}`, { location: 'Mweka Gate' }, people.ranger);
    assert.equal(updated.location, 'Mweka Gate');
    await checked('DELETE', `/events/${item._id}`, undefined, people.ranger);
    await checked('GET', `/events/${item._id}`, undefined, undefined, 404);
  });
  await run('ST-07', async out => {
    const a = await trail('concurrent A'); const b = await trail('concurrent B');
    await Promise.all([checked('PUT', `/trails/${a._id}`, { condition: 'Update A' }, people.ranger), checked('PUT', `/trails/${b._id}`, { condition: 'Update B' }, people.ranger)]);
    const list = await checked('GET', '/trails');
    assert.equal(list.find(item => item._id === a._id).condition, 'Update A');
    assert.equal(list.find(item => item._id === b._id).condition, 'Update B');
    out.notes = 'Concurrent updates persisted; actual phone/workstation acceptance remains pending.';
  });
  await run('ST-08', async out => {
    const item = await checked('POST', '/weather-readings', { location: `${label} Uhuru sample`, temperature: 18 }, people.ranger, 201);
    assert.ok((await checked('GET', '/weather-readings')).some(value => value._id === item._id && value.temperature === 18));
    await checked('POST', '/weather-readings', { location: `${label} invalid` }, people.ranger, 400);
    out.notes = 'Real database weather save/read/validation passed; live Open-Meteo comparison is separate.';
  });
  await run('ST-09', async () => {
    for (const [index, change, minutes, expected] of [[1, 16, 10, true], [2, -16, 10, true], [3, 15, 10, true], [4, 14, 10, false], [5, 20, 20, false]]) {
      const location = `${label} boundary ${index}`;
      const now = Date.now();
      await checked('POST', '/weather-readings', { location, temperature: 40, timestamp: new Date(now - minutes * 60000) }, people.ranger, 201);
      await checked('POST', '/weather-readings', { location, temperature: 40 + change, timestamp: new Date(now) }, people.ranger, 201);
      const events = (await checked('GET', '/events?type=warning')).filter(item => item.location === location);
      assert.equal(events.length, expected ? 1 : 0, `Boundary ${index}: wrong event count`);
      const messages = await checked('GET', '/broadcasts', undefined, people.public);
      assert.equal(messages.some(item => item.eventId?.location === location), expected, `Boundary ${index}: wrong broadcast result`);
    }
  });
  await run('ST-10', async () => {
    const visitor = { username: `systest_online_${runId}`, password: randomBytes(24).toString('hex') };
    const account = await checked('POST', '/users', { ...visitor, name: `${label} online visitor`, email: `${visitor.username}@example.com`, role: 'public' }, admin, 201);
    await login(visitor);
    const online = await checked('GET', '/auth/active-users', undefined, people.ranger);
    assert.ok(online.some(user => user.id === identity(account)));
    assert.ok(online.some(user => user.id === people.ranger.id));
    await checked('GET', '/auth/active-users', undefined, visitor, 403);
    await checked('GET', '/auth/active-users', undefined, undefined, 401);
    await checked('POST', '/auth/logout', undefined, visitor);
    assert.ok(!(await checked('GET', '/auth/active-users', undefined, people.ranger)).some(user => user.id === identity(account)));
    assert.equal((await checked('GET', '/auth/me', undefined, visitor)).user, null);
  });
  await run('ST-11', async out => {
    const item = await event('information', 'Moshi cultural festival', { startDate: '2026-12-12T06:00:00Z', endDate: '2026-12-12T14:00:00Z', allDay: false });
    const events = await checked('GET', '/events?category=local_event');
    assert.ok(events.some(value => value._id === item._id)); assert.ok(events.every(value => value.category === 'local_event'));
    const saved = events.find(value => value._id === item._id);
    assert.equal(saved.startDate, '2026-12-12T06:00:00.000Z');
    assert.equal(saved.endDate, '2026-12-12T14:00:00.000Z');
    assert.equal(saved.allDay, false);
    await checked('PUT', `/events/${item._id}`, { endDate: '2026-12-12T05:00:00Z' }, people.ranger, 400);
    out.notes = 'Local-event filtering, time storage and invalid time-order rejection passed.';
  });
  await run('ST-12', async out => { out.notes = 'Planner is a browser feature; actual UI checked in browser run, not declared passed by HTTP.'; out.result = 'Not Run'; });
  await run('ST-13', async () => {
    const ids = [];
    for (const data of [{ name: `${label} Horombo Hut toilets`, type: 'other', status: 'under_maintenance' }, { name: `${label} Shira Ranger Station`, type: 'ranger_station', status: 'open' }]) {
      const item = await checked('POST', '/facilities', { ...data, location: 'Park test area' }, people.ranger, 201); ids.push(item._id);
      assert.equal((await checked('GET', `/facilities/${item._id}`)).status, data.status);
    }
    assert.ok((await checked('GET', '/facilities?type=ranger_station')).every(item => item.type === 'ranger_station'));
    await checked('POST', '/facilities', { name: `${label} invalid`, type: 'bad', location: 'Park' }, people.ranger, 400);
    assert.equal((await checked('PUT', `/facilities/${ids[0]}`, { status: 'open' }, people.ranger)).status, 'open');
    for (const id of ids) await checked('DELETE', `/facilities/${id}`, undefined, people.ranger);
  });
  await run('ST-14', async out => {
    const user = { ...people.ranger }; await login(user);
    assert.equal((await checked('GET', '/auth/me', undefined, user)).user.role, 'ranger');
    const bad = await request('POST', '/auth/login', { identifier: user.username, password: 'incorrect-password' });
    assert.equal(bad.status, 401); assert.ok(!JSON.stringify(bad.data).includes('passwordHash'));
    const logout = await request('POST', '/auth/logout', undefined, user);
    assert.equal(logout.status, 200); assert.ok(logout.cookies.includes('kts_session='));
    out.notes = 'Real login, wrong password, hash filtering and logout passed; physical-phone check pending.';
  });
  await run('ST-15', async out => { out.result = 'Not Run'; out.notes = 'Navigation must be checked through real browsers; see browser results.'; });
  await run('ST-16', async out => {
    await checked('GET', '/health');
    assert.equal((await request('POST', '/trails', '{bad', people.ranger, true)).status, 400);
    await checked('GET', '/events/bad-id', undefined, undefined, 400);
    await checked('GET', '/no-such-api', undefined, undefined, 404);
    await checked('GET', '/health');
    const counts = async () => Promise.all(['/trails', '/events', '/hike-registrations'].map(async resource => (await checked('GET', resource, undefined, people.ranger)).length));
    const before = await counts();
    if (external) { out.notes = 'Malformed input/ID/unknown route and health passed; external-server restart not controlled.'; out.result = 'Not Run'; return; }
    const started = Date.now(); await stop(); await start();
    assert.deepEqual(await counts(), before);
    out.notes = `Malformed requests survived; restart recovered in ${Date.now() - started}ms with unchanged record counts.`;
  });
  await run('ST-17', async out => { out.result = 'Not Scored'; out.notes = 'Camera and mobile spot check; physical phone pending, not an Increment 1/2 failure.'; });

  if (process.argv.includes('--browser')) {
    let controlUrl = '';
    if (!external) {
      control = createServer(async (req, res) => {
        if (req.headers.authorization !== `Bearer ${controlToken}`) { res.writeHead(403); res.end(); return; }
        try {
          if (req.url === '/stop' && req.method === 'POST') await stop();
          else if (req.url === '/start' && req.method === 'POST') await start();
          else { res.writeHead(404); res.end(); return; }
          res.writeHead(200); res.end('ok');
        } catch { res.writeHead(500); res.end('Test process control failed'); }
      });
      await new Promise(resolve => control.listen(0, '127.0.0.1', resolve));
      controlUrl = `http://127.0.0.1:${control.address().port}`;
    }
    const browser = spawn(process.platform === 'win32' ? 'npm.cmd' : 'npm', ['test', '--prefix', 'client', '--', '--config', 'playwright.system.config.js'], {
      cwd: root, env: { ...process.env, KTS_SYSTEM_API: base, KTS_SYSTEM_CONTROL: controlUrl, KTS_SYSTEM_CONTROL_TOKEN: controlToken, KTS_SYSTEM_DB: database, KTS_SYSTEM_RUN: runId,
        KTS_SYSTEM_ADMIN_USER: admin.username, KTS_SYSTEM_ADMIN_PASSWORD: admin.password,
        KTS_SYSTEM_RANGER_USER: people.ranger.username, KTS_SYSTEM_RANGER_PASSWORD: people.ranger.password,
        KTS_SYSTEM_ONLY: selected.join(','), KTS_SYSTEM_PUBLIC_USER: people.public.username, KTS_SYSTEM_PUBLIC_PASSWORD: people.public.password,
      }, stdio: 'inherit',
    });
    browserResult = { exitCode: (await once(browser, 'exit'))[0], cases: [] };
    const report = JSON.parse(await readFile(path.join(root, 'test-results', 'system', runId, 'browser.json'), 'utf8'));
    function collect(suites) {
      for (const suite of suites || []) {
        for (const spec of suite.specs || []) {
          for (const item of spec.tests || []) browserResult.cases.push({
            test: spec.title.match(/^ST-\d+/)?.[0], title: spec.title,
            browser: item.projectName, result: item.results.at(-1)?.status || 'not run',
          });
        }
        collect(suite.suites);
      }
    }
    collect(report.suites);
    for (const entry of results) {
      const cases = browserResult.cases.filter(item => item.test === entry.test && item.result !== 'skipped');
      const failed = cases.some(item => item.result !== 'passed');
      if (failed && entry.result !== 'Not Scored') {
        entry.result = 'Fail'; entry.notes += ' Real browser checks failed; see browser.json.';
      } else if (cases.length && entry.result === 'Not Run' && !failed) {
        entry.result = 'Pass'; entry.notes = 'Real Chrome and Firefox browser checks passed.';
      } else if (cases.length) entry.notes += ' Browser results recorded separately.';
    }
  }
  if (process.argv.includes('--smoke')) {
    const smoke = command('scripts/smoke-test.js', { ...env, KTS_API_URL: base, KTS_SMOKE_USER: admin.username, KTS_SMOKE_PASSWORD: admin.password });
    const code = (await once(smoke, 'exit'))[0];
    results.push({ test: 'Smoke', date: new Date().toISOString(), tester: 'Automated HTTP', result: code === 0 ? 'Pass' : 'Fail', defectIds: [], notes: 'Existing 14 POST/GET checks against isolated database.' });
  }
  await save();
  process.exitCode = results.some(item => item.result === 'Fail') || (browserResult && browserResult.exitCode !== 0) ? 1 : 0;
} catch (error) {
  const failedCheck = error.code === 'ERR_ASSERTION' && !/database/i.test(error.message);
  results.push({ test: 'Environment', date: new Date().toISOString(), tester: 'System runner', result: failedCheck ? 'Fail' : 'Blocked', defectIds: [], notes: error.code === 'ERR_ASSERTION' ? error.message : `Test environment unavailable (${error.name}). Check local configuration; no shared database was targeted.` });
  await save(); process.exitCode = failedCheck ? 1 : 2;
} finally { await stop(); if (control) await new Promise(resolve => control.close(resolve)); }
