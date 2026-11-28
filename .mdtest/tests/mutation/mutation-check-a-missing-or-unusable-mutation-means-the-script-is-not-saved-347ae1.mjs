// mdtest-test: tests/mutation.md#Mutation check › a missing or unusable mutation means the script is not saved
// mdtest-hash: d7d5fa36e6032e733bdd9ec791e778477f481a0d40fe8f67e99356193e832a10
// Compiled by mdtest from tests/mutation.md:24. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);

const strict = `import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { add } = await import(pathToFileURL(join(process.cwd(), 'lib.js')).href);
assert.equal(add(2, 2), 4);
`;

async function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true, recursive: true })) if (e.isFile()) out.push(e.name);
  return out;
}

const cases = {
  'no mutation': undefined,
  'search not in lib.js': { file: 'lib.js', search: 'nope nope', replace: 'x' },
  'outside project': { file: '../x.js', search: 'a + b', replace: 'a - b' },
  'in node_modules': { file: 'node_modules/pkg/index.js', search: 'a + b', replace: 'a - b' },
};

for (const [name, mutation] of Object.entries(cases)) {
  const root = await mkdtemp(join(tmpdir(), 'mdtest-replay-mut-'));
  try {
    await mkdir(join(root, 'tests'));
    await mkdir(join(root, 'node_modules', 'pkg'), { recursive: true });
    await writeFile(join(root, 'node_modules', 'pkg', 'index.js'), 'export const add = (a, b) => a + b;\n');
    await writeFile(join(root, 'package.json'), '{"type":"module"}\n');
    await writeFile(join(root, 'lib.js'), 'export const add = (a, b) => a + b;\n');
    await writeFile(join(root, 'tests', 't.test.md'), '# T\n\n## adds\n\nadd(2, 2) is 4. PASS\n');
    const verify = async () => ({ verdict: { pass: true, reason: 'ok', evidence: [] }, costUsd: 0, turns: 0, durationMs: 0 });
    const compile = async () => ({
      verdict: { pass: true, reason: 'ok', evidence: [], script: strict, ...(mutation ? { mutation } : {}) },
      costUsd: 0, turns: 0, durationMs: 0,
    });
    const summary = await run({ rootDir: root, verify, compile, reporter: {} });
    assert.equal(summary.results.length, 1, `${name}: one result`);
    const r = summary.results[0];
    assert.notEqual(r.source, 'compiled', `${name}: script must not be saved, source=${r.source}`);
    assert.ok(typeof r.cacheNote === 'string' && r.cacheNote.startsWith('Not compiled:'),
      `${name}: cacheNote should start with "Not compiled:", got ${JSON.stringify(r.cacheNote)}`);
    const saved = await listFiles(join(root, '.mdtest'));
    assert.deepEqual(saved, [], `${name}: no file saved under .mdtest/, found ${JSON.stringify(saved)}`);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}
console.log('ok');
