// mdtest-test: tests/mutation.md#Mutation check › the mutated copy links node_modules instead of copying it
// mdtest-hash: ade447039da08b791f8e02797f0283b5d9485da7530795aa64179ffbb7aad53b
// Compiled by mdtest from tests/mutation.md:30. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-nm-check-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'tests/t.test.md'), '# T\n\n## uses a package\n\nadd works with the helper package.\n');
  await writeFile(join(dir, 'lib.js'), 'export const add = (a, b) => a + b;\n');
  await writeFile(join(dir, 'package.json'), '{"type":"module"}\n');
  await mkdir(join(dir, 'node_modules/helperpkg'), { recursive: true });
  await writeFile(join(dir, 'node_modules/helperpkg/package.json'), '{"name":"helperpkg","type":"module","main":"index.js"}\n');
  await writeFile(join(dir, 'node_modules/helperpkg/index.js'), 'export const two = 2;\n');

  // Strict script; if the package does not resolve it exits 0 (so it would not fail on the mutant
  // and would not be saved). It only fails on the mutant through the add() assertion.
  const script = `import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
let two;
try { ({ two } = await import('helperpkg')); } catch { process.exit(0); }
const { add } = await import(pathToFileURL(join(process.cwd(), 'lib.js')).href);
assert.equal(add(two, two), 4);
`;
  const base = { costUsd: 0, turns: 1, durationMs: 1 };
  const compile = async () => ({ ...base, verdict: {
    pass: true, reason: 'ok', evidence: [], script,
    mutation: { file: 'lib.js', search: 'a + b', replace: 'a - b' },
  } });
  const verify = async () => ({ ...base, verdict: { pass: true, reason: 'ok', evidence: [] } });
  const out = await run({ rootDir: dir, verify, compile, reporter: {} });
  const results = Array.isArray(out) ? out : (out.results ?? out.testResults ?? out.files?.flatMap((f) => f.results ?? f.tests) ?? []);
  const flat = results.flatMap((r) => r?.results ?? r?.tests ?? [r]);
  const t = flat.find((r) => r && 'status' in r);
  assert.ok(t, `expected a test result, got ${JSON.stringify(out).slice(0, 500)}`);
  assert.equal(t.source, 'compiled', `expected source compiled, got ${t.source} (cacheNote: ${t.cacheNote})`);
  assert.equal(t.cacheNote, undefined, `expected no cacheNote, got ${t.cacheNote}`);
  const files = existsSync(join(dir, '.mdtest')) ? await readdir(join(dir, '.mdtest'), { recursive: true }) : [];
  assert.ok(files.some((f) => /\.m?js$/.test(f)), `expected a saved script under .mdtest/, found ${JSON.stringify(files)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
