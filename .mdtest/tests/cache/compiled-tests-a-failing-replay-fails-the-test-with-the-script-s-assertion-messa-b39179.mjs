// mdtest-test: tests/cache.md#Compiled tests › a failing replay fails the test with the script's assertion message
// mdtest-hash: 3dad935cb56c4f27f8fab52a2bd050130f54389c26a0d677d7fc05675b68c863
// Compiled by mdtest from tests/cache.md:21. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const SCRIPTS = {
  ok: 'process.exit(0);\n',
  bad: "import assert from 'node:assert/strict';\nthrow new assert.AssertionError({ message: 'math holds' });\n",
  hang: 'setInterval(() => {}, 1000);\n',
};
const dir = await mkdtemp(join(tmpdir(), 'mdtest-cache-fail-'));
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'tests/t.test.md'), '# Suite\n\n## t\n\nFAIL bad\n');
  let compiles = 0;
  const compile = async (test) => {
    compiles++;
    const body = test.body ?? '';
    const name = Object.keys(SCRIPTS).find((k) => new RegExp(`\\b${k}\\b`).test(body));
    return { verdict: { pass: body.includes('PASS'), reason: 'fake', evidence: [], script: SCRIPTS[name] }, costUsd: 0.01, turns: 1, durationMs: 1 };
  };
  const verify = async () => { throw new Error('verify must not be called'); };
  const opts = { rootDir: dir, verify, compile, reporter: {}, config: { mutationCheck: false } };
  const first = await run(opts);
  const r1 = first.results[0];
  assert.equal(r1.source, 'compiled', `first run source should be compiled, got ${r1.source} (${r1.cacheNote ?? ''})`);
  assert.equal(r1.status, 'failed', `first run status should be failed, got ${r1.status}`);
  const second = await run(opts);
  const r2 = second.results[0];
  assert.equal(r2.status, 'failed', `second run status should be failed, got ${r2.status}`);
  assert.equal(r2.source, 'replay', `second run source should be replay, got ${r2.source}`);
  const reason = r2.verdict?.reason ?? '';
  assert.ok(reason.includes('math holds'), `second run reason should contain "math holds", got ${JSON.stringify(reason)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
