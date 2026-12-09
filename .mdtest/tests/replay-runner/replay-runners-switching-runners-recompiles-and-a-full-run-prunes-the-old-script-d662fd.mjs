// mdtest-test: tests/replay-runner.md#Replay runners › switching runners recompiles and a full run prunes the old script
// mdtest-hash: 2e333381373f6df80596bee472a1e938748c55d6665e91bf29d521420ac7f6b5
// Compiled by mdtest from tests/replay-runner.md:37. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';

const root = process.cwd();
const { run, collect } = await import(pathToFileURL(join(root, 'src/run.js')).href);
const { specHash, scriptPath, RUNNERS, COMPILE_VERSION } = await import(pathToFileURL(join(root, 'src/cache.js')).href);

const SCRIPTS = {
  python: { pyok: 'import sys\nsys.exit(0)\n' },
  node: { pyok: 'process.exit(0);\n' },
};
const verify = async () => { throw new Error('verify must not be called'); };
const makeCompile = (calls) => async (test, options) => {
  calls.push({ name: test.fullName, runner: options?.runner?.name });
  const pass = test.body.includes('PASS');
  const rn = options?.runner?.name ?? 'node';
  const script = SCRIPTS[rn]?.pyok ?? SCRIPTS.node.pyok;
  return { verdict: { pass, reason: 'fake', evidence: [], script }, costUsd: 0 };
};

const dir = await mkdtemp(join(tmpdir(), 'mdtest-runner-switch-'));
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify({ mutationCheck: false }));
  const file = join(dir, 'tests', 'a.md');
  const md = (runner) => `---\nreplayRunner: ${runner}\n---\n# Suite\n\n## one\n\nPASS pyok\n`;

  // 1. compile with python
  await writeFile(file, md('python'));
  let calls = [];
  let s = await run({ rootDir: dir, verify, compile: makeCompile(calls), reporter: {} });
  assert.equal(calls.length, 1, `first run should compile once, got ${calls.length}`);
  const allFiles = [];
  const walk = (d) => { for (const n of readdirSync(d)) { const p = join(d, n); statSync(p).isDirectory() ? walk(p) : allFiles.push(p); } };
  walk(join(dir, '.mdtest'));
  const py = allFiles.filter((p) => p.endsWith('.py'));
  assert.equal(py.length, 1, `expected one .py script after python compile, got ${JSON.stringify(allFiles)}`);
  const pyRel = py[0].slice(dir.length + 1);

  // 2. switch to node: compile called again, pruned lists .py
  await writeFile(file, md('node'));
  calls = [];
  s = await run({ rootDir: dir, verify, compile: makeCompile(calls), reporter: {} });
  assert.equal(calls.length, 1, `switching to node should call compile again, got ${calls.length} calls`);
  assert.equal(calls[0].runner, 'node', `compile runner after switch: ${calls[0].runner}`);
  assert.ok(Array.isArray(s.pruned), `pruned is not an array: ${JSON.stringify(s.pruned)}`);
  assert.ok(s.pruned.some((p) => p === pyRel || p.endsWith(pyRel) || pyRel.endsWith(p)),
    `pruned should list old .py script ${pyRel}, got ${JSON.stringify(s.pruned)}`);
  assert.ok(!existsSync(py[0]), 'old .py script should be deleted');

  // 3. legacy node hash
  const files = await collect({ rootDir: dir });
  const test = (Array.isArray(files) ? files : files.files).flatMap((f) => f.tests)[0];
  const legacy = createHash('sha256').update(JSON.stringify({ v: COMPILE_VERSION, name: test.fullName, context: test.context, body: test.body })).digest('hex');
  assert.equal(specHash(test, RUNNERS.node), legacy, 'specHash with node runner should equal legacy sha256 of {v,name,context,body}');
  assert.equal(specHash(test), legacy, 'specHash default (node) should equal legacy hash');

  // a legacy-written node script is not recompiled
  const rel = scriptPath('.mdtest', test, RUNNERS.node);
  await writeFile(join(dir, rel), `// mdtest-test: ${test.fullName}\n// mdtest-hash: ${legacy}\n\nprocess.exit(0);\n`);
  calls = [];
  s = await run({ rootDir: dir, verify, compile: makeCompile(calls), reporter: {} });
  assert.equal(calls.length, 0, `legacy node script should not be recompiled, got ${calls.length} compile calls`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log('ok');
