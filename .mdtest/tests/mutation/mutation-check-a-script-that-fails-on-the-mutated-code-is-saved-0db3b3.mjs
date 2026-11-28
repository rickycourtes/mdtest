// mdtest-test: tests/mutation.md#Mutation check › a script that fails on the mutated code is saved
// mdtest-hash: b2aadab367e1a2e384a6d1168e0b9efad0d2ca087b74fc0dc656a57767be0eef
// Compiled by mdtest from tests/mutation.md:11. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);

const LIB = 'export const add = (a, b) => a + b;\n';
const SCRIPT = `import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { add } = await import(pathToFileURL(join(process.cwd(), 'lib.js')).href);
assert.equal(add(2, 2), 4);
`;

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(p)));
    else out.push(p);
  }
  return out;
}
const mutants = async () => new Set((await readdir(tmpdir())).filter((n) => n.startsWith('mdtest-mutant-')));

const root = await mkdtemp(join(tmpdir(), 'mdtest-replay-mut-saved-'));
try {
  await mkdir(join(root, 'tests'), { recursive: true });
  await mkdir(join(root, 'node_modules'), { recursive: true });
  await writeFile(join(root, 'lib.js'), LIB);
  await writeFile(join(root, 'package.json'), '{"type":"module"}\n');
  await writeFile(join(root, 'tests', 't.test.md'), '# T\n\n## adds\n\nadd(2, 2) is 4.\n');

  const before = await mutants();
  const fake = async () => ({
    verdict: {
      pass: true, reason: 'ok', evidence: [], script: SCRIPT,
      mutation: { file: 'lib.js', search: 'a + b', replace: 'a - b' },
    },
    costUsd: 0,
  });
  const summary = await run({ rootDir: root, verify: fake, compile: fake, reporter: {} });
  assert.equal(summary.results.length, 1, 'expected one test result');
  const r = summary.results[0];
  assert.equal(r.source, 'compiled', `source should be compiled, got ${r.source} (cacheNote: ${r.cacheNote})`);
  assert.equal(r.cacheNote, undefined, `cacheNote should be absent, got ${r.cacheNote}`);
  const files = await walk(join(root, '.mdtest'));
  assert.ok(files.length > 0, 'a script file should exist under .mdtest/');
  if (r.script) assert.ok(existsSync(join(root, r.script)), `saved script ${r.script} should exist`);
  assert.equal(await readFile(join(root, 'lib.js'), 'utf8'), LIB, 'lib.js must be unchanged');

  // Folders created during the run that still exist (allow other parallel runs' transient ones to vanish).
  let left = [...(await mutants())].filter((n) => !before.has(n));
  for (let i = 0; i < 20 && left.length; i++) {
    await new Promise((res) => setTimeout(res, 100));
    const now = await mutants();
    left = left.filter((n) => now.has(n));
  }
  assert.deepEqual(left, [], 'no mdtest-mutant- folder should be left in the temp dir');
} finally {
  await rm(root, { recursive: true, force: true });
}
