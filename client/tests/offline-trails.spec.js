import { test as base, expect } from '@playwright/test';
import { mockSession } from './helpers.js';

const test = base.extend({
  api: async ({ page }, use) => {
    const api = { trail: { _id: 'a'.repeat(24), name: 'Offline trail', difficulty: 'Moderate', status: 'open', condition: 'Dry' }, writes: [], failure: 'network' };
    await mockSession(page, 'ranger');
    await page.route('**/api/trails**', route => {
      if (route.request().method() === 'GET') return route.fulfill({ json: [api.trail] });
      api.writes.push(route.request().postDataJSON());
      if (api.failure === 'network') return route.abort();
      if (api.failure === 'validation') return route.fulfill({ status: 400, json: { message: 'Invalid trail condition' } });
      api.trail = { ...api.trail, ...route.request().postDataJSON() };
      return route.fulfill({ json: api.trail });
    });
    await use(api);
  },
});

async function edit(page) {
  await page.goto('/trails');
  await page.getByRole('article').getByRole('button', { name: 'Edit', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Current condition').fill('Snow on summit route');
  await modal.getByRole('button', { name: 'Save Changes' }).click();
  return modal;
}

test('network failures keep the update across reload and reconnect sync clears it', async ({ page, api }) => {
  await page.addInitScript(() => Object.defineProperty(crypto, 'randomUUID', { value: undefined }));
  await edit(page);
  await expect(page.getByRole('status', { name: 'Saved trail updates' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('status', { name: 'Saved trail updates' })).toBeVisible();
  await expect(page.getByRole('article')).toContainText('Snow on summit route');
  api.failure = '';
  await page.getByRole('button', { name: 'Retry sync' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'saved offline update synced' })).toBeVisible();
  expect(api.trail.condition).toBe('Snow on summit route');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kts:trail-updates:ranger-id')).length)).toBe(0);
});

test('server validation errors remain errors and do not create queued updates', async ({ page, api }) => {
  api.failure = 'validation';
  const modal = await edit(page);
  await expect(modal.getByRole('alert')).toContainText('Invalid trail condition');
  await expect(modal.getByLabel('Current condition')).toHaveValue('Snow on summit route');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kts:trail-updates:ranger-id') || '[]').length)).toBe(0);
});

test('a different staff account never uploads the previous accounts queued updates', async ({ page, api }) => {
  await edit(page);
  await expect(page.getByRole('status', { name: 'Saved trail updates' })).toBeVisible();
  await mockSession(page, 'staff');
  api.failure = '';
  const before = api.writes.length;
  await page.reload();
  await expect(page.getByRole('article')).toContainText('Dry');
  await expect(page.getByRole('status', { name: 'Saved trail updates' })).toHaveCount(0);
  expect(api.writes.length).toBe(before);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('kts:trail-updates:ranger-id')).length)).toBe(1);
});
