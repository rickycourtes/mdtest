// mdtest-test: tests/votes.md#Votes › votes share the run's concurrency
// mdtest-hash: 8dcd24b6283542fe4b7785a1825643c8f683c14e04504b1ad9b315da66294ee4
// Compiled by mdtest from tests/votes.md:26. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-votes-conc-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'tests', 'a.md'), '# A\n\n## one\n\nPASS one\n\n## two\n\nPASS two\n');
  let calls = 0, inFlight = 0, maxInFlight = 0;
  const counts = new Map();
  const verify = async (test) => {
    calls++;
    const name = test.fullName ?? test.name;
    const n = (counts.get(name) ?? 0) + 1;
    counts.set(name, n);
    inFlight++;
    maxInFlight = Math.max(maxInFlight, inFlight);
    try {
      await new Promise((r) => setTimeout(r, 10));
      const body = test.body ?? '';
      const pass = body.includes('PASS') || (body.includes('FLIP') && n % 2 === 1);
      return { verdict: { pass, reason: pass ? 'ok' : 'nope', evidence: [] }, costUsd: 0.01 };
    } finally {
      inFlight--;
    }
  };
  await run({ rootDir: dir, verify, reporter: {}, config: { votes: 3, concurrency: 2 } });
  assert.equal(calls, 6, `verify should be called 6 times, was ${calls}`);
  assert.ok(maxInFlight <= 2, `at most 2 verify calls in flight, saw ${maxInFlight}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
