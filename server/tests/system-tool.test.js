import assert from 'node:assert/strict';
import { test } from 'node:test';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readdir, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { referenceStub } from '../scripts/systest-reference-stub.js';

const cwd = fileURLToPath(new URL('..', import.meta.url));
async function execute(url) {
  const directory = await mkdtemp(path.join(os.tmpdir(), 'kts-tool-check-'));
  try {
    const process = spawn(globalThis.process.execPath, ['scripts/system-test.js', '--external', '--only=ST-03'], {
      cwd, env: { ...globalThis.process.env, KTS_API_URL: url, KTS_TEST_DB: 'kts_systest_reference', KTS_SYSTEM_ADMIN_USER: 'tool-admin', KTS_SYSTEM_ADMIN_PASSWORD: 'test-tool-password', KTS_SYSTEM_RESULTS_DIR: directory },
      stdio: 'ignore',
    });
    const timer = setTimeout(() => process.kill(), 25000);
    const [code] = await once(process, 'exit'); clearTimeout(timer);
    const folders = await readdir(directory);
    const report = JSON.parse(await readFile(path.join(directory, folders[0], 'results.json'), 'utf8'));
    return { code, report };
  } finally { await rm(directory, { recursive: true, force: true }); }
}
async function withStub(options, check) {
  const server = referenceStub(options);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  try { await check(`http://127.0.0.1:${server.address().port}/api`); }
  finally { await new Promise(resolve => server.close(resolve)); }
}

test('system runner selection and reports work against reference stub, without claiming KTS validation', async () => {
  await withStub({}, async url => {
    const { code, report } = await execute(url);
    assert.equal(code, 0);
    assert.deepEqual(report.results.map(item => item.test), ['ST-03']);
    assert.equal(report.results[0].result, 'Pass');
    assert.match(report.targetKind, /NOT KTS/);
  });
});

test('reference stub without login produces exit 1 rather than a false pass', async () => {
  await withStub({ login: false }, async url => {
    const { code, report } = await execute(url);
    assert.equal(code, 1);
    assert.equal(report.results[0].result, 'Fail');
  });
});

test('unreachable server produces exit 2 and no fake test failures', async () => {
  const { code, report } = await execute('http://127.0.0.1:1/api');
  assert.equal(code, 2);
  assert.equal(report.results[0].result, 'Blocked');
});
