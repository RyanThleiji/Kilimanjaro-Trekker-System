import { test, expect } from '@playwright/test';

const warning = (id = '1') => ({
  _id: id, message: `Warning ${id}: storm near the summit`, status: 'queued', createdAt: new Date().toISOString(),
  eventId: { _id: `e${id}`, type: 'warning', title: 'Storm', description: 'Model estimate.' },
});

async function setup(page, options = {}) {
  const state = { items: options.items || [warning()], receipts: [], fail: false, user: options.guest ? null : { id: 'reader', name: 'Reader', role: 'public' } };
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: state.user } }));
  await page.route('**/api/auth/logout', route => { state.user = null; return route.fulfill({ json: {} }); });
  await page.route('**/api/broadcasts**', route => {
    const request = route.request();
    if (request.method() === 'GET') return route.fulfill({ status: state.fail ? 500 : 200, json: state.fail ? {} : state.items });
    const id = new URL(request.url()).pathname.split('/').at(-2);
    state.receipts.push(id);
    const item = state.items.find(entry => entry._id === id);
    item.status = 'sent'; item.sentAt = new Date().toISOString();
    return route.fulfill({ json: item });
  });
  await page.route('https://api.open-meteo.com/**', route => route.abort());
  return state;
}

test('guests are asked to log in and do not receive private broadcasts', async ({ page }) => {
  const state = await setup(page, { guest: true });
  await page.goto('/broadcasts');
  await expect(page.getByRole('heading', { name: 'Park Alerts' })).toBeVisible();
  await expect(page.getByRole('main').getByRole('link', { name: 'Log in', exact: true })).toBeVisible();
  expect(state.receipts).toHaveLength(0);
});

test('signed-in users see warnings across pages, may dismiss them, and see delivery history', async ({ page }) => {
  const state = await setup(page);
  await page.goto('/camera');
  await expect(page.getByRole('alert')).toContainText('Warning 1: storm');
  await expect.poll(() => state.receipts.length).toBe(1);
  await page.getByRole('button', { name: 'Dismiss warning' }).click();
  await expect(page.getByRole('alert')).toHaveCount(0);
  await page.getByRole('navigation').getByRole('link', { name: 'Alerts', exact: true }).click();
  await expect(page.getByRole('article')).toContainText('Delivered');
  await expect(page.getByRole('article')).toContainText('First delivered:');
  await expect(page.getByRole('article')).toContainText('Warning 1: storm');
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Park Alerts' })).toBeVisible();
  await expect(page.getByRole('article')).toHaveCount(0);
});

test('history excludes expired, future, and deleted events from active warning banners', async ({ page }) => {
  const old = warning('old'); old.eventId.endDate = '2020-01-01T12:00:00Z';
  const future = warning('future'); future.eventId.startDate = '2099-01-01T00:00:00Z';
  const deleted = warning('deleted'); deleted.eventId = null;
  const midnight = warning('midnight');
  midnight.eventId.source = 'weather';
  midnight.eventId.endDate = new Date().toISOString().slice(0, 10) + 'T00:00:00Z';
  await setup(page, { items: [old, future, deleted, midnight] });
  await page.goto('/broadcasts');
  await expect(page.getByRole('status')).toContainText('0 active warnings');
  await expect(page.getByRole('article')).toHaveCount(4);
});

test('polls for new warnings and retries after a failed refresh', async ({ page }) => {
  await page.clock.install();
  const state = await setup(page, { items: [] });
  await page.goto('/broadcasts');
  await expect(page.getByText('No broadcasts yet.')).toBeVisible();
  state.fail = true;
  await page.getByRole('button', { name: 'Refresh alerts' }).click();
  await expect(page.getByRole('alert')).toContainText('Unable to refresh');
  state.fail = false; state.items = [warning('new')];
  await page.clock.fastForward(30000);
  await expect(page.getByRole('article')).toContainText('Warning new: storm');
  await expect(page.getByRole('alert')).toHaveCount(0);
});


test('new warnings are fetched within the five-second requirement', async ({ page }) => {
  await page.clock.install();
  const state = await setup(page, { items: [] });
  await page.goto('/broadcasts');
  await expect(page.getByText('No broadcasts yet.')).toBeVisible();
  state.items = [warning('fast')];
  await page.clock.fastForward(2000);
  await expect(page.getByRole('article')).toContainText('Warning fast: storm');
});
