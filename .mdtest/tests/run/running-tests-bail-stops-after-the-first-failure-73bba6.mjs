// mdtest-test: tests/run.md#Running tests › bail stops after the first failure
// mdtest-hash: 2e89fade7d755c932e60a45bdec8390dc1d3a919e52b082ed05497652b0cc17f
// Compiled by mdtest from tests/run.md:31. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-bail-'));
try {
  await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify({ concurrency: 1 }));
  await writeFile(join(dir, 't.test.md'), '# S\n\n## a\n\nno\n\n## b\n\nPASS\n\n## c\n\nPASS\n');
  let calls = 0;
  const verify = async (test) => {
    calls++;
    const costUsd = 0.01;
    if (test.body.includes('ERROR')) return { error: 'boom', costUsd };
    return { verdict: { pass: test.body.includes('PASS'), reason: 'nope' }, costUsd };
  };
  const s = await run({ rootDir: dir, verify, reporter: {}, bail: true, config: { concurrency: 1 } });
  assert.equal(calls, 1, `verify should be called once, was called ${calls} times`);
  assert.equal(s.bailed, true, `bailed should be true, got ${s.bailed}`);
  const statuses = s.results.map((r) => [r.test.name ?? r.test.fullName, r.status]);
  assert.deepEqual(s.results.map((r) => r.status), ['failed', 'skipped', 'skipped'], `statuses: ${JSON.stringify(statuses)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
