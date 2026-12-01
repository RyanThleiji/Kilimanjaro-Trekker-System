import { test, expect } from '@playwright/test';

async function setup(page) {
  await page.clock.install();
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user: null } }));
}

test('refreshes snapshots automatically and manually while keeping the live feed link', async ({ page }) => {
  await setup(page);
  await page.route('https://www.earthcam.com/cams/includes/image.php**', route => route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
  }));
  await page.goto('/camera');
  const image = page.locator('.camera-frame img');
  const initial = await image.getAttribute('src');
  await page.clock.fastForward(30000);
  await expect(image).not.toHaveAttribute('src', initial);
  const refreshed = await image.getAttribute('src');
  await page.clock.fastForward(1000);
  await page.getByRole('button', { name: 'Refresh snapshot' }).click();
  await expect(image).not.toHaveAttribute('src', refreshed);
  await expect(page.getByRole('link', { name: 'Watch the live Kilimanjaro camera on EarthCam' })).toHaveAttribute('target', '_blank');
});

test('falls back on image errors and retries on the next refresh', async ({ page }) => {
  await setup(page);
  let fail = true;
  await page.route('https://www.earthcam.com/cams/includes/image.php**', route => fail ? route.abort() : route.fulfill({
    contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>',
  }));
  await page.goto('/camera');
  await expect(page.getByRole('status')).toContainText('Snapshot unavailable');
  await expect(page.locator('.camera-frame img')).toHaveAttribute('src', /kilimanjaro-hero/);
  fail = false;
  await page.clock.fastForward(30000);
  await expect(page.locator('.camera-frame img')).toHaveAttribute('src', /earthcam/);
  await expect(page.getByRole('status')).toContainText('30 seconds');
});
