import { test as base, expect } from '@playwright/test';
import { mockSession } from './helpers.js';

// The API is faked, so no database is needed. The fake remembers the saved order,
// like the real server does, so a page reload shows the new order.
const test = base.extend({
  api: async ({ page }, use) => {
    const api = {
      trails: [
        { _id: '1', name: 'Alpha Route', status: 'open' },
        { _id: '2', name: 'Beta Route', status: 'open' },
        { _id: '3', name: 'Gamma Route', status: 'restricted' },
      ],
      failReorder: false,
      reorderRequests: [],
    };
    await page.route('**/api/trails**', async route => {
      const request = route.request();
      if (request.method() === 'GET') return route.fulfill({ json: api.trails });
      if (request.method() === 'PUT' && request.url().endsWith('/reorder')) {
        if (api.failReorder) return route.fulfill({ status: 500, json: { message: 'Database unavailable' } });
        const { ids } = request.postDataJSON();
        api.reorderRequests.push(ids);
        api.trails = api.trails.map(trail => ({ ...trail, order: ids.indexOf(trail._id) }));
        return route.fulfill({ json: { message: 'Trail order saved' } });
      }
      return route.fulfill({ status: 404, json: {} });
    });
    await mockSession(page, 'admin');
    await page.route('https://api.open-meteo.com/**', route => route.abort());
    await use(api);
  },
});

const titles = page => page.getByRole('article').locator('h3');
const grip = (page, name) => page.getByRole('button', { name: new RegExp(`Reorder ${name}`) });

test('every card has dots to reorder it, and no drag text or arrow buttons', async ({ page, api }) => {
  await page.goto('/trails');
  await expect(titles(page)).toHaveText(['Alpha Route', 'Beta Route', 'Gamma Route']);
  await expect(page.getByRole('button', { name: /Reorder/ })).toHaveCount(3);
  await expect(page.getByText('Drag to reorder')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Move .* (earlier|later)/ })).toHaveCount(0);
});

test('dragging the dots onto another card moves it there and saves the order', async ({ page, api }) => {
  await page.goto('/trails');
  const alpha = page.getByRole('article').filter({ hasText: 'Alpha Route' });
  await grip(page, 'Gamma Route').dragTo(alpha);
  await expect(titles(page)).toHaveText(['Gamma Route', 'Alpha Route', 'Beta Route']);
  await expect(page.getByRole('status').filter({ hasText: 'moved to position 1 of 3' })).toBeVisible();
  expect(api.reorderRequests).toEqual([['3', '1', '2']]);

  await page.reload();
  await expect(titles(page)).toHaveText(['Gamma Route', 'Alpha Route', 'Beta Route']);
});

test('dragging the card itself (not the dots) does nothing', async ({ page, api }) => {
  await page.goto('/trails');
  const cards = page.getByRole('article');
  await cards.filter({ hasText: 'Gamma Route' }).locator('h3').dragTo(cards.filter({ hasText: 'Alpha Route' }));
  await expect(titles(page)).toHaveText(['Alpha Route', 'Beta Route', 'Gamma Route']);
  expect(api.reorderRequests).toEqual([]);
});

test('arrow keys on the dots move a card and keep focus on it', async ({ page, api }) => {
  await page.goto('/trails');
  await grip(page, 'Gamma Route').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(titles(page)).toHaveText(['Alpha Route', 'Gamma Route', 'Beta Route']);
  await expect(grip(page, 'Gamma Route')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(titles(page)).toHaveText(['Gamma Route', 'Alpha Route', 'Beta Route']);
  expect(api.reorderRequests).toEqual([['1', '3', '2'], ['3', '1', '2']]);
});

test('reordering pauses while a search or filter is active', async ({ page, api }) => {
  await page.goto('/trails');
  await page.getByLabel('Search trails').fill('route');
  await expect(page.getByText('Clear the search and filter to reorder trails.')).toBeVisible();
  await expect(grip(page, 'Beta Route')).toHaveAttribute('aria-disabled', 'true');
  await grip(page, 'Beta Route').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(titles(page)).toHaveText(['Alpha Route', 'Beta Route', 'Gamma Route']);
  expect(api.reorderRequests).toEqual([]);
  await page.getByLabel('Search trails').fill('');
  await expect(grip(page, 'Beta Route')).toHaveAttribute('aria-disabled', 'false');
});

test('puts the list back and shows an error when the order cannot be saved', async ({ page, api }) => {
  api.failReorder = true;
  await page.goto('/trails');
  await grip(page, 'Gamma Route').focus();
  await page.keyboard.press('ArrowLeft');
  await expect(page.getByRole('alert')).toContainText('Database unavailable');
  await expect(titles(page)).toHaveText(['Alpha Route', 'Beta Route', 'Gamma Route']);
});

test('the page scrolls by itself while a card is held near the bottom of the window', async ({ page, api }) => {
  api.trails = Array.from({ length: 12 }, (_, i) => ({ _id: String(i + 1), name: `Trail ${String(i + 1).padStart(2, '0')}`, status: 'open' }));
  await page.setViewportSize({ width: 1200, height: 500 });
  await page.goto('/trails');
  const box = await grip(page, 'Trail 01').boundingBox();
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 15, y + 15);
  await page.mouse.move(x + 15, 480, { steps: 5 }); // near the bottom edge of the 500px window
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(100);
  await page.mouse.up();
});
