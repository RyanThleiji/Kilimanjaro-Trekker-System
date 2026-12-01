import { test as base, expect } from '@playwright/test';
import { mockSession } from './helpers.js';

// A day in the park (East Africa Time, UTC+3) a few days from now, as YYYY-MM-DD.
const inDays = n => new Date(Date.now() + 3 * 3600 * 1000 + n * 86400000).toISOString().slice(0, 10);

const TRAILS = [
  { _id: 'a'.repeat(24), name: 'Machame Route', status: 'open', duration: '6-7 days', distance: 62, difficulty: 'Challenging', startPoint: 'Machame Gate', condition: 'Muddy above the forest' },
  { _id: 'b'.repeat(24), name: 'Marangu Route', status: 'restricted' },
  { _id: 'c'.repeat(24), name: 'Umbwe Route', status: 'closed' },
];

// The API is faked, so no database is needed. The fake remembers registrations like the real server.
const test = base.extend({
  api: async ({ page }, use) => {
    const api = {
      events: [
        { _id: 'e1', title: 'Landslide on Machame', type: 'warning', category: 'trail', relatedTrailId: TRAILS[0]._id, startDate: `${inDays(1)}T00:00:00.000Z`, endDate: `${inDays(5)}T00:00:00.000Z`, description: 'Detour in place' },
        { _id: 'e2', title: 'Storm over Marangu', type: 'warning', category: 'weather', relatedTrailId: TRAILS[1]._id },
        { _id: 'e3', title: 'Old closure', type: 'warning', category: 'trail', startDate: `${inDays(-20)}T00:00:00.000Z`, endDate: `${inDays(-10)}T00:00:00.000Z` },
        { _id: 'e4', title: 'Harvest festival', type: 'information', category: 'local_event', location: 'Marangu Village', startDate: `${inDays(2)}T00:00:00.000Z`, endDate: `${inDays(3)}T00:00:00.000Z` },
      ],
      registrations: [],
      registerRequests: [],
      cancelRequests: [],
      registerFails: null, // { status, message }
      forecast: true,
    };
    await page.route('**/api/trails**', route => route.fulfill({ json: TRAILS }));
    await page.route('**/api/events**', route => route.fulfill({ json: api.events }));
    await page.route('**/api/hike-registrations**', async route => {
      const request = route.request();
      const method = request.method();
      if (method === 'GET') return route.fulfill({ json: api.registrations });
      if (method === 'POST') {
        if (api.registerFails) return route.fulfill({ status: api.registerFails.status, json: { message: api.registerFails.message } });
        const body = request.postDataJSON();
        api.registerRequests.push(body);
        const saved = {
          _id: `r${api.registrations.length + 1}`, hikeDate: `${body.hikeDate}T00:00:00.000Z`, groupSize: body.groupSize,
          notes: body.notes, status: 'planned', trail: TRAILS.find(trail => trail._id === body.trailId),
          trekker: { _id: 'u1', name: 'Test public', username: 'public', email: 'public@example.com' },
        };
        api.registrations.push(saved);
        return route.fulfill({ status: 201, json: saved });
      }
      const id = new URL(request.url()).pathname.split('/').at(-1);
      api.cancelRequests.push(id);
      return route.fulfill({ json: { _id: id, status: 'cancelled' } });
    });
    await page.route('https://api.open-meteo.com/**', route => {
      if (!api.forecast) return route.abort();
      const forecastDays = Number(new URL(route.request().url()).searchParams.get('forecast_days'));
      const time = Array.from({ length: 7 + forecastDays }, (_, i) => inDays(i - 7));
      const fill = value => time.map(() => value);
      return route.fulfill({ json: { daily: {
        time, weather_code: fill(61), temperature_2m_max: fill(70), temperature_2m_min: fill(50),
        precipitation_sum: fill(0.2), precipitation_probability_max: fill(40), wind_speed_10m_max: fill(12),
      }, hourly: {
        time: time.flatMap(date => Array.from({ length: 24 }, (_, h) => `${date}T${String(h).padStart(2, '0')}:00`)),
        temperature_2m: time.flatMap(() => Array.from({ length: 24 }, (_, h) => 40 + h)),
        apparent_temperature: time.flatMap(() => Array(24).fill(38)),
        relative_humidity_2m: time.flatMap(() => Array(24).fill(60)),
        precipitation_probability: time.flatMap(() => Array(24).fill(20)),
        precipitation: time.flatMap(() => Array(24).fill(0)),
        weather_code: time.flatMap(() => Array(24).fill(1)),
        wind_speed_10m: time.flatMap(() => Array(24).fill(5)),
      } } });
    });
    await use(api);
  },
});

const trailSelect = page => page.getByRole('combobox', { name: /^Trail/ });
const chooseTrail = (page, name) => trailSelect(page).selectOption({ label: name });

test('anyone can plan a trip: trail details, warnings for that trail and day, and the forecast', async ({ page, api }) => {
  await mockSession(page, 'visitor');
  await page.goto('/plan');
  await expect(page.getByText('Choose a trail to see its details')).toBeVisible();

  await chooseTrail(page, 'Machame Route');
  const summary = page.getByRole('complementary', { name: 'Trip summary' });
  await expect(summary.getByRole('heading', { name: 'Machame Route' })).toBeVisible();
  await expect(summary).toContainText('Estimated time: 6-7 days');
  await expect(summary).toContainText('62 km');
  await expect(summary).toContainText('Latest condition: Muddy above the forest');
  await expect(summary).toContainText('Pick a start date');

  await page.getByLabel('Start date').fill(inDays(2));
  await expect(summary.getByRole('alert')).toContainText('Landslide on Machame');
  await expect(summary).not.toContainText('Storm over Marangu'); // another trail's warning
  await expect(summary).not.toContainText('Old closure');         // already over
  await expect(summary).toContainText('Harvest festival');         // information on that day
  await expect(summary).toContainText('Base (Marangu Gate): 🌧️ Light rain, high 70°F / low 50°F, 40% chance of rain');
  await expect(summary).toContainText('Summit (Uhuru Peak)');

  await page.getByLabel('Start date').fill(inDays(7));
  await expect(summary).toContainText('No active warnings for this trail on that day.');

  await page.getByLabel('Start date').fill(inDays(40));
  await expect(summary).toContainText('No forecast yet for this date.');
});

test('a warning with no trail attached is shown for every trail, and restricted trails are flagged', async ({ page, api }) => {
  api.events = [{ _id: 'w', title: 'Park-wide fire ban', type: 'warning', category: 'emergency' }];
  await mockSession(page, 'visitor');
  await page.goto('/plan');
  await chooseTrail(page, 'Marangu Route (restricted)');
  await page.getByLabel('Start date').fill(inDays(3));
  const summary = page.getByRole('complementary', { name: 'Trip summary' });
  await expect(summary).toContainText('This trail is restricted');
  await expect(summary).toContainText('Park-wide fire ban');
});

test('closed trails cannot be chosen, and past dates are not offered', async ({ page, api }) => {
  await mockSession(page, 'visitor');
  await page.goto('/plan');
  await expect(page.getByRole('option', { name: 'Umbwe Route (closed)' })).toHaveAttribute('disabled', '');
  await expect(page.getByLabel('Start date')).toHaveAttribute('min', inDays(0));
});

test('the planner still works when the forecast is unavailable', async ({ page, api }) => {
  api.forecast = false;
  await mockSession(page, 'visitor');
  await page.goto('/plan');
  await chooseTrail(page, 'Machame Route');
  await page.getByLabel('Start date').fill(inDays(2));
  await expect(page.getByRole('complementary')).toContainText('Forecast unavailable right now.');
});

test('visitors are asked to log in instead of getting a Register button', async ({ page, api }) => {
  await mockSession(page, 'visitor');
  await page.goto('/plan');
  await expect(page.getByRole('button', { name: 'Register for this hike' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Log in or create an account' }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test('a logged-in read-only account can register, then sees the confirmation', async ({ page, api }) => {
  await mockSession(page, 'public');
  await page.goto('/plan');
  await chooseTrail(page, 'Machame Route');
  await page.getByLabel('Start date').fill(inDays(10));
  await page.getByLabel('Number of hikers').fill('3');
  await page.getByLabel('Notes for the rangers (optional)').fill('One vegetarian');
  await page.getByRole('button', { name: 'Register for this hike' }).click();

  await expect(page.getByRole('heading', { name: 'You are registered' })).toBeVisible();
  await expect(page.getByRole('status').filter({ hasText: 'Machame Route on' })).toContainText('3 hikers');
  expect(api.registerRequests).toEqual([{ trailId: TRAILS[0]._id, hikeDate: inDays(10), groupSize: 3, notes: 'One vegetarian' }]);

  await page.getByRole('link', { name: 'View my hikes' }).click();
  await expect(page).toHaveURL(/\/hike-registrations$/);
  await expect(page.getByRole('heading', { name: 'My hikes' })).toBeVisible();
  await expect(page.getByRole('row').filter({ hasText: 'Machame Route' })).toContainText('One vegetarian');
});

test('"Plan another trip" clears the form', async ({ page, api }) => {
  await mockSession(page, 'public');
  await page.goto('/plan');
  await chooseTrail(page, 'Machame Route');
  await page.getByLabel('Start date').fill(inDays(10));
  await page.getByRole('button', { name: 'Register for this hike' }).click();
  await page.getByRole('button', { name: 'Plan another trip' }).click();
  await expect(page.getByLabel('Start date')).toHaveValue('');
  await expect(trailSelect(page)).toHaveValue('');
});

test('a refused registration shows the server message and keeps what was typed', async ({ page, api }) => {
  api.registerFails = { status: 409, message: 'You are already registered for this trail on that day.' };
  await mockSession(page, 'public');
  await page.goto('/plan');
  await chooseTrail(page, 'Machame Route');
  await page.getByLabel('Start date').fill(inDays(10));
  await page.getByRole('button', { name: 'Register for this hike' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'already registered' })).toBeVisible();
  await expect(page.getByLabel('Start date')).toHaveValue(inDays(10));
  await expect(page.getByRole('button', { name: 'Register for this hike' })).toBeEnabled();
});

test('the top menu stays short: Plan a Trip and My Hikes are tabs under Trails', async ({ page, api }) => {
  await mockSession(page, 'visitor');
  await page.goto('/trails');
  const menu = page.getByRole('navigation', { name: 'Main navigation' });
  await expect(menu.getByRole('link', { name: 'Plan a Trip' })).toHaveCount(0);
  await expect(menu.getByRole('link', { name: /My Hikes|Registrations/ })).toHaveCount(0);

  const tabs = page.getByRole('navigation', { name: 'Trails section' });
  await expect(tabs.getByRole('link', { name: 'Trail routes' })).toHaveClass(/active/);
  await expect(tabs.getByRole('link', { name: 'My Hikes' })).toHaveCount(0); // not logged in
  await tabs.getByRole('link', { name: 'Plan a Trip' }).click();
  await expect(page).toHaveURL(/\/plan$/);
  await expect(page.getByRole('heading', { name: 'Plan a trip.' })).toBeVisible();
  // Trails stays lit in the main menu, and the tab shows where you are
  await expect(menu.getByRole('link', { name: 'Trails' })).toHaveClass(/active/);
  await expect(tabs.getByRole('link', { name: 'Plan a Trip' })).toHaveClass(/active/);
  await tabs.getByRole('link', { name: 'Trail routes' }).click();
  await expect(page).toHaveURL(/\/trails$/);
});

test('a logged-in trekker gets a My Hikes tab, and it opens their hikes', async ({ page, api }) => {
  await mockSession(page, 'public');
  await page.goto('/trails');
  const tabs = page.getByRole('navigation', { name: 'Trails section' });
  await tabs.getByRole('link', { name: 'My Hikes' }).click();
  await expect(page).toHaveURL(/\/hike-registrations$/);
  await expect(page.getByRole('heading', { name: 'My hikes' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Trails' })).toHaveClass(/active/);
  await expect(page.getByRole('navigation', { name: 'Trails section' }).getByRole('link', { name: 'My Hikes' })).toHaveClass(/active/);
});

test('staff get a Registrations tab instead', async ({ page, api }) => {
  await mockSession(page, 'ranger');
  await page.goto('/plan');
  const tabs = page.getByRole('navigation', { name: 'Trails section' });
  await expect(tabs.getByRole('link', { name: 'Registrations' })).toBeVisible();
  await expect(tabs.getByRole('link', { name: 'My Hikes' })).toHaveCount(0);
});

const registration = (id, day, trail, name, groupSize, status = 'planned', notes = '') => ({
  _id: id, hikeDate: `${day}T00:00:00.000Z`, groupSize, notes, status,
  trail: { _id: trail._id, name: trail.name },
  trekker: { _id: `t-${id}`, name, username: name.toLowerCase().replace(' ', '.'), email: `${name.split(' ')[0].toLowerCase()}@example.com` },
});

test('hike registrations asks visitors to log in', async ({ page, api }) => {
  await mockSession(page, 'visitor');
  await page.goto('/hike-registrations');
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(0);
});

test('trekkers see their hikes by day and can cancel one', async ({ page, api }) => {
  api.registrations = [
    registration('r1', '2030-06-10', TRAILS[0], 'Test public', 2, 'planned', 'Window seat please'),
    registration('r2', '2030-06-12', TRAILS[1], 'Test public', 1),
    registration('r3', '2030-06-08', TRAILS[0], 'Test public', 4, 'cancelled'),
  ];
  await mockSession(page, 'public');
  await page.goto('/hike-registrations');
  await expect(page.getByRole('heading', { name: 'My hikes' })).toBeVisible();
  await expect(page.getByRole('columnheader', { name: 'Trekker' })).toHaveCount(0); // it is you
  const days = page.getByRole('heading', { level: 2 });
  await expect(days).toHaveText(['Mon 10 Jun 2030', 'Wed 12 Jun 2030']); // cancelled day hidden, sorted by date

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('row').filter({ hasText: 'Marangu Route' }).getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Registration cancelled.' })).toBeVisible();
  expect(api.cancelRequests).toEqual(['r2']);
  await expect(days).toHaveText(['Mon 10 Jun 2030']);

  await page.getByLabel('Show cancelled').check();
  await expect(days).toHaveText(['Sat 8 Jun 2030', 'Mon 10 Jun 2030', 'Wed 12 Jun 2030']);
  await expect(page.getByRole('row').filter({ hasText: 'Cancelled' })).toHaveCount(2);
});

test('rangers, staff and guide leads see every trekker, with totals for each day and a day filter', async ({ page, api }) => {
  api.registrations = [
    registration('r1', '2030-06-10', TRAILS[0], 'Amina Mushi', 2, 'planned', 'Asthma'),
    registration('r2', '2030-06-10', TRAILS[1], 'Juma Said', 3),
    registration('r3', '2030-06-10', TRAILS[0], 'Gone Soon', 9, 'cancelled'),
    registration('r4', '2030-06-12', TRAILS[0], 'Neema Ally', 1),
  ];
  await mockSession(page, 'ranger');
  await page.goto('/hike-registrations');
  await expect(page.getByRole('heading', { name: 'Hike registrations' })).toBeVisible();
  const june10 = page.getByRole('region', { name: 'Mon 10 Jun 2030' });
  await expect(june10).toContainText('2 registrations · 5 trekkers'); // the cancelled group of 9 is not counted
  await expect(june10).toContainText('Amina Mushi');
  await expect(june10).toContainText('@amina.mushi · amina@example.com');
  await expect(june10).toContainText('Asthma');
  await expect(page.getByRole('region', { name: 'Wed 12 Jun 2030' })).toContainText('1 registration · 1 trekker');

  await page.getByLabel('Show one day').fill('2030-06-12');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Wed 12 Jun 2030']);
  await page.getByRole('button', { name: 'Show all days' }).click();
  await expect(page.getByRole('heading', { level: 2 })).toHaveCount(2);
});

test('an empty list points to the planner', async ({ page, api }) => {
  await mockSession(page, 'public');
  await page.goto('/hike-registrations');
  await expect(page.getByText('No hikes are registered yet.')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Plan a trip' }).first()).toBeVisible();
});

test('"Add to trip" on a trail card opens the planner with that trail already chosen', async ({ page, api }) => {
  await page.goto('/trails');
  const card = page.locator('article', { hasText: 'Marangu Route' });
  await card.getByRole('link', { name: 'Add Marangu Route to your trip' }).click();
  await expect(page).toHaveURL(/\/plan\?trail=b+$/);
  await expect(trailSelect(page)).toHaveValue('b'.repeat(24));
  await expect(page.getByRole('complementary', { name: 'Trip summary' }).getByRole('heading', { name: 'Marangu Route' })).toBeVisible();
});

test('closed trails have no Add to trip button, and a closed trail in the link is ignored', async ({ page, api }) => {
  await page.goto('/trails');
  const closed = page.locator('article', { hasText: 'Umbwe Route' });
  await expect(closed.getByRole('link', { name: /Add to trip|to your trip/ })).toHaveCount(0);
  await expect(closed).toContainText("can't be added to a trip");
  await page.goto(`/plan?trail=${'c'.repeat(24)}`);
  await expect(trailSelect(page)).toHaveValue('');
});

test('the planner shows the day hour by hour, 7 AM to 4 PM to start with, for base and summit', async ({ page, api }) => {
  await mockSession(page, 'visitor');
  await page.goto('/plan');
  await chooseTrail(page, 'Machame Route');
  await page.getByLabel('Start date').fill(inDays(2));
  const hourly = page.getByRole('region', { name: /Hourly weather.*Marangu Gate/ });
  await expect(hourly.getByRole('row')).toHaveCount(11); // header + 10 hours
  await expect(hourly).toContainText('7 AM to 4 PM');
  await expect(hourly.getByRole('row', { name: /^7 AM/ })).toContainText('47°F');
  await hourly.getByRole('combobox', { name: /^To/ }).selectOption({ label: '12 PM' });
  await expect(hourly.getByRole('row')).toHaveCount(7);
  await page.getByRole('button', { name: 'Summit' }).click();
  const summit = page.getByRole('region', { name: /Hourly weather.*Uhuru Peak/ });
  await expect(summit.getByRole('row')).toHaveCount(7); // same hours kept
});

test('failed event loading never claims the selected hike has no warnings', async ({ page, api }) => {
  await mockSession(page, 'visitor');
  await page.route('**/api/events**', route => route.fulfill({ status: 500, json: { message: 'Unavailable' } }));
  await page.goto('/plan');
  await chooseTrail(page, 'Machame Route');
  await page.getByLabel('Start date', { exact: true }).fill(inDays(14));
  const summary = page.getByRole('complementary', { name: 'Trip summary' });
  await expect(summary).toContainText('Warning information is unavailable');
  await expect(summary).not.toContainText('No active warnings');
  await expect(summary.locator('.plan-forecast')).toContainText('°F');
});
