// mdtest-test: tests/reporters.md#Reporters for CI › annotations are one error line per failure
// mdtest-hash: b1f1ef88d775230da51f187b1aea076541cea15611aa7ed620ca6c00539820ca
// Compiled by mdtest from tests/reporters.md:32. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { run } = await import(pathToFileURL(path.join(root, 'src/run.js')).href);
const { githubAnnotations } = await import(pathToFileURL(path.join(root, 'src/reporter.js')).href);
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-gh-'));
const verify = async (test) => test.body.includes('PASS')
  ? { verdict: { pass: true, reason: 'ok', evidence: [] }, costUsd: 0, turns: 0, durationMs: 0 }
  : { verdict: { pass: false, reason: 'bad 100%\nsecond: line, x', evidence: ['ev1'] }, costUsd: 0, turns: 0, durationMs: 0 };
try {
  await fs.mkdir(path.join(dir, 'tests'));
  const md = '# S\n\n## good\n\nPASS\n\n## bad\n\nno\n\n## todo: later\n\n## skip: off\n\nPASS\n';
  await fs.writeFile(path.join(dir, 'tests/t.test.md'), md);
  const badLine = md.split('\n').indexOf('## bad') + 1;
  const summary = await run({ rootDir: dir, verify, reporter: {} });
  const bad = summary.results.find((r) => r.test.fullName === 'S › bad');
  assert.ok(bad, 'S › bad result exists');
  assert.equal(bad.status, 'failed', 'bad fails');
  const line = bad.test.line;
  assert.ok(line === badLine, `line of bad should be ${badLine}, got ${line}`);
  const msg = 'bad 100%25%0Asecond: line, x%0A%0AEvidence:%0A- ev1';
  const lines = githubAnnotations(summary);
  assert.deepEqual(lines, [`::error file=tests/t.test.md,line=${line},title=S › bad::${msg}`], 'one annotation line for S › bad');
  const mapped = githubAnnotations(summary, { file: (f) => 'sub/' + f });
  assert.deepEqual(mapped, [`::error file=sub/tests/t.test.md,line=${line},title=S › bad::${msg}`], 'file mapper applied');
  const okSummary = { ...summary, files: summary.files.map((f) => ({ ...f, results: f.results.filter((r) => r.status !== 'failed') })), results: summary.results.filter((r) => r.status !== 'failed') };
  assert.deepEqual(githubAnnotations(okSummary), [], 'no failures gives no lines');
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
