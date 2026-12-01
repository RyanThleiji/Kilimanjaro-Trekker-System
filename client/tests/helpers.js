// Pretends the server knows who is logged in, so page tests do not need a real login.
// role: 'visitor' (nobody logged in), 'public' (new, read-only account), 'ranger', 'staff', 'guide' or 'admin'.
export async function mockSession(page, role = 'visitor') {
  const user = role === 'visitor'
    ? null
    : { id: `${role}-id`, username: role, name: `Test ${role}`, email: `${role}@example.com`, role, isActive: true };
  await page.route('**/api/auth/me', route => route.fulfill({ json: { user } }));
  return user;
}
