// mdtest-test: tests/cache.md#Compiled tests › a full run prunes scripts of removed tests; a filtered run does not
// mdtest-hash: b2e1c79ccc6be20b60844e7900665d6f0881f6223865f09fa5a5667b26dc5409
// Compiled by mdtest from tests/cache.md:39. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readdir, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const scripts = {
  ok: 'process.exit(0);\n',
  bad: "import assert from 'node:assert/strict'; assert.fail('math holds');\n",
  hang: 'setInterval(() => {}, 1000);\n',
};
const compile = async (test) => {
  const body = String(test.body ?? '');
  const name = Object.keys(scripts).find((k) => new RegExp(`\\b${k}\\b`).test(body)) ?? 'ok';
  return { verdict: { pass: body.includes('PASS'), reason: 'fake', evidence: [], script: scripts[name] }, costUsd: 0, turns: 1, durationMs: 0 };
};
const verify = async () => { throw new Error('verify must not be called'); };
const dir = await mkdtemp(join(tmpdir(), 'mdtest-prune-'));
const exists = (p) => access(p).then(() => true, () => false);
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify({ mutationCheck: false }));
  const file = join(dir, 'tests', 't.test.md');
  const opts = { rootDir: dir, verify, compile, reporter: {}, mutationCheck: false };
  await writeFile(file, '# T\n\n## old name\n\nPASS ok\n');
  const r1 = await run(opts);
  const res1 = (r1.results ?? r1.files?.flatMap((f) => f.results ?? f.tests ?? []) ?? [])[0];
  assert.equal(res1?.source, 'compiled', `first run should compile: ${JSON.stringify(res1?.cacheNote)}`);
  const list = async () => (await readdir(join(dir, '.mdtest'), { recursive: true })).filter((f) => f.endsWith('.mjs') || f.endsWith('.js'));
  const before = await list();
  assert.equal(before.length, 1, `expected one compiled script, got ${JSON.stringify(before)}`);
  const old = join(dir, '.mdtest', before[0]);

  await writeFile(file, '# T\n\n## new name\n\nPASS ok\n');
  const r2 = await run({ ...opts, testNamePattern: 'new' });
  assert.deepEqual(r2.pruned, [], `filtered run: pruned should be empty, got ${JSON.stringify(r2.pruned)}`);
  assert.ok(await exists(old), 'filtered run: old script should remain');

  const r3 = await run(opts);
  assert.ok(!(await exists(old)), 'full run: old script should be removed');
  assert.ok(Array.isArray(r3.pruned) && r3.pruned.some((p) => p.endsWith(before[0].split('/').pop())),
    `full run: pruned should list old script, got ${JSON.stringify(r3.pruned)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
