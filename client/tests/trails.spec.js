import { test as base, expect } from '@playwright/test';
import { mockSession } from './helpers.js';

const test = base.extend({
  api: async ({ page }, use) => {
    const api = {
      trails: [{ _id: '1', name: 'Machame Route', status: 'open', distance: 12.5 }],
      failRead: false,
      failWrite: false,
      requests: [],
      waitForSave: null,
    };
    await page.route('**/api/trails**', async route => {
      const request = route.request();
      const method = request.method();
      if (method === 'GET') {
        return route.fulfill({ status: api.failRead ? 500 : 200, json: api.failRead ? {} : api.trails });
      }
      api.requests.push({ method, body: request.postDataJSON() });
      if (api.waitForSave) await api.waitForSave;
      if (api.failWrite) return route.fulfill({ status: 400, json: { message: 'Unable to save changes.' } });
      const id = new URL(request.url()).pathname.split('/').at(-1);
      if (method === 'DELETE') {
        api.trails = api.trails.filter(trail => trail._id !== id);
        return route.fulfill({ json: { message: 'Trail deleted' } });
      }
      const saved = { ...request.postDataJSON(), _id: method === 'POST' ? '2' : id };
      api.trails = method === 'POST' ? [...api.trails, saved] : api.trails.map(trail => trail._id === id ? saved : trail);
      return route.fulfill({ status: method === 'POST' ? 201 : 200, json: saved });
    });
    await mockSession(page, 'ranger');
    await page.route('https://api.open-meteo.com/**', route => route.abort());
    await use(api);
  },
});

async function openTrails(page) {
  await page.goto('/trails');
  await expect(page.getByRole('button', { name: 'Add Trail', exact: true })).toBeEnabled();
}

test('shows trail data and retries failed loading', async ({ page, api }) => {
  api.failRead = true;
  await page.goto('/trails');
  await expect(page.getByRole('alert')).toContainText('Unable to load trails');
  api.failRead = false;
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(page.getByRole('article')).toContainText('12.5 km');
  await expect(page.getByRole('article')).toContainText('No conditions reported');
});

test('shows an empty list and creates a trail with numeric kilometers', async ({ page, api }) => {
  api.trails = [];
  await openTrails(page);
  await expect(page.getByText('No trails yet.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Add Trail', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByRole('button', { name: 'Add Trail', exact: true }).click();
  expect(api.requests).toHaveLength(0);
  await page.getByLabel('Trail name (required)').fill('  Lemosho  ');
  await page.getByLabel('Distance (km)').fill('0');
  await modal.getByRole('button', { name: 'Add Trail', exact: true }).click();
  await expect(modal).not.toBeVisible();
  await expect(page.getByRole('article')).toContainText('0 km');
  expect(api.requests[0].body).toMatchObject({ name: 'Lemosho', distance: 0 });
  await page.reload();
  await expect(page.getByRole('article')).toContainText('Lemosho');
});

test('edits a trail, clears distance, and cancels unsaved changes', async ({ page, api }) => {
  await openTrails(page);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Distance (km)')).toHaveValue('12.5');
  await page.getByLabel('Trail name (required)').fill('Discarded');
  await page.getByRole('button', { name: 'Cancel', exact: true }).click();
  expect(api.requests).toHaveLength(0);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await expect(page.getByLabel('Trail name (required)')).toHaveValue('Machame Route');
  await page.getByLabel('Trail name (required)').fill('Updated route');
  await page.getByLabel('Distance (km)').fill('');
  await page.locator('select[name="status"]').selectOption('restricted');
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(api.requests[0]).toMatchObject({ method: 'PUT', body: { distance: null, status: 'restricted' } });
  await page.reload();
  await expect(page.getByRole('article')).toContainText('Updated route');
  await expect(page.getByRole('article').locator('dd').nth(1)).toHaveText('Not specified');
});

test('preserves the form on errors and prevents closing or duplicate saves while busy', async ({ page, api }) => {
  await openTrails(page);
  await page.getByRole('button', { name: 'Edit', exact: true }).click();
  await page.getByLabel('Trail name (required)').fill('Keep this name');
  api.failWrite = true;
  await page.getByRole('button', { name: 'Save Changes' }).click();
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('Unable to save changes.');
  await expect(page.getByLabel('Trail name (required)')).toHaveValue('Keep this name');
  api.failWrite = false;
  let release;
  api.waitForSave = new Promise(resolve => { release = resolve; });
  try {
    await page.getByRole('button', { name: 'Save Changes' }).click();
    await expect(page.getByRole('button', { name: 'Saving…' })).toBeDisabled();
    await expect(page.getByRole('button', { name: 'Close dialog' })).toBeDisabled();
    await page.keyboard.press('Escape');
    await page.mouse.click(1, 1);
    await expect(page.getByRole('dialog')).toBeVisible();
  } finally {
    release();
  }
  await expect(page.getByRole('dialog')).not.toBeVisible();
  expect(api.requests).toHaveLength(2);
});

test('confirms deletion, keeps cards after failures, and removes successful deletions', async ({ page, api }) => {
  await openTrails(page);
  page.once('dialog', dialog => dialog.dismiss());
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  expect(api.requests).toHaveLength(0);
  api.failWrite = true;
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('alert')).toContainText('Unable to delete');
  await expect(page.getByRole('article')).toHaveCount(1);
  api.failWrite = false;
  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(0);
  await page.reload();
  await expect(page.getByText('No trails yet.', { exact: false })).toBeVisible();
});

test('modal supports focus, keyboard, backdrop, close button, and fresh forms', async ({ page, api }) => {
  await openTrails(page);
  const add = page.getByRole('button', { name: 'Add Trail', exact: true });
  const modal = page.getByRole('dialog', { name: 'Add a Trail' });
  await add.click();
  await expect(page.getByLabel('Trail name (required)')).toBeFocused();
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Tab');
    expect(await modal.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  for (let i = 0; i < 12; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await modal.evaluate(element => element.contains(document.activeElement))).toBe(true);
  }
  await page.keyboard.press('Escape');
  await expect(modal).not.toBeVisible();
  await expect(add).toBeFocused();
  expect(await page.evaluate(() => document.body.style.overflow)).not.toBe('hidden');
  await add.click();
  await page.getByLabel('Trail name (required)').fill('Unsaved');
  await page.mouse.click(1, 1);
  await expect(modal).not.toBeVisible();
  await add.click();
  await expect(page.getByLabel('Trail name (required)')).toHaveValue('');
  await page.getByRole('button', { name: 'Close dialog' }).click();
  await expect(modal).not.toBeVisible();
});

test('keeps the hero compact and cards responsive with a usable mobile modal', async ({ page, api }) => {
  api.trails = Array.from({ length: 3 }, (_, i) => ({ _id: `${i}`, name: `Route ${i}`, status: 'open' }));
  await openTrails(page);
  for (const [width, columns] of [[1440, 3], [800, 2], [375, 1]]) {
    await page.setViewportSize({ width, height: 812 });
    expect(await page.locator('.trail-grid').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)).toBe(columns);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  const heading = page.getByRole('heading', { name: 'Find your trail.' });
  expect(await heading.evaluate(element => parseFloat(getComputedStyle(element).fontSize))).toBeLessThanOrEqual(60);
  expect((await page.locator('.trail-hero').boundingBox()).height).toBeLessThanOrEqual(380);
  await page.setViewportSize({ width: 375, height: 600 });
  await page.getByRole('button', { name: 'Add Trail', exact: true }).click();
  const bounds = await page.getByRole('dialog').boundingBox();
  expect(bounds.width).toBeLessThanOrEqual(375);
  expect(bounds.height).toBeLessThanOrEqual(600);
});

test('shared navigation stays in place and respects reduced motion', async ({ page, api }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openTrails(page);
  await page.evaluate(() => { window.headerElement = document.querySelector('header'); });
  await expect(page.getByRole('link', { name: 'Back to Home' })).toHaveCount(0);
  const nav = page.getByRole('navigation', { name: 'Main navigation' });
  await nav.getByRole('link', { name: 'Home', exact: true }).click();
  await expect(page).toHaveURL('/');
  expect(await page.evaluate(() => window.headerElement === document.querySelector('header'))).toBe(true);
  await expect(page.getByRole('heading', { name: 'Explore Kilimanjaro' })).toHaveCount(0);
  expect(await page.locator('.page-content').evaluate(element => element.getAnimations().length)).toBe(0);
  await page.goBack();
  await expect(nav.getByRole('link', { name: 'Trails', exact: true })).toHaveAttribute('aria-current', 'page');
});
