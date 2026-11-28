// mdtest-test: tests/mutation.md#Mutation check › a script that still passes on the mutated code is not saved
// mdtest-hash: 96d2705b2c5bb8f8a043d2ffd101c111db88ee4623af516038045d751ba108c2
// Compiled by mdtest from tests/mutation.md:18. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-mut-vacuous-'));
async function walk(d) {
  let out = [];
  let entries;
  try { entries = await readdir(d, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const p = join(d, e.name);
    if (e.isDirectory()) out = out.concat(await walk(p)); else out.push(p);
  }
  return out;
}
try {
  await mkdir(join(dir, 'tests'));
  await mkdir(join(dir, 'node_modules'));
  await writeFile(join(dir, 'lib.js'), 'export const add = (a, b) => a + b;\n');
  await writeFile(join(dir, 'tests/t.test.md'), '# T\n\n## vacuous\n\nPASS vacuous script\n');
  const script = "import { join } from 'node:path';\nimport { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(join(process.cwd(), 'lib.js')).href);\nprocess.exit(0);\n";
  const compile = async () => ({
    verdict: { pass: true, reason: 'ok', evidence: [], script, mutation: { file: 'lib.js', search: 'a + b', replace: 'a - b' } },
    costUsd: 0,
  });
  const verify = async () => { throw new Error('verify must not be called'); };
  const summary = await run({ rootDir: dir, verify, compile, reporter: {} });
  assert.equal(summary.results.length, 1, 'one result');
  const r = summary.results[0];
  assert.equal(r.status, 'passed', `status should be passed, got ${r.status} (${r.error ?? ''})`);
  assert.equal(r.source, 'claude', `source should be claude, got ${r.source}`);
  assert.equal(typeof r.cacheNote, 'string', `cacheNote missing: ${r.cacheNote}`);
  assert.ok(r.cacheNote.startsWith('Not compiled:'), `cacheNote should start with "Not compiled:": ${r.cacheNote}`);
  assert.ok(r.cacheNote.includes("can't fail"), `cacheNote should mention "can't fail": ${r.cacheNote}`);
  const files = await walk(join(dir, '.mdtest'));
  assert.deepEqual(files, [], `no file should be under .mdtest/, found ${files.join(', ')}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
