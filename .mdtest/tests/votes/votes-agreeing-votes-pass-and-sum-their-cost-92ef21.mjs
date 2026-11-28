// mdtest-test: tests/votes.md#Votes › agreeing votes pass and sum their cost
// mdtest-hash: afdf7b1db6fab0a39f780fdabb882b63ad0885501283daebd1012336ca24930e
// Compiled by mdtest from tests/votes.md:12. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-votes-agree-'));
try {
  await writeFile(join(dir, 'a.test.md'), '# A\n\n## good\n\nPASS\n\n## bad\n\nnope\n');
  const calls = new Map();
  const verify = async (test) => {
    calls.set(test.name, (calls.get(test.name) ?? 0) + 1);
    await new Promise((r) => setTimeout(r, 10));
    const pass = test.body.includes('PASS');
    return { verdict: { pass, reason: pass ? 'ok' : 'nope', evidence: [] }, costUsd: 0.01, turns: 1, durationMs: 10 };
  };
  const summary = await run({ rootDir: dir, verify, reporter: {}, config: { votes: 3, concurrency: 4 } });
  const results = summary.results;
  const find = (n) => {
    const r = results.find((x) => x.test.name === n);
    assert.ok(r, `result for "${n}" missing; got ${JSON.stringify(results.map((x) => x.test.name))}`);
    return r;
  };
  const good = find('good');
  const bad = find('bad');
  assert.equal(calls.get('good'), 3, 'PASS test calls verify 3 times');
  assert.equal(good.status, 'passed', 'PASS test ends passed');
  assert.equal(good.attempts, 3, 'PASS test attempts is 3');
  assert.equal(good.costUsd.toFixed(2), '0.03', `PASS test costUsd rounds to 0.03 (got ${good.costUsd})`);
  assert.equal(calls.get('bad'), 3, 'nope test calls verify 3 times');
  assert.equal(bad.status, 'failed', 'nope test ends failed');
  assert.equal(bad.verdict?.reason, 'nope', 'nope test reason is nope');
} finally {
  await rm(dir, { recursive: true, force: true });
}
