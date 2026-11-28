// mdtest-test: tests/reporters.md#Reporters for CI › replay-only skips tests that were never compiled
// mdtest-hash: d3a7bc0a0ec7aac25a63b7360957ebaf0ea46a26621919ff56807e8393094234
// Compiled by mdtest from tests/reporters.md:70. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(path.join(process.cwd(), 'src/run.js')).href);
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-skipuncompiled-'));
try {
  await fs.mkdir(path.join(dir, 'tests'));
  await fs.writeFile(path.join(dir, 'tests/t.test.md'),
    '# S\n\n## good\n\nPASS\n\n## bad\n\nno\n\n## todo: later\n\n## skip: off\n\nPASS\n');
  let calls = 0;
  const verify = async (test) => {
    calls++;
    return test.body.includes('PASS')
      ? { pass: true, reason: 'ok', evidence: [] }
      : { pass: false, reason: 'bad 100%\nsecond: line, x', evidence: ['ev1'] };
  };
  const s1 = await run({ rootDir: dir, verify, reporter: {}, replay: true, skipUncompiled: true });
  assert.equal(calls, 0, `skipUncompiled: verify should never be called, called ${calls}`);
  const r1 = s1.results.filter((r) => ['good', 'bad'].includes(r.test.name));
  assert.equal(r1.length, 2, `expected good and bad results, got ${JSON.stringify(s1.results.map((r) => r.test.name))}`);
  for (const r of r1) assert.equal(r.status, 'skipped', `skipUncompiled: ${r.test.name} status ${r.status}`);
  assert.equal(s1.success, true, `skipUncompiled: success should be true, got ${s1.success}`);

  const s2 = await run({ rootDir: dir, verify, reporter: {}, replay: true });
  assert.equal(calls, 0, `replay without skipUncompiled: verify called ${calls}`);
  const r2 = s2.results.filter((r) => ['good', 'bad'].includes(r.test.name));
  assert.equal(r2.length, 2);
  for (const r of r2) {
    assert.equal(r.status, 'failed', `no skipUncompiled: ${r.test.name} status ${r.status}`);
    assert.match(String(r.error), /Not compiled/, `no skipUncompiled: ${r.test.name} error ${r.error}`);
  }
  assert.equal(s2.success, false, `no skipUncompiled: success should be false`);
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
