import { test, expect, chromium, firefox } from '@playwright/test';
import { randomUUID } from 'node:crypto';

const api = process.env.KTS_SYSTEM_API;
const runId = process.env.KTS_SYSTEM_RUN;
const selected = process.env.KTS_SYSTEM_ONLY?.split(',');
const title = text => `SYSTEST ${runId} ${text} ${randomUUID().slice(0, 6)}`;
const future = days => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const credentials = role => ({ identifier: process.env[`KTS_SYSTEM_${role.toUpperCase()}_USER`], password: process.env[`KTS_SYSTEM_${role.toUpperCase()}_PASSWORD`] });
function choose(id) { test.skip(selected && !selected.includes(id), 'Not selected'); }
async function signIn(page, role) {
  await page.goto('/login');
  const actor = typeof role === 'string' ? credentials(role) : role;
  await page.getByLabel('Username or email').fill(actor.identifier);
  await page.getByLabel('Password', { exact: true }).fill(actor.password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible();
}
async function admin(request) {
  const response = await request.post(`${api}/auth/login`, { data: credentials('admin') });
  expect(response.status()).toBe(200);
}
async function makeTrail(request, name) {
  const response = await request.post(`${api}/trails`, { data: { name, distance: 12, difficulty: 'Moderate', condition: 'Dry', status: 'open' } });
  expect(response.status()).toBe(201);
  return response.json();
}

test.beforeEach(async ({ request }) => {
  const health = await request.get(`${api}/health`);
  expect((await health.json()).testDatabase).toBe(process.env.KTS_SYSTEM_DB);
});

test('ST-01 registration and ranger date-filtered trekker list use real records', async ({ page, request, browser }) => {
  choose('ST-01');
  await admin(request);
  const route = await makeTrail(request, title('registered hike'));
  await signIn(page, 'public');
  await page.goto(`/plan?trail=${route._id}`);
  await page.getByLabel('Start date', { exact: true }).fill(future(19));
  await page.getByRole('button', { name: 'Register for this hike' }).click();
  await expect(page.getByText('You are registered', { exact: true })).toBeVisible();
  await page.goto('/hike-registrations');
  await page.getByRole('row').filter({ hasText: route.name }).getByRole('button', { name: 'View / edit' }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Hike date').fill(future(20));
  await modal.getByLabel('Number of hikers').fill('4');
  await modal.getByLabel('Notes for the rangers').fill('Updated registration');
  await modal.getByRole('button', { name: 'Save Changes' }).click();
  await expect(modal).not.toBeVisible();
  const context = await browser.newContext();
  try {
    const ranger = await context.newPage();
    await signIn(ranger, 'ranger');
    await ranger.goto('/hike-registrations');
    await ranger.getByLabel('Show one day').fill(future(20));
    await expect(ranger.getByRole('row').filter({ hasText: route.name })).toContainText('Updated registration');
  } finally { await context.close(); }
});

test('ST-05 offline trail changes survive reload and sync automatically within 30 seconds', async ({ page, request, context, browser }) => {
  choose('ST-05');
  await admin(request);
  const route = await makeTrail(request, title('offline trail'));
  await signIn(page, 'ranger');
  await page.goto('/trails');
  const card = page.getByRole('article').filter({ hasText: route.name });
  await card.getByRole('button', { name: 'Edit', exact: true }).click();
  await context.setOffline(true);
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Current condition').fill('Snow on summit route');
  await modal.getByRole('button', { name: 'Save Changes' }).click();
  await expect(modal).not.toBeVisible();
  await expect(page.getByRole('status', { name: 'Saved trail updates' })).toBeVisible();
  const savedCondition = async () => {
    const response = await request.get(`${api}/trails`);
    expect(response.status()).toBe(200);
    const stored = (await response.json()).find(item => item._id === route._id);
    expect(stored).toBeDefined();
    return stored.condition;
  };
  expect(await savedCondition()).toBe('Dry');
  const path = `**/api/trails/${route._id}`;
  await page.route(path, route => route.request().method() === 'PUT' ? route.abort() : route.continue());
  const started = Date.now();
  await context.setOffline(false);
  await page.reload();
  await expect(page.getByRole('status', { name: 'Saved trail updates' })).toBeVisible();
  expect(await page.evaluate(() => Object.keys(localStorage).filter(key => key.startsWith('kts:trail-updates:')).some(key => JSON.parse(localStorage.getItem(key)).length === 1))).toBe(true);
  await page.unroute(path);
  await expect(page.getByRole('status').filter({ hasText: 'saved offline update synced' })).toBeVisible({ timeout: Math.max(1, 30000 - (Date.now() - started)) });
  expect(Date.now() - started).toBeLessThanOrEqual(30000);
  expect(await savedCondition()).toBe('Snow on summit route');
  const visitor = await browser.newContext();
  try {
    const publicPage = await visitor.newPage();
    await publicPage.goto('http://127.0.0.1:5176/trails');
    await expect(publicPage.getByRole('article').filter({ hasText: route.name })).toContainText('Snow on summit route');
  } finally { await visitor.close(); }
});

test('ST-10 ranger sees logged-in accounts and public logout removes the account', async ({ page, browser, request }) => {
  choose('ST-10');
  await admin(request);
  const account = { identifier: `online_${runId}_${randomUUID().slice(0, 4)}`, password: randomUUID() };
  expect((await request.post(`${api}/users`, { data: { username: account.identifier, password: account.password, email: `${account.identifier}@example.com`, name: title('online visitor'), role: 'public' } })).status()).toBe(201);
  const visitor = await browser.newContext();
  try {
    const publicPage = await visitor.newPage({ baseURL: 'http://127.0.0.1:5176' });
    await signIn(publicPage, account);
    await signIn(page, 'ranger');
    await page.getByRole('link', { name: 'Active users', exact: true }).click();
    const row = page.getByRole('row').filter({ hasText: account.identifier });
    await expect(row).toBeVisible();
    await expect(page.getByRole('row').filter({ hasText: credentials('ranger').identifier })).toBeVisible();
    await publicPage.getByRole('button', { name: 'Log out', exact: true }).click();
    await expect(publicPage.getByRole('link', { name: 'Login', exact: true })).toBeVisible();
    await expect(row).toHaveCount(0, { timeout: 10000 });
  } finally { await visitor.close(); }
});

test('ST-11 ranger enters EAT event times and visitors see the local event and hours', async ({ page, browser }) => {
  choose('ST-11');
  await signIn(page, 'ranger');
  await page.goto('/events');
  await page.getByRole('button', { name: 'Add Event', exact: true }).click();
  const modal = page.getByRole('dialog');
  const name = title('Moshi cultural festival');
  await modal.getByLabel('Event title (required)').fill(name);
  await modal.getByLabel('Location', { exact: true }).fill('Moshi');
  await modal.getByLabel('Start date').fill('2026-12-12');
  await modal.getByLabel('End date').fill('2026-12-12');
  await modal.getByLabel('Start time (EAT)').fill('09:00');
  await modal.getByLabel('End time (EAT)').fill('17:00');
  await modal.getByRole('button', { name: 'Add Event', exact: true }).click();
  await expect(modal).not.toBeVisible();
  await page.getByRole('article').filter({ hasText: name }).getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(modal.getByLabel('Start time (EAT)')).toHaveValue('09:00');
  await expect(modal.getByLabel('End time (EAT)')).toHaveValue('17:00');
  await modal.getByRole('button', { name: 'Save Changes' }).click();
  await expect(modal).not.toBeVisible();
  const visitor = await browser.newContext();
  try {
    const publicPage = await visitor.newPage();
    await publicPage.goto('http://127.0.0.1:5176/events');
    await publicPage.locator('select[name="categoryFilter"]').selectOption('local_event');
    const card = publicPage.getByRole('article').filter({ hasText: name });
    await expect(card).toContainText('09:00');
    await expect(card).toContainText('17:00');
    await expect(card).toContainText('EAT');
    await expect(card).toContainText('Moshi');
    await expect(card).toContainText('12 Dec 2026');
  } finally { await visitor.close(); }
});

test('ST-02 visitor sees ranger UI updates from the other browser with no write controls', async ({ page, request, browserName }) => {
  choose('ST-02');
  await admin(request);
  const route = await makeTrail(request, title('shared trail'));
  await page.goto('/trails');
  const card = page.getByRole('article').filter({ hasText: route.name });
  await expect(card).toBeVisible();
  await expect(page.getByRole('button', { name: 'Add Trail', exact: true })).toHaveCount(0);
  const otherBrowser = browserName === 'firefox' ? await chromium.launch({ channel: 'chrome' }) : await firefox.launch({ channel: undefined });
  try {
    const ranger = await otherBrowser.newPage({ baseURL: 'http://127.0.0.1:5176' });
    await signIn(ranger, 'ranger');
    await ranger.goto('/trails');
    await ranger.getByRole('article').filter({ hasText: route.name }).getByRole('button', { name: 'Edit', exact: true }).click();
    const modal = ranger.getByRole('dialog');
    await modal.getByLabel('Current condition').fill('Ice above 4,600 m');
    await modal.locator('select[name="status"]').selectOption('restricted');
    await modal.getByRole('button', { name: 'Save Changes' }).click();
    await expect(modal).not.toBeVisible();
    await page.reload();
    await expect(card).toContainText('Ice above 4,600 m');
    await expect(card).toContainText('restricted');
    await expect(card.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  } finally { await otherBrowser.close(); }
});

test('ST-03 public roles have no park-record write controls', async ({ page }) => {
  choose('ST-03');
  await signIn(page, 'public');
  for (const [path, add] of [['/trails', 'Add Trail'], ['/events', 'Add Event'], ['/facilities', 'Add Facility']]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(page.getByRole('button', { name: add, exact: true })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit', exact: true })).toHaveCount(0);
  }
});

test('ST-04 ranger UI warnings reach the other browser within five seconds; information does not', async ({ page, browserName }) => {
  choose('ST-04');
  await signIn(page, 'public');
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Alerts', exact: true })).toBeVisible();
  const otherBrowser = browserName === 'firefox' ? await chromium.launch({ channel: 'chrome' }) : await firefox.launch({ channel: undefined });
  try {
    const ranger = await otherBrowser.newPage({ baseURL: 'http://127.0.0.1:5176' });
    await signIn(ranger, 'ranger');
    await ranger.goto('/events');
    await ranger.getByRole('button', { name: 'Add Event', exact: true }).click();
    const modal = ranger.getByRole('dialog');
    const name = title('Flash flood at Barranco');
    await modal.getByLabel('Event title (required)').fill(name);
    await modal.locator('select[name="type"]').selectOption('warning');
    await modal.getByLabel('Location', { exact: true }).fill('Barranco');
    const started = Date.now();
    await modal.getByRole('button', { name: 'Add Event', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: name })).toBeVisible({ timeout: Math.max(1, 5000 - (Date.now() - started)) });
    expect(Date.now() - started).toBeLessThanOrEqual(5000);
    await expect(modal).not.toBeVisible();
    await ranger.getByRole('button', { name: 'Add Event', exact: true }).click();
    const information = title('Ranger talk');
    await modal.getByLabel('Event title (required)').fill(information);
    await modal.getByRole('button', { name: 'Add Event', exact: true }).click();
    await expect(modal).not.toBeVisible();
    await page.waitForTimeout(5500);
    await expect(page.getByRole('alert').filter({ hasText: information })).toHaveCount(0);
  } finally { await otherBrowser.close(); }
});

test('ST-06 park events show real type, place and dates', async ({ page, request }) => {
  choose('ST-06');
  await admin(request);
  const name = title('Mweka trail closed');
  expect((await request.post(`${api}/events`, { data: { title: name, type: 'warning', category: 'trail', location: 'Mweka Gate', startDate: future(1), endDate: future(2) } })).status()).toBe(201);
  await page.goto('/events');
  const card = page.getByRole('article').filter({ hasText: name });
  await expect(card).toContainText('Warning');
  await expect(card).toContainText('Mweka Gate');
  await expect(card.locator('.trail-meta')).toContainText(String(new Date(future(1)).getUTCFullYear()));
});

test('ST-08 Weather shows live provider data and a clear unavailable message', async ({ page }) => {
  choose('ST-08');
  const responsePromise = page.waitForResponse(response => response.url().includes('api.open-meteo.com') && response.url().includes('latitude=-3.07583') && response.url().includes('current='));
  await page.goto('/weather');
  const response = await responsePromise;
  expect(response.ok(), 'Live Open-Meteo request failed; live comparison is not verified').toBe(true);
  const raw = await response.json();
  const section = page.locator('.wx-summit');
  await expect(section.locator('.wx-temp')).toHaveText(`${Math.round(raw.current.temperature_2m)}°F`);
  await expect(section).toContainText('Feels like');
  await expect(section).toContainText('mph');
  await expect(section).toContainText('%');
  await expect(section).toContainText('EAT');
  await page.route('https://api.open-meteo.com/**', route => route.abort());
  await page.reload();
  await expect(page.locator('.wx-summit')).toContainText('Weather unavailable. Please try again later.');
});

test('ST-12 real planner includes trail, date-relevant events and day-14 weather', async ({ page, request }) => {
  choose('ST-12');
  await admin(request);
  const route = await makeTrail(request, title('planner trail'));
  const name = title('day 14 event');
  expect((await request.post(`${api}/events`, { data: { title: name, type: 'information', category: 'local_event', startDate: future(14), endDate: future(14) } })).status()).toBe(201);
  await page.goto(`/plan?trail=${route._id}`);
  await page.getByLabel('Start date', { exact: true }).fill(future(14));
  const summary = page.getByRole('complementary', { name: 'Trip summary' });
  await expect(summary).toContainText('12 km');
  await expect(summary).toContainText('Moderate');
  await expect(summary).toContainText('Dry');
  await expect(summary).toContainText(name);
  await expect(summary.locator('.plan-forecast').first()).toContainText('°F', { timeout: 20000 });
  await page.route('**/api/events', route => route.fulfill({ status: 500, json: { message: 'Events unavailable' } }));
  await page.reload();
  await page.getByLabel('Start date', { exact: true }).fill(future(14));
  await expect(summary).toContainText('Warning information is unavailable');
  await expect(summary).not.toContainText('No active warnings');
});

test('ST-13 facility maintenance updates are visible publicly', async ({ page, request }) => {
  choose('ST-13');
  await admin(request);
  const name = title('Horombo Hut toilets');
  const response = await request.post(`${api}/facilities`, { data: { name, type: 'other', status: 'under_maintenance', location: 'Horombo Hut' } });
  expect(response.status()).toBe(201);
  const facility = await response.json();
  await page.goto('/facilities');
  const card = page.getByRole('article').filter({ hasText: name });
  await expect(card).toContainText('Under maintenance');
  expect((await request.put(`${api}/facilities/${facility._id}`, { data: { status: 'open' } })).status()).toBe(200);
  await page.reload();
  await expect(card.locator('.trail-status')).toHaveText('Open');
});

test('ST-14 browser login, logout and wrong password use the real backend', async ({ page }) => {
  choose('ST-14');
  await signIn(page, 'ranger');
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page.getByRole('link', { name: 'Login', exact: true })).toBeVisible();
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(credentials('ranger').identifier);
  await page.getByLabel('Password', { exact: true }).fill('wrong-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Incorrect username/email or password');
});

test('ST-15 menu, highlighted page, unknown route and browser console', async ({ page }) => {
  choose('ST-15');
  const errors = [];
  const failedResources = [];
  page.on('response', response => { if (response.status() >= 400) failedResources.push(`${response.status()} ${response.url().split('?')[0]}`); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  await page.goto('/');
  for (const [name, path] of [['Home', '/'], ['Trails', '/trails'], ['Weather', '/weather'], ['Events', '/events'], ['Facilities', '/facilities'], ['Camera', '/camera'], ['Login', '/login']]) {
    const link = name === 'Login' ? page.getByRole('link', { name, exact: true }).first() : page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name, exact: true });
    await link.click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await expect(link).toHaveAttribute('aria-current', 'page');
  }
  await page.goto('/no-such-page');
  await expect(page.getByRole('heading', { name: 'Page Not Found' })).toBeVisible();
  expect(errors, `Browser errors; failed resources: ${failedResources.join(', ')}`).toEqual([]);
});

test('ST-17 non-scored mobile viewport camera and navigation spot check', async ({ page }) => {
  choose('ST-17');
  await page.setViewportSize({ width: 390, height: 844 });
  for (const path of ['/', '/trails', '/camera']) {
    await page.goto(path);
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await expect(page.getByRole('link', { name: 'Watch the live Kilimanjaro camera on EarthCam' })).toHaveAttribute('href', /earthcam/);
});

test('ST-16 backend outage is visible, retry recovers, and database records survive restart', async ({ page, request }) => {
  choose('ST-16');
  test.skip(!process.env.KTS_SYSTEM_CONTROL, 'External server cannot be stopped by this test');
  await admin(request);
  const counts = async () => Promise.all(['/trails', '/events', '/hike-registrations'].map(async path => {
    const response = await request.get(`${api}${path}`);
    expect(response.status()).toBe(200);
    return (await response.json()).length;
  }));
  const before = await counts();
  const control = async action => {
    const response = await request.post(`${process.env.KTS_SYSTEM_CONTROL}/${action}`, { headers: { Authorization: `Bearer ${process.env.KTS_SYSTEM_CONTROL_TOKEN}` } });
    expect(response.status()).toBe(200);
  };
  await control('stop');
  try {
    await page.goto('/trails');
    await expect(page.getByRole('alert').filter({ hasText: 'Unable to load trails' })).toBeVisible();
  } finally { await control('start'); }
  await page.getByRole('button', { name: 'Try Again', exact: true }).click();
  await expect(page.getByRole('article').first()).toBeVisible();
  expect(await counts()).toEqual(before);
});
