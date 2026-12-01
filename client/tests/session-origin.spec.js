import { test, expect } from '@playwright/test';

test('local login and protected API calls share the page origin and retain the cookie', async ({ page, baseURL }) => {
  const user = { id: 'staff', username: 'staff', name: 'Staff', role: 'staff' };
  const origins = [];
  let loggedIn = false;
  let alertCookie = '';
  await page.route('**/api/**', async route => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    origins.push(new URL(request.url()).origin);
    if (path === '/api/auth/login') {
      loggedIn = true;
      return route.fulfill({ json: { user }, headers: { 'Set-Cookie': 'kts_session=test-session; HttpOnly; SameSite=Lax; Path=/' } });
    }
    if (path === '/api/auth/me') return route.fulfill({ json: { user: loggedIn ? user : null } });
    if (path === '/api/broadcasts') alertCookie = (await request.allHeaders()).cookie || '';
    return route.fulfill({ json: [] });
  });
  await page.route('https://api.open-meteo.com/**', route => route.abort());
  await page.goto('/login');
  await page.getByLabel('Username or email').fill('staff');
  await page.getByLabel('Password', { exact: true }).fill('test-password');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible();
  await expect.poll(() => alertCookie).toContain('kts_session=test-session');
  await page.reload();
  await expect(page.getByRole('button', { name: 'Log out', exact: true })).toBeVisible();
  expect(origins.every(origin => origin === new URL(baseURL).origin)).toBe(true);
});
