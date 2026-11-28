// mdtest-test: tests/votes.md#Votes › disagreeing votes fail and list each verdict
// mdtest-hash: 18b92a59e9f0cd3f7d010a7f80619d48fdcb6d6f3f6fe70e2fb5287d8772f34d
// Compiled by mdtest from tests/votes.md:19. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(path.join(process.cwd(), 'src/run.js')).href);
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-votes-flip-'));
try {
  await fs.writeFile(path.join(dir, 'a.test.md'), '# A\n\n## flip\n\nFLIP\n');
  const calls = {};
  const verify = async (test) => {
    const n = (calls[test.name] = (calls[test.name] || 0) + 1);
    await new Promise((r) => setTimeout(r, 10));
    const body = test.body ?? '';
    if (body.includes('PASS')) return { verdict: { pass: true, reason: 'ok', evidence: [] }, costUsd: 0.01, turns: 1, durationMs: 10 };
    if (body.includes('FLIP') && n % 2 === 1) return { verdict: { pass: true, reason: 'ok', evidence: [] }, costUsd: 0.01, turns: 1, durationMs: 10 };
    return { verdict: { pass: false, reason: 'nope', evidence: [] }, costUsd: 0.01, turns: 1, durationMs: 10 };
  };
  const out = await run({ rootDir: dir, verify, compile: false, reporter: {}, config: { votes: 3, concurrency: 4 } });
  const results = out.results ?? out.files?.flatMap((f) => f.results ?? f.tests) ?? out;
  const r = (Array.isArray(results) ? results : []).find((x) => x.test?.body?.includes('FLIP'));
  assert.ok(r, `FLIP test result not found: ${JSON.stringify(out.results, (k, v) => (k === "test" ? v?.name : v)).slice(0, 800)}`);
  assert.equal(r.status, 'failed', 'FLIP test should end failed');
  const reason = r.verdict?.reason ?? '';
  const head = 'The 3 votes disagree (2 pass, 1 fail):';
  assert.ok(reason.startsWith(head), `reason should start with "${head}", got: ${JSON.stringify(reason)}`);
  const lines = reason.slice(head.length).split('\n').map((l) => l.trim()).filter(Boolean);
  assert.deepEqual(lines, ['1. pass — ok', '2. fail — nope', '3. pass — ok'], 'one line per vote in call order');
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
