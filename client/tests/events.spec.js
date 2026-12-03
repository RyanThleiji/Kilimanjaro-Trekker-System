import { test as base, expect } from '@playwright/test';
import { mockSession } from './helpers.js';

// Same approach as trails.spec.js: the API is faked, so no database is needed.
const test = base.extend({
  api: async ({ page }, use) => {
    const api = {
      events: [
        { _id: '1', title: 'Harvest festival', type: 'information', category: 'local_event', location: 'Marangu Village' },
        { _id: '2', title: 'River flooding', type: 'warning', category: 'weather', location: 'Mweka Gate' },
      ],
      failRead: false,
      requests: [],
    };
    await page.route('**/api/events**', async route => {
      const request = route.request();
      const method = request.method();
      if (method === 'GET') {
        return route.fulfill({ status: api.failRead ? 500 : 200, json: api.failRead ? {} : api.events });
      }
      api.requests.push({ method, body: request.postDataJSON() });
      const id = new URL(request.url()).pathname.split('/').at(-1);
      if (method === 'DELETE') {
        api.events = api.events.filter(event => event._id !== id);
        return route.fulfill({ json: { message: 'Event deleted' } });
      }
      const saved = { ...request.postDataJSON(), _id: method === 'POST' ? '3' : id };
      api.events = method === 'POST' ? [...api.events, saved] : api.events.map(event => event._id === id ? saved : event);
      return route.fulfill({ status: method === 'POST' ? 201 : 200, json: saved });
    });
    await mockSession(page, 'ranger');
    await page.route('https://api.open-meteo.com/**', route => route.abort());
    await use(api);
  },
});

async function openEvents(page) {
  await page.goto('/events');
  await expect(page.getByRole('button', { name: 'Add Event', exact: true })).toBeEnabled();
}

test('shows warnings first and filters by type', async ({ page, api }) => {
  await openEvents(page);
  const cards = page.getByRole('article');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('River flooding');
  await expect(cards.first()).toContainText('Warning');
  await page.locator('select[name="typeFilter"]').selectOption('information');
  await expect(cards).toHaveCount(1);
  await expect(cards).toContainText('Harvest festival');
});

test('shows an error and retries when loading fails', async ({ page, api }) => {
  api.failRead = true;
  await page.goto('/events');
  await expect(page.getByRole('alert')).toContainText('Unable to load events');
  api.failRead = false;
  await page.getByRole('button', { name: 'Try Again' }).click();
  await expect(page.getByRole('article')).toHaveCount(2);
});

test('creates a warning event with date-only values', async ({ page, api }) => {
  api.events = [];
  await openEvents(page);
  await expect(page.getByText('No events yet.', { exact: false })).toBeVisible();
  await page.getByRole('button', { name: 'Add Event', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByRole('button', { name: 'Add Event', exact: true }).click();
  expect(api.requests).toHaveLength(0); // the title is required
  await modal.getByLabel('Event title (required)').fill('  Flooding  ');
  await modal.getByLabel('Type').selectOption('warning');
  await modal.getByLabel('Category').selectOption('weather');
  await modal.getByLabel('Start date').fill('2026-12-01');
  await modal.getByLabel('End date').fill('2026-12-03');
  await modal.getByRole('button', { name: 'Add Event', exact: true }).click();
  await expect(modal).not.toBeVisible();
  expect(api.requests[0].body).toMatchObject({
    title: 'Flooding', type: 'warning', category: 'weather',
    startDate: '2026-12-01T00:00:00.000Z', endDate: '2026-12-03T00:00:00.000Z',
  });
  await expect(page.getByRole('article')).toContainText('Flooding');
});

test('rejects an end date before the start date', async ({ page, api }) => {
  await openEvents(page);
  await page.getByRole('button', { name: 'Add Event', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Event title (required)').fill('Festival');
  await modal.getByLabel('Start date').fill('2026-12-10');
  await modal.getByLabel('End date').fill('2026-12-05');
  await modal.getByRole('button', { name: 'Add Event', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('cannot be before');
  expect(api.requests).toHaveLength(0);
});

test('rejects reversed times on the same day and requires a date for a time', async ({ page, api }) => {
  await openEvents(page);
  await page.getByRole('button', { name: 'Add Event', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Event title (required)').fill('Festival');
  await modal.getByLabel('Start time (EAT)').fill('17:00');
  await modal.getByRole('button', { name: 'Add Event', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('Choose a date');
  await modal.getByLabel('Start date').fill('2026-12-12');
  await modal.getByLabel('End date').fill('2026-12-12');
  await modal.getByLabel('End time (EAT)').fill('09:00');
  await modal.getByRole('button', { name: 'Add Event', exact: true }).click();
  await expect(modal.getByRole('alert')).toContainText('cannot be before');
  expect(api.requests).toHaveLength(0);
});

test('edits and deletes an event', async ({ page, api }) => {
  await openEvents(page);
  const flooding = page.getByRole('article').filter({ hasText: 'River flooding' });
  await flooding.getByRole('button', { name: 'Edit', exact: true }).click();
  const modal = page.getByRole('dialog');
  await modal.getByLabel('Event title (required)').fill('River flooding - cleared');
  await modal.getByRole('button', { name: 'Save Changes' }).click();
  await expect(modal).not.toBeVisible();
  expect(api.requests[0]).toMatchObject({ method: 'PUT', body: { title: 'River flooding - cleared', type: 'warning' } });
  await expect(page.getByRole('article').first()).toContainText('River flooding - cleared');

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('article').filter({ hasText: 'Harvest festival' })
    .getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(page.getByRole('article')).toHaveCount(1);
  expect(api.requests.at(-1).method).toBe('DELETE');
});
