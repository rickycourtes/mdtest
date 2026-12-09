// mdtest-test: tests/run.md#Running tests › retries only when no verdict came back, and times out slow tests
// mdtest-hash: 28cd9e153affb0a24ed92702090abb883ce8cfb3d6611453f812b51b71c79ec0
// Compiled by mdtest from tests/run.md:46. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-retry-'));
// AbortSignal.timeout timers are unref'd; keep the loop alive while waiting.
const keepAlive = setInterval(() => {}, 1000);
try {
  await writeFile(join(dir, 't.test.md'), '# S\n\n## flaky\n\nFLAKY PASS\n\n## slow\n\nSLOW\n');
  const calls = new Map();
  const verify = async (test, options) => {
    const n = (calls.get(test.fullName) ?? 0) + 1;
    calls.set(test.fullName, n);
    if (test.body.includes('FLAKY')) {
      if (n === 1) return { error: 'overloaded', costUsd: 0.01 };
      return { verdict: { pass: true, reason: 'ok', evidence: [] }, costUsd: 0.01 };
    }
    await new Promise((resolve) => {
      if (options.signal.aborted) return resolve();
      options.signal.addEventListener('abort', () => resolve(), { once: true });
    });
    return { error: 'aborted', costUsd: 0.01 };
  };
  const summary = await run({ rootDir: dir, verify, reporter: {}, config: { retries: 1, timeout: 50 } });
  const by = Object.fromEntries(summary.results.map((r) => [r.test.fullName, r]));
  const flaky = by['S › flaky'];
  const slow = by['S › slow'];
  assert.ok(flaky, `flaky test missing; got ${Object.keys(by)}`);
  assert.ok(slow, `slow test missing; got ${Object.keys(by)}`);
  assert.equal(flaky.status, 'passed', `flaky status: ${flaky.status}`);
  assert.equal(flaky.attempts, 2, `flaky attempts: ${flaky.attempts}`);
  assert.equal(slow.status, 'failed', `slow status: ${slow.status}`);
  assert.match(String(slow.error), /Timed out after 50 ms/, `slow error: ${slow.error}`);
} finally {
  clearInterval(keepAlive);
  await rm(dir, { recursive: true, force: true });
}
