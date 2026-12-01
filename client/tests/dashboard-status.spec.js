import { test, expect } from '@playwright/test';

async function setup(page) {
  const state = { trails: [], facilities: [], failTrails: false, failFacilities: false };
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: null } }));
  await page.route('**/api/events', route => route.fulfill({ json: [] }));
  await page.route('**/api/trails', route => route.fulfill({ status: state.failTrails ? 500 : 200, json: state.failTrails ? {} : state.trails }));
  await page.route('**/api/facilities', route => route.fulfill({ status: state.failFacilities ? 500 : 200, json: state.failFacilities ? {} : state.facilities }));
  await page.route('https://api.open-meteo.com/**', route => route.abort());
  return state;
}
const trailCard = page => page.locator('.status-card').filter({ hasText: 'Trail Status' });
const facilityCard = page => page.locator('.status-card').filter({ hasText: 'Facilities' });

test('shows real trail and facility totals and links to their pages', async ({ page }) => {
  const state = await setup(page);
  state.trails = ['open', 'restricted', 'open', 'closed'].map(status => ({ status }));
  state.facilities = ['open', 'limited', 'limited', 'closed', ''].map(status => ({ status }));
  await page.goto('/');
  await expect(trailCard(page)).toContainText('2 Open');
  await expect(trailCard(page)).toContainText('1 Restricted');
  await expect(trailCard(page)).toContainText('1 Closed');
  await expect(facilityCard(page)).toContainText('1 Open');
  await expect(facilityCard(page)).toContainText('2 Limited');
  await expect(facilityCard(page)).toContainText('1 Closed');
  await expect(facilityCard(page)).toContainText('1 Unspecified');
  await expect(trailCard(page)).toHaveAttribute('href', '/trails');
  await expect(facilityCard(page)).toHaveAttribute('href', '/facilities');
  await expect(page.locator('.condition-grid')).not.toContainText('TODO');
});

test('empty collections show zero counts rather than sample data', async ({ page }) => {
  await setup(page);
  await page.goto('/');
  await expect(trailCard(page)).toContainText('0 Open');
  await expect(trailCard(page)).toContainText('0 Restricted');
  await expect(facilityCard(page)).toContainText('0 Open');
  await expect(facilityCard(page)).toContainText('0 Limited');
  await expect(facilityCard(page)).not.toContainText('Ranger stations online');
});

test('updates counts on polling and recovers each endpoint independently', async ({ page }) => {
  await page.clock.install();
  const state = await setup(page);
  state.failTrails = true;
  state.facilities = [{ status: 'open' }];
  await page.goto('/');
  await expect(trailCard(page)).toContainText('Unavailable');
  await expect(facilityCard(page)).toContainText('1 Open');
  state.failTrails = false;
  state.trails = [{ status: 'open' }, { status: 'restricted' }];
  state.failFacilities = true;
  await page.clock.fastForward(30000);
  await expect(trailCard(page)).toContainText('1 Open');
  await expect(trailCard(page)).toContainText('1 Restricted');
  await expect(facilityCard(page)).toContainText('Unavailable');
  await expect(facilityCard(page)).not.toContainText('1 Open');
  state.failFacilities = false;
  state.facilities = [{ status: 'closed' }];
  state.trails = [];
  await page.clock.fastForward(30000);
  await expect(trailCard(page)).toContainText('0 Open');
  await expect(facilityCard(page)).toContainText('0 Open');
  await expect(facilityCard(page)).toContainText('1 Closed');
});

test('loading states do not present zero counts before data arrives', async ({ page }) => {
  await setup(page);
  let release;
  const waiting = new Promise(resolve => { release = resolve; });
  for (const path of ['trails', 'facilities']) {
    await page.route(`**/api/${path}`, async route => { await waiting; return route.fulfill({ json: [] }); });
  }
  try {
    await page.goto('/');
    await expect(trailCard(page)).toContainText('Loading trails…');
    await expect(facilityCard(page)).toContainText('Loading facilities…');
    await expect(trailCard(page)).not.toContainText('0 Open');
  } finally { release(); }
  await expect(trailCard(page)).toContainText('0 Open');
  await expect(facilityCard(page)).toContainText('0 Open');
});
