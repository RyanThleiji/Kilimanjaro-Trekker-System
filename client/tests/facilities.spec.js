import { test as base, expect } from '@playwright/test';
import { mockSession } from './helpers.js';

// Same approach as trails.spec.js: the API is faked, so no database is needed.
const test = base.extend({
  api: async ({ page }, use) => {
    const api = {
      facilities: [
        { _id: '1', name: 'Mweka Hut', type: 'ranger_station', location: 'Mweka route', status: 'limited', hasWorkstation: false },
        { _id: '2', name: 'Marangu Gate', type: 'main_entrance', location: 'Park headquarters', status: 'open', hasWorkstation: true, contactInfo: 'Radio ch. 1' },
        { _id: '3', name: 'Visitor Centre', type: 'other', location: 'Marangu', status: 'closed', hasWorkstation: false },
      ],
      failRead: false,
      requests: [],
    };
    await page.route('**/api/facilities**', async route => {
      const request = route.request();
      const method = request.method();
      if (method === 'GET') {
        return route.fulfill({ status: api.failRead ? 500 : 200, json: api.failRead ? {} : api.facilities });
      }
      api.requests.push({ method, body: request.postDataJSON() });
      const id = new URL(request.url()).pathname.split('/').at(-1);
      if (method === 'DELETE') {
        api.facilities = api.facilities.filter(facility => facility._id !== id);
        return route.fulfill({ json: { message: 'Facility deleted' } });
      }
      const saved = { ...request.postDataJSON(), _id: method === 'POST' ? '4' : id };
      api.facilities = method === 'POST'
        ? [...api.facilities, saved]
        : api.facilities.map(facility => facility._id === id ? saved : facility);
      return route.fulfill({ status: method === 'POST' ? 201 : 200, json: saved });
    });
    await mockSession(page, 'ranger');
    await page.route('https://api.open-meteo.com/**', route => route.abort());
    await use(api);
  },
});

async function openFacilities(page) {
  await page.goto('/facilities');
  await expect(page.getByRole('button', { name: 'Add Facility', exact: true })).toBeEnabled();
}

test('lists the main entrance first and filters facilities', async ({ page, api }) => {
  await openFacilities(page);
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(3);
  await expect(cards.first()).toContainText('Marangu Gate');
  await expect(cards.first()).toContainText('Ranger workstation');
  await expect(cards.first()).toContainText('Radio ch. 1');

  await page.getByLabel('Workstation only').check();
  await expect(cards).toHaveCount(1);
  await page.getByLabel('Workstation only').uncheck();

  await page.locator('select[name="statusFilter"]').selectOption('limited');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Mweka Hut');

  await page.locator('select[name="statusFilter"]').selectOption('all');
  await page.getByLabel('Search facilities').fill('centre');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Visitor Centre');
});

test('shows an error and retries when loading fails', async ({ page, api }) => {
  api.failRead = true;
  await page.goto('/facilities');
  await expect(page.getByRole('alert')).toContainText('Unable to load facilities');
  api.failRead = false;
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(page.getByRole('article')).toHaveCount(3);
});

test('adds a facility with a workstation', async ({ page, api }) => {
  api.facilities = [];
  await openFacilities(page);
  await expect(page.getByText('No facilities yet.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Add Facility', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByRole('button', { name: 'Add Facility', exact: true }).click();
  expect(api.requests).toHaveLength(0); // name and location are required
  await modal.getByLabel('Facility name (required)').fill('  Machame Gate  ');
  await modal.getByLabel('Location (required)').fill('Machame route start');
  await modal.getByLabel('Status').selectOption('limited');
  await modal.getByLabel('Has a ranger workstation').check();
  await modal.getByRole('button', { name: 'Add Facility', exact: true }).click();
  await expect(modal).not.toBeVisible();
  expect(api.requests[0].body).toMatchObject({
    name: 'Machame Gate', type: 'ranger_station', location: 'Machame route start',
    status: 'limited', hasWorkstation: true,
  });
  await expect(page.getByRole('article')).toContainText('Machame Gate');
});

test('edits and deletes a facility', async ({ page, api }) => {
  await openFacilities(page);
  const hut = page.getByRole('article').filter({ hasText: 'Mweka Hut' });
  await hut.getByRole('button', { name: 'Edit', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Status').selectOption('open');
  await modal.getByRole('button', { name: 'Save Changes' }).click();
  await expect(modal).not.toBeVisible();
  expect(api.requests[0]).toMatchObject({ method: 'PUT', body: { name: 'Mweka Hut', status: 'open', hasWorkstation: false } });
  await expect(page.getByRole('article').filter({ hasText: 'Mweka Hut' })).toContainText('Open');

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('article').filter({ hasText: 'Visitor Centre' })
    .getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
  expect(api.requests.at(-1).method).toBe('DELETE');
});
