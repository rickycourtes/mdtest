// mdtest-test: tests/reporters.md#Reporters for CI › watch re-runs after a debounce and ignores noise
// mdtest-hash: dd66c78ebcb1a97702a4656edebd50801544f6630b3280b288f903041e3a9c7d
// Compiled by mdtest from tests/reporters.md:61. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const { watch } = await import(pathToFileURL(resolve(process.cwd(), 'src/watch.js')).href);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const body = '# S\n\n## good\n\nPASS\n\n## bad\n\nno\n\n## todo: later\n\n## skip: off\n\nx\n';

const rootDir = await mkdtemp(join(tmpdir(), 'mdtest-watch-'));
const ac = new AbortController();
try {
  for (const d of ['tests', 'src', 'node_modules/x', '.mdtest']) await mkdir(join(rootDir, d), { recursive: true });
  await writeFile(join(rootDir, 'tests/t.test.md'), body);
  await sleep(200);
  const jobs = [];
  const runOnce = async (job) => { jobs.push(job); };
  let resolved = false;
  const p = watch({ rootDir, debounceMs: 50, signal: ac.signal, runOnce, log: () => {} }).then(() => { resolved = true; });
  await sleep(300);
  await writeFile(join(rootDir, 'tests/t.test.md'), body + '\n');
  await writeFile(join(rootDir, 'src/cart.js'), 'export const x = 1;\n');
  await writeFile(join(rootDir, 'node_modules/x/y.js'), '1');
  await writeFile(join(rootDir, '.mdtest/a'), '1');
  await sleep(800);

  assert.equal(jobs.length, 2, `runOnce should be called twice, got ${JSON.stringify(jobs)}`);
  const [a, b] = jobs;
  assert.ok(Array.isArray(a.patterns) && a.patterns.length > 0, `first job patterns: ${JSON.stringify(a)}`);
  const matches = (f) => a.patterns.some((s) => new RegExp(s).test(f));
  assert.ok(matches('tests/t.test.md'), `first job patterns should match tests/t.test.md: ${JSON.stringify(a.patterns)}`);
  for (const f of ['src/cart.js', 'tests/other.test.md', 'tests/t.test.md.bak', 'xtests/t.test.md', 'node_modules/x/y.js', '.mdtest/a'])
    assert.ok(!matches(f), `first job patterns should not match ${f}: ${JSON.stringify(a.patterns)}`);
  assert.equal(a.replay, false, `first job replay: ${JSON.stringify(a)}`);
  assert.equal(b.patterns, null, `second job patterns: ${JSON.stringify(b)}`);
  assert.equal(b.replay, true, `second job replay: ${JSON.stringify(b)}`);

  ac.abort();
  await Promise.race([p, sleep(1000)]);
  assert.ok(resolved, 'watch should resolve after aborting the signal');
} finally {
  ac.abort();
  await rm(rootDir, { recursive: true, force: true });
}
