// mdtest-test: tests/reporters.md#Reporters for CI › watch decides what to re-run
// mdtest-hash: d089bb6d3b7de93c5aeb5792dae82fb5a55b30b4c037d0db0803034f36c7ca8d
// Compiled by mdtest from tests/reporters.md:53. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const src = (f) => pathToFileURL(join(process.cwd(), 'src', f)).href;
const { plan } = await import(src('watch.js'));
const { loadConfig } = await import(src('discover.js'));

const dir = await mkdtemp(join(tmpdir(), 'mdtest-watch-plan-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await mkdir(join(dir, 'src'), { recursive: true });
  await writeFile(join(dir, 'tests/t.test.md'),
    '# S\n\n## good\n\nPASS\n\n## bad\n\nno\n\n## todo: later\n\n## skip: off\n\nPASS\n');
  await writeFile(join(dir, 'tests/setup.md'), 'Setup context.\n');
  await writeFile(join(dir, 'src/cart.js'), 'export const x = 1;\n');
  const config = await loadConfig(dir);

  const a = await plan(config, ['tests/t.test.md']);
  assert.deepEqual(a.tests, ['tests/t.test.md'], `test change: tests = ${JSON.stringify(a.tests)}`);
  assert.equal(a.replay, false, `test change: replay = ${a.replay}`);

  const b = await plan(config, ['tests/setup.md']);
  assert.equal(b.tests, 'all', `setup change: tests = ${JSON.stringify(b.tests)}`);

  const c = await plan(config, ['src/cart.js']);
  assert.ok(c.tests == null || (Array.isArray(c.tests) && c.tests.length === 0), `code change: tests = ${JSON.stringify(c.tests)}`);
  assert.equal(c.replay, true, `code change: replay = ${c.replay}`);

  const d = await plan(config, ['tests/t.test.md', 'src/cart.js']);
  assert.deepEqual(d.tests, ['tests/t.test.md'], `both: tests = ${JSON.stringify(d.tests)}`);
  assert.equal(d.replay, true, `both: replay = ${d.replay}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
