import assert from 'node:assert/strict';
import { test } from 'node:test';
import { burnPasswordCheck, hashPassword, passwordProblem, verifyPassword } from '../services/password.js';

test('a password is stored as a salted hash and verifies only with the right password', async () => {
  const hash = await hashPassword('correct horse battery');
  assert.match(hash, /^scrypt\$16384\$8\$1\$.+\$.+/);
  assert.ok(!hash.includes('correct horse battery'));
  assert.equal(await verifyPassword('correct horse battery', hash), true);
  assert.equal(await verifyPassword('wrong password', hash), false);
  assert.equal(await verifyPassword('', hash), false);
});

test('the same password hashes differently each time (random salt)', async () => {
  const [a, b] = await Promise.all([hashPassword('same-password-1'), hashPassword('same-password-1')]);
  assert.notEqual(a, b);
  assert.equal(await verifyPassword('same-password-1', a), true);
  assert.equal(await verifyPassword('same-password-1', b), true);
});

test('verifyPassword rejects damaged or unexpected stored values instead of throwing', async () => {
  for (const stored of [undefined, null, '', 'plain-text', 'scrypt$1$1$1$a$b', 'bcrypt$x$y', 'scrypt$16384$8$1$$']) {
    assert.equal(await verifyPassword('anything-here', stored), false);
  }
  assert.equal(await verifyPassword(undefined, await hashPassword('abcdefgh')), false);
  assert.equal(await verifyPassword({ $ne: 1 }, await hashPassword('abcdefgh')), false);
});

test('password rules: 8 to 128 characters, text only', () => {
  assert.equal(passwordProblem('12345678'), null);
  assert.equal(passwordProblem('x'.repeat(128)), null);
  assert.match(passwordProblem('1234567'), /at least 8/);
  assert.match(passwordProblem('x'.repeat(129)), /at most 128/);
  assert.match(passwordProblem(undefined), /required/);
  assert.match(passwordProblem(12345678), /required/);
});

test('burnPasswordCheck does the same work as a real check and resolves', async () => {
  await assert.doesNotReject(burnPasswordCheck('whatever-password'));
});
