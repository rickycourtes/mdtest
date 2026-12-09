// mdtest-test: tests/mutation.md#Mutation check › failing verdicts are not mutation-checked
// mdtest-hash: 56980c6ecc4a764123276ede8da35ea4ba1e493aa65b621c045f7575f44c5974
// Compiled by mdtest from tests/mutation.md:40. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-failverdict-'));
try {
  await mkdir(join(dir, 'tests'));
  await mkdir(join(dir, 'node_modules'));
  await writeFile(join(dir, 'package.json'), '{"type":"module"}\n');
  await writeFile(join(dir, 'lib.js'), 'export const add = (a, b) => a + b;\n');
  await writeFile(join(dir, 'tests/t.test.md'), '# T\n\n## fails\n\nadd works FAIL\n');
  const script = "import { join } from 'node:path';\nimport { pathToFileURL } from 'node:url';\nawait import(pathToFileURL(join(process.cwd(), 'lib.js')).href);\nprocess.exit(1);\n";
  const fake = async () => ({ verdict: { pass: false, reason: 'fails', evidence: [], script }, costUsd: 0 });
  const summary = await run({ rootDir: dir, verify: fake, compile: fake, reporter: {} });
  const results = (summary.files ?? []).flatMap((f) => f.results ?? f.tests ?? []);
  const r = results.length ? results : summary.results;
  assert.equal(r?.length, 1, `expected one result, got ${JSON.stringify(summary).slice(0, 500)}`);
  const res = r[0];
  assert.equal(res.verdict?.pass, false, `verdict should be fail, got ${JSON.stringify(res.verdict)}`);
  assert.equal(res.source, 'compiled', `source should be compiled, got ${res.source} (cacheNote: ${res.cacheNote})`);
  assert.ok(res.script, 'saved script path missing');
  assert.ok(res.script.startsWith('.mdtest'), `script should be under .mdtest/, got ${res.script}`);
  const saved = await readFile(join(dir, res.script), 'utf8');
  assert.ok(saved.includes('process.exit(1)'), 'saved file should be the script');
} finally {
  await rm(dir, { recursive: true, force: true });
}
