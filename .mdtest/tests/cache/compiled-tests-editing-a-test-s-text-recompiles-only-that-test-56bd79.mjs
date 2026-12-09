// mdtest-test: tests/cache.md#Compiled tests › editing a test's text recompiles only that test
// mdtest-hash: b29903037abf14486876e52f74d9b0aa697d47abf3b929c344fdb56599967f33
// Compiled by mdtest from tests/cache.md:34. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(path.join(process.cwd(), 'src/run.js')).href);

const SCRIPTS = { ok: 'process.exit(0);\n' };
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-recompile-'));
try {
  await fs.mkdir(path.join(dir, 'tests'));
  const file = path.join(dir, 'tests', 't.test.md');
  const write = (a, b) => fs.writeFile(file, `# T\n\n## alpha\n\n${a}\n\n## beta\n\n${b}\n`);
  const calls = [];
  const compile = async (test) => {
    calls.push(test.name);
    const name = /\b(ok|bad|hang)\b/.exec(test.body)?.[1];
    return { verdict: { pass: test.body.includes('PASS'), reason: 'fake', evidence: [], script: SCRIPTS[name] }, costUsd: 0.01, turns: 1, durationMs: 1 };
  };
  const verify = async () => { throw new Error('verify must not be called'); };
  const opts = { rootDir: dir, verify, compile, reporter: {}, config: { mutationCheck: false } };

  await write('PASS ok', 'PASS ok');
  const first = await run(opts);
  const src1 = Object.fromEntries(first.results.map((r) => [r.test.name, r.source]));
  assert.deepEqual(src1, { alpha: 'compiled', beta: 'compiled' }, `first run: both tests compiled, got ${JSON.stringify(src1)}`);

  calls.length = 0;
  await write('PASS ok edited', 'PASS ok');
  const second = await run(opts);
  assert.deepEqual(calls, ['alpha'], `after editing alpha, compile is called once, for alpha; calls: ${JSON.stringify(calls)}`);
  const src2 = Object.fromEntries(second.results.map((r) => [r.test.name, r.source]));
  assert.equal(src2.beta, 'replay', `unedited test replays, got source ${src2.beta}`);
  assert.equal(src2.alpha, 'compiled', `edited test is recompiled, got source ${src2.alpha}`);
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
