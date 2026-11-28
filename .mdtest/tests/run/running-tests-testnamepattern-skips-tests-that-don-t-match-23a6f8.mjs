// mdtest-test: tests/run.md#Running tests › testNamePattern skips tests that don't match
// mdtest-hash: 7a04ff997c5ac3be0bad7c1503aec7cdc958befef6dd23c7d813f328ab3a5d6a
// Compiled by mdtest from tests/run.md:26. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-tnp-'));
try {
  await writeFile(join(dir, 't.test.md'), '# S\n\n## alpha\n\nPASS\n\n## beta\n\nPASS\n');
  const calls = [];
  const verify = async (test) => {
    calls.push(test.fullName);
    if (test.body.includes('ERROR')) return { error: 'boom' };
    return { pass: test.body.includes('PASS'), reason: 'nope', costUsd: 0.01 };
  };
  const summary = await run({ rootDir: dir, verify, reporter: {}, testNamePattern: 'alp' });
  assert.deepEqual(calls, ['S › alpha'], `verify should be called only for S › alpha, got ${JSON.stringify(calls)}`);
  const beta = summary.results.find((r) => r.test.fullName === 'S › beta');
  assert.ok(beta, 'beta result missing');
  assert.equal(beta.status, 'skipped', `beta status should be skipped, got ${beta.status}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
