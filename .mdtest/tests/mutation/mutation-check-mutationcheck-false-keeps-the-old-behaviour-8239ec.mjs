// mdtest-test: tests/mutation.md#Mutation check › mutationCheck: false keeps the old behaviour
// mdtest-hash: b919cce17197215f096d2fd2a7a8de56ddbdf4097ff2692495976cb082d8d28a
// Compiled by mdtest from tests/mutation.md:35. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-mutcheck-off-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await mkdir(join(dir, 'node_modules'), { recursive: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify({ type: 'module' }));
  await writeFile(join(dir, 'lib.js'), 'export const add = (a, b) => a + b;\n');
  await writeFile(join(dir, 'tests/t.test.md'), '# T\n\n## vacuous\n\nadd works.\n');
  const script = "import { pathToFileURL } from 'node:url';\nimport { join } from 'node:path';\nawait import(pathToFileURL(join(process.cwd(), 'lib.js')).href);\nprocess.exit(0);\n";
  const compile = async () => ({ verdict: { pass: true, reason: 'ok', evidence: [], script }, costUsd: 0 });
  const summary = await run({ rootDir: dir, verify: compile, compile, reporter: {}, config: { mutationCheck: false } });
  assert.equal(summary.results.length, 1, 'one test result');
  const r = summary.results[0];
  assert.equal(r.source, 'compiled', `source should be compiled, got ${r.source} (cacheNote: ${r.cacheNote})`);
  assert.ok(r.script, 'result has a saved script path');
  await access(join(dir, r.script)).catch(() => assert.fail(`saved script file missing: ${r.script}`));
} finally {
  await rm(dir, { recursive: true, force: true });
}
