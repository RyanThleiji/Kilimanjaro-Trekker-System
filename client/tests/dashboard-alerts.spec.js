import { test, expect } from '@playwright/test';

async function setup(page, events = []) {
  const state = { events, fail: false, requests: 0 };
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: null } }));
  await page.route('**/api/events', route => {
    state.requests++;
    return route.fulfill({ status: state.fail ? 500 : 200, json: state.fail ? {} : state.events });
  });
  await page.route('https://api.open-meteo.com/**', route => route.abort());
  return state;
}

const card = page => page.locator('.status-card').filter({ hasText: 'Active Alerts' });

test('counts only active warnings and shows the latest real title and location to visitors', async ({ page }) => {
  await setup(page, [
    { _id: '1', type: 'warning', title: 'Heavy rain', location: 'Marangu Gate', createdAt: '2026-01-01' },
    { _id: '2', type: 'warning', title: 'Thunderstorm', location: 'Uhuru Peak', createdAt: '2026-02-01' },
    { _id: '3', type: 'information', title: 'Park talk' },
    { _id: '4', type: 'warning', title: 'Expired', endDate: '2020-01-01T12:00:00Z' },
    { _id: '5', type: 'warning', title: 'Future', startDate: '2099-01-01' },
    { _id: '6', type: 'warning', title: 'Expired automatic', source: 'weather', endDate: new Date().toISOString().slice(0, 10) + 'T00:00:00Z' },
  ]);
  await page.goto('/');
  await expect(card(page)).toContainText('2 Active');
  await expect(card(page)).toContainText('Thunderstorm');
  await expect(card(page)).toContainText('Uhuru Peak');
  await expect(card(page)).toHaveClass(/warning/);
  await expect(card(page)).toHaveAttribute('href', '/events');
  await expect(card(page)).not.toContainText('TODO');
});

test('shows a neutral zero count instead of the sample storm', async ({ page }) => {
  await setup(page);
  await page.goto('/');
  await expect(card(page)).toContainText('0 Active');
  await expect(card(page)).toContainText('No active warnings');
  await expect(card(page)).toHaveClass(/normal/);
  await expect(card(page)).not.toContainText('High winds expected');
});

test('shows unavailable on failure and recovers on the next poll', async ({ page }) => {
  await page.clock.install();
  const state = await setup(page);
  state.fail = true;
  await page.goto('/');
  await expect(card(page)).toContainText('Unavailable');
  await expect(card(page)).not.toContainText('0 Active');
  state.fail = false;
  state.events = [{ _id: '1', type: 'warning', title: 'Rapid temperature change' }];
  await page.clock.fastForward(30000);
  await expect(card(page)).toContainText('1 Active');
  await expect(card(page)).toContainText('Rapid temperature change');
  await expect(card(page)).toContainText('Park-wide warning');
  state.events = [];
  await page.clock.fastForward(30000);
  await expect(card(page)).toContainText('0 Active');
});

test('signed-in users open broadcast history from the card', async ({ page }) => {
  await setup(page, [{ _id: '1', type: 'warning', title: 'Storm' }]);
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: { id: 'reader', name: 'Reader', role: 'public' } } }));
  await page.route('**/api/broadcasts', route => route.fulfill({ json: [] }));
  await page.goto('/');
  await expect(card(page)).toContainText('1 Active');
  await expect(card(page)).toHaveAttribute('href', '/broadcasts');
  await card(page).click();
  await expect(page.getByRole('heading', { name: 'Alerts & Broadcasts' })).toBeVisible();
});

test('shows loading rather than a zero count before events arrive', async ({ page }) => {
  await setup(page);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  await page.route('**/api/events', async route => {
    await waiting;
    return route.fulfill({ json: [] });
  });
  try {
    await page.goto('/');
    await expect(card(page)).toContainText('Loading alerts…');
    await expect(card(page)).not.toContainText('0 Active');
  } finally { release(); }
  await expect(card(page)).toContainText('0 Active');
});
