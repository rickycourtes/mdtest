// mdtest-test: tests/cache.md#Compiled tests › replay never calls Claude and fails tests that have no script
// mdtest-hash: 378140966105731ceb5621daf91d365b812f40f56984e5e317dc2d881f3613c3
// Compiled by mdtest from tests/cache.md:45. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-replay-'));
const scripts = {
  ok: 'process.exit(0);\n',
  bad: "import assert from 'node:assert/strict';\nassert.fail('math holds');\n",
  hang: 'setInterval(() => {}, 1000);\n',
};
const verify = async () => { throw new Error('verify must not be called'); };
let compileCalls = 0;
const compile = async (test) => {
  compileCalls++;
  const body = test.body;
  const name = Object.keys(scripts).find((k) => new RegExp(`\\b${k}\\b`).test(body));
  return { verdict: { pass: body.includes('PASS'), reason: 'fake', evidence: [], script: scripts[name] }, costUsd: 0, turns: 1, durationMs: 1 };
};
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'package.json'), '{"type":"module"}\n');
  const tfile = join(dir, 'tests/t.test.md');
  await writeFile(tfile, '# T\n\n## compiled one\n\nPASS ok\n');
  await writeFile(join(dir, 'tests/n.test.md'), '---\ncompile: false\n---\n# N\n\n## no compile\n\nPASS ok\n');
  const config = { mutationCheck: false };
  await run({ rootDir: dir, verify, compile, reporter: {}, config, patterns: ['tests/t.test.md'] });
  assert.equal(compileCalls, 1, 'first run should compile the test');
  await writeFile(tfile, '# T\n\n## compiled one\n\nPASS ok\n\n## never compiled\n\nPASS ok\n');
  const res = await run({ rootDir: dir, verify, replay: true, reporter: {}, config });
  const all = res.files.flatMap((f) => f.results);
  const find = (n) => { const r = all.find((x) => x.test.name === n); assert.ok(r, `no result for ${n}`); return r; };
  const c = find('compiled one');
  assert.equal(c.source, 'replay', `compiled test should replay, got source ${c.source}`);
  assert.equal(c.status, 'passed', `compiled test status: ${c.status}`);
  const n = find('never compiled');
  assert.equal(n.status, 'failed', `uncompiled test status: ${n.status}`);
  assert.ok(typeof n.error === 'string' && n.error.startsWith('Not compiled:'), `error should start with Not compiled:, got ${n.error}`);
  assert.ok(n.error.includes('--replay'), `error should contain --replay, got ${n.error}`);
  const s = find('no compile');
  assert.equal(s.status, 'skipped', `compile:false test status: ${s.status}`);
  assert.equal(compileCalls, 1, 'replay run must not call compile');
} finally {
  await rm(dir, { recursive: true, force: true });
}
