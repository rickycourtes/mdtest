// mdtest-test: tests/votes.md#Votes › fix mode takes one vote
// mdtest-hash: be7d518cecbf8000d74e4a0b230c3060acfb2c016c4c76bf82ee2bfc98cf88b1
// Compiled by mdtest from tests/votes.md:46. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-fixvote-'));
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'tests', 'a.md'), '# A\n\n## one\n\nPASS\n');
  const calls = {};
  const verify = async (test) => {
    calls[test.fullName] = (calls[test.fullName] ?? 0) + 1;
    await new Promise((r) => setTimeout(r, 10));
    const pass = test.body.includes('PASS');
    return { verdict: { pass, reason: pass ? 'ok' : 'nope', evidence: [] }, costUsd: 0.01, turns: 1, durationMs: 10 };
  };
  await run({ rootDir: dir, verify, reporter: {}, fix: true, config: { votes: 3 } });
  const names = Object.keys(calls);
  assert.equal(names.length, 1, `expected one test checked, got ${JSON.stringify(calls)}`);
  assert.equal(calls[names[0]], 1, `fix mode with votes 3: verify calls = ${calls[names[0]]}, expected 1`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
