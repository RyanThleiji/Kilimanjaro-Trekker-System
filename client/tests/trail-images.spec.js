import { test, expect } from '@playwright/test';
import { mockSession } from './helpers.js';

// A 1x1 transparent PNG, so the test never needs the internet.
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);

test('shows route photos, credits and estimated time, and ignores bad photo links', async ({ page }) => {
  const trails = [
    { _id: '1', name: 'Machame Route', status: 'open', duration: '6-7 days',
      imageUrl: 'https://photos.test/machame.png', imageCredit: 'Photo: Example, CC BY-SA 4.0' },
    { _id: '2', name: 'Umbwe Route', status: 'open', duration: '5-6 days',
      imageUrl: 'https://photos.test/missing.png' },
    { _id: '3', name: 'Rongai Route', status: 'open',
      imageUrl: 'javascript:alert(1)' },
  ];
  await page.route('**/api/trails**', route => route.fulfill({ json: trails }));
  await page.route('https://photos.test/machame.png', route => route.fulfill({ contentType: 'image/png', body: PIXEL }));
  await page.route('https://photos.test/missing.png', route => route.abort());
  await mockSession(page, 'ranger');
  await page.route('https://api.open-meteo.com/**', route => route.abort());

  await page.goto('/trails');
  const machame = page.getByRole('article').filter({ hasText: 'Machame Route' });
  await expect(machame.getByRole('img', { name: 'View of the Machame Route' })).toBeVisible();
  await expect(machame).toContainText('Photo: Example, CC BY-SA 4.0');
  await expect(machame).toContainText('Estimated time: 6-7 days');

  // A picture that fails to load, and a non-web link, both leave no photo at all.
  await expect(page.getByRole('article')).toHaveCount(3);
  await expect(page.getByRole('img', { name: 'View of the Umbwe Route' })).toHaveCount(0);
  await expect(page.getByRole('img', { name: 'View of the Rongai Route' })).toHaveCount(0);
  await expect(page.getByRole('figure')).toHaveCount(1);
});
