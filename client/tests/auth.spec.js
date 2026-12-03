import { test as base, expect } from '@playwright/test';

// A pretend server: it remembers who is logged in, like the real one does with its cookie.
const ACCOUNTS = [
  { id: 'a1', username: 'admin1', name: 'Ada Admin', email: 'ada@example.com', role: 'admin', isActive: true, password: 'admin-password' },
  { id: 'r1', username: 'ranger1', name: 'Rita Ranger', email: 'rita@example.com', role: 'ranger', isActive: true, password: 'ranger-password' },
  { id: 'p1', username: 'visitor1', name: 'Vic Visitor', email: 'vic@example.com', role: 'public', isActive: true, password: 'visitor-password' },
];
const strip = ({ password, ...account }) => account;

const test = base.extend({
  server: async ({ page }, use) => {
    const server = {
      accounts: ACCOUNTS.map(account => ({ ...account })),
      current: null, // who is logged in
      updates: [],
      deleted: [],
    };
    const find = id => server.accounts.find(account => account.id === id);

    await page.route('**/api/auth/**', async route => {
      const request = route.request();
      const action = new URL(request.url()).pathname.split('/').at(-1);
      if (action === 'me') return route.fulfill({ json: { user: server.current ? strip(server.current) : null } });
      if (action === 'logout') { server.current = null; return route.fulfill({ json: { message: 'Logged out' } }); }
      const body = request.postDataJSON();
      if (action === 'login') {
        const match = server.accounts.find(account =>
          [account.username, account.email].includes(body.identifier.toLowerCase()) && account.password === body.password);
        if (!match) return route.fulfill({ status: 401, json: { message: 'Incorrect username/email or password.' } });
        server.current = match;
        return route.fulfill({ json: { user: strip(match) } });
      }
      if (action === 'register') {
        if (server.accounts.some(account => account.username === body.username.toLowerCase())) {
          return route.fulfill({ status: 409, json: { message: 'That username or email is already registered.' } });
        }
        const created = { id: `n${server.accounts.length}`, ...body, username: body.username.toLowerCase(), role: 'public', isActive: true };
        server.accounts.push(created);
        server.current = created;
        return route.fulfill({ status: 201, json: { user: strip(created) } });
      }
      return route.fulfill({ status: 404, json: {} });
    });

    await page.route('**/api/users**', async route => {
      const request = route.request();
      const method = request.method();
      if (server.current?.role !== 'admin') return route.fulfill({ status: 403, json: { message: 'You do not have permission to do this.' } });
      const id = new URL(request.url()).pathname.split('/').at(-1);
      if (method === 'GET') return route.fulfill({ json: server.accounts.map(strip) });
      if (method === 'POST') {
        const created = { id: 'n9', ...request.postDataJSON(), isActive: true };
        server.accounts.push(created);
        return route.fulfill({ status: 201, json: strip(created) });
      }
      if (method === 'PUT') {
        const fields = request.postDataJSON();
        server.updates.push({ id, fields });
        Object.assign(find(id), fields);
        return route.fulfill({ json: strip(find(id)) });
      }
      server.deleted.push(id);
      server.accounts = server.accounts.filter(account => account.id !== id);
      return route.fulfill({ json: { message: 'User deleted' } });
    });

    await page.route('**/api/trails**', route => route.fulfill({ json: [
      { _id: '1', name: 'Alpha Route', status: 'open' },
      { _id: '2', name: 'Beta Route', status: 'open' },
    ] }));
    await page.route('**/api/events**', route => route.fulfill({ json: [{ _id: '1', title: 'Harvest festival', type: 'information', category: 'local_event' }] }));
    await page.route('**/api/facilities**', route => route.fulfill({ json: [{ _id: '1', name: 'Mweka Hut', type: 'hut', location: 'Mweka' }] }));
    await page.route('https://api.open-meteo.com/**', route => route.abort());
    await use(server);
  },
});

async function logIn(page, identifier, password) {
  await page.goto('/login');
  await page.getByLabel('Username or email').fill(identifier);
  await page.getByLabel('Password').fill(password);
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
}

test('visitors can read everything but see no Add, Edit, Delete or reorder controls', async ({ page, server }) => {
  for (const [path, heading] of [['/trails', 'Alpha Route'], ['/events', 'Harvest festival'], ['/facilities', 'Mweka Hut']]) {
    await page.goto(path);
    await expect(page.getByRole('heading', { name: heading })).toBeVisible();
    await expect(page.getByRole('button', { name: /^Add / })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Reorder/ })).toHaveCount(0);
    await expect(page.getByRole('note')).toContainText('read-only mode');
    await expect(page.getByRole('note').getByRole('link', { name: 'Log in' })).toBeVisible();
  }
  await expect(page.getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
});

test('a new read-only account is told to ask an administrator', async ({ page, server }) => {
  await logIn(page, 'visitor1', 'visitor-password');
  await page.goto('/events');
  await expect(page.getByRole('note')).toContainText('Ask an administrator');
  await expect(page.getByRole('button', { name: /^Add / })).toHaveCount(0);
});

test('logging in with a username shows the user in the header and unlocks editing', async ({ page, server }) => {
  await logIn(page, 'ranger1', 'ranger-password');
  await expect(page).toHaveURL('/');
  await expect(page.getByText('Rita Ranger')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Log out' })).toBeVisible();
  await page.getByRole('link', { name: 'Trails' }).click();
  await expect(page.getByRole('button', { name: 'Add Trail' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(2);
  await expect(page.getByRole('button', { name: 'Delete' })).toHaveCount(2);
  await expect(page.getByRole('note')).toHaveCount(0);
  await expect(page.getByRole('button', { name: /Reorder/ })).toHaveCount(0); // rangers edit, only admins reorder
  await expect(page.getByRole('link', { name: 'Users', exact: true })).toHaveCount(0);
});

test('logging in with an email works, and the login survives a page reload', async ({ page, server }) => {
  await logIn(page, 'Rita@Example.com', 'ranger-password');
  await expect(page.getByText('Rita Ranger')).toBeVisible();
  await page.reload();
  await expect(page.getByText('Rita Ranger')).toBeVisible();
});

test('a wrong password shows one clear error and does not log in', async ({ page, server }) => {
  await logIn(page, 'ranger1', 'not-the-password');
  await expect(page.getByRole('alert')).toHaveText('Incorrect username/email or password.');
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole('button', { name: 'Log out' })).toHaveCount(0);
});

test('logging out puts the page back to read-only', async ({ page, server }) => {
  await logIn(page, 'ranger1', 'ranger-password');
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page.getByRole('link', { name: 'Login' })).toBeVisible();
  await page.goto('/trails');
  await expect(page.getByRole('button', { name: 'Add Trail' })).toHaveCount(0);
  expect(server.current).toBeNull();
});

test('anyone can create an account, which starts read-only', async ({ page, server }) => {
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Create account' }).click();
  await page.getByLabel('Full name').fill('Neema Newcomer');
  await page.getByLabel('Username').fill('Neema');
  await page.getByLabel('Email').fill('neema@example.com');
  await page.getByLabel(/^Password/).fill('a-good-password');
  await page.getByLabel('Confirm password').fill('a-good-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Account created' })).toBeVisible();
  await expect(page.getByText('Read-only', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('note')).toContainText('cannot make changes');
  expect(server.accounts.at(-1)).toMatchObject({ username: 'neema', role: 'public' });
});

test('sign-up checks that the passwords match and reports a taken username', async ({ page, server }) => {
  await page.goto('/login');
  await page.getByRole('tab', { name: 'Create account' }).click();
  await page.getByLabel('Full name').fill('Copy Cat');
  await page.getByLabel('Username').fill('admin1');
  await page.getByLabel('Email').fill('copy@example.com');
  await page.getByLabel(/^Password/).fill('a-good-password');
  await page.getByLabel('Confirm password').fill('something-else-1');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('The two passwords do not match.');
  await page.getByLabel('Confirm password').fill('a-good-password');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await expect(page.getByRole('alert')).toHaveText('That username or email is already registered.');
});

test('administrators see the Users page and can change roles, turn accounts off and delete them', async ({ page, server }) => {
  await logIn(page, 'admin1', 'admin-password');
  await page.getByRole('link', { name: 'Users', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'User accounts' })).toBeVisible();
  await expect(page.getByRole('row')).toHaveCount(4); // header + 3 accounts

  // The administrator cannot change or delete their own account.
  await expect(page.getByLabel('Role for admin1')).toBeDisabled();
  await expect(page.getByLabel('admin1 is active')).toBeDisabled();
  await expect(page.getByRole('row').filter({ hasText: 'admin1' }).getByRole('button', { name: 'Delete' })).toHaveCount(0);

  await page.getByLabel('Role for visitor1').selectOption('guide');
  await expect(page.getByRole('status').filter({ hasText: 'visitor1 is now Guide lead.' })).toBeVisible();
  expect(server.updates).toEqual([{ id: 'p1', fields: { role: 'guide' } }]);

  await page.getByLabel('ranger1 is active').click(); // click, not uncheck(): the box only changes once the server has answered
  await expect(page.getByRole('status').filter({ hasText: 'ranger1 was turned off.' })).toBeVisible();
  expect(server.updates.at(-1)).toEqual({ id: 'r1', fields: { isActive: false } });

  page.once('dialog', dialog => dialog.accept());
  await page.getByRole('row').filter({ hasText: 'visitor1' }).getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('row')).toHaveCount(3);
  expect(server.deleted).toEqual(['p1']);
});

test('administrators can add a user with a chosen role', async ({ page, server }) => {
  await logIn(page, 'admin1', 'admin-password');
  await page.goto('/users');
  await page.getByRole('button', { name: 'Add User' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Full name').fill('Gus Guide');
  await dialog.getByLabel('Username').fill('gus');
  await dialog.getByLabel('Email').fill('gus@example.com');
  await dialog.getByLabel(/^Temporary password/).fill('guide-password');
  await dialog.getByLabel('Role').selectOption('guide');
  await dialog.getByRole('button', { name: 'Add User' }).click();
  await expect(page.getByRole('row').filter({ hasText: '@gus' })).toBeVisible();
  expect(server.accounts.at(-1)).toMatchObject({ username: 'gus', role: 'guide' });
});

test('administrators can reorder trails', async ({ page, server }) => {
  await logIn(page, 'admin1', 'admin-password');
  await page.goto('/trails');
  await expect(page.getByRole('button', { name: /Reorder/ })).toHaveCount(2);
});

test('the Users page is closed to visitors and non-administrators', async ({ page, server }) => {
  await page.goto('/users');
  await expect(page.getByRole('heading', { name: 'Administrators only' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Log in' })).toBeVisible();

  await logIn(page, 'ranger1', 'ranger-password');
  await page.goto('/users');
  await expect(page.getByRole('heading', { name: 'Administrators only' })).toBeVisible();
  await expect(page.getByText('does not have permission')).toBeVisible();
});
