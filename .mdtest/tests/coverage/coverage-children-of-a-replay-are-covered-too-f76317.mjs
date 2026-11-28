// mdtest-test: tests/coverage.md#Coverage › children of a replay are covered too
// mdtest-hash: 5b99cb11d275a82f362d502894bde9b713da640052dd129ce1c543e46cfe4d59
// Compiled by mdtest from tests/coverage.md:24. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { run, collect } = await import(pathToFileURL(join(root, 'src/run.js')).href);
const { store } = await import(pathToFileURL(join(root, 'src/cache.js')).href);

const dir = await mkdtemp(join(tmpdir(), 'mdtest-cov-child-'));
try {
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'p', type: 'module' }));
  await writeFile(join(dir, 'src/lib.js'), [
    'export function used() {',
    '  const a = 1;',
    '  const b = 2;',
    '  return a + b;',
    '}',
    '',
    'export function unused() {',
    '  const x = 3;',
    '  const y = 4;',
    '  return x * y;',
    '}',
    '',
  ].join('\n'));
  await writeFile(join(dir, 'tests/t.test.md'), '# T\n\n## child\n\nPASS child\n');

  const { files } = await collect({ rootDir: dir });
  const test = files.flatMap((f) => f.tests)[0];
  assert.ok(test, 'a test is collected');
  const script = [
    "import { spawnSync } from 'node:child_process';",
    "const r = spawnSync(process.execPath, ['--input-type=module', '-e', \"import { unused } from './src/lib.js'; unused();\"], { stdio: 'inherit' });",
    "if (r.status !== 0) throw new Error('child failed: ' + r.status);",
  ].join('\n');
  await store(dir, '.mdtest', test, script);

  const summary = await run({ rootDir: dir, replay: true, reporter: {}, config: { coverage: true } });
  const res = summary.results[0];
  assert.equal(res.status, 'passed', `replay passed: ${res.status} ${res.reason ?? res.error ?? ''}`);
  assert.ok(summary.coverage, 'summary.coverage exists');
  const lib = summary.coverage.files.find((f) => f.path === 'src/lib.js');
  assert.ok(lib, `src/lib.js in coverage: ${JSON.stringify(summary.coverage.files.map((f) => f.path))}`);
  const fn = lib.functions.find((f) => f.name === 'unused');
  assert.ok(fn, `unused listed: ${JSON.stringify(lib.functions)}`);
  assert.ok(fn.count > 0, `unused count above 0, got ${fn.count}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
