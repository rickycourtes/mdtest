// mdtest-test: tests/run.md#Running tests › reports statuses, sums cost and fails the run on failure
// mdtest-hash: 81162dc9f5d78a554c1b3679cd37775f5694c572c10564afda5e5479bb06490e
// Compiled by mdtest from tests/run.md:10. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { run } = await import(pathToFileURL(path.join(root, 'src/run.js')).href);
const { defaultReporter, toJSON } = await import(pathToFileURL(path.join(root, 'src/reporter.js')).href);

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-run-status-'));
try {
  await fs.writeFile(path.join(dir, 't.test.md'), [
    '# S', '',
    '## good', '', 'PASS', '',
    '## bad', '', 'no', '',
    '## todo: later', '', 'something', '',
    '## skip: off', '', 'something', '',
    '## broken', '', 'ERROR', '',
  ].join('\n'));
  const verify = async (test) => {
    const body = String(test.body ?? '');
    if (body.includes('ERROR')) return { error: 'boom', costUsd: 0.01, turns: 1, durationMs: 1 };
    const pass = body.includes('PASS');
    return { verdict: { pass, reason: pass ? 'ok' : 'nope', evidence: [] }, costUsd: 0.01, turns: 1, durationMs: 1 };
  };
  const id = (s) => String(s);
  const color = new Proxy({}, { get: () => id });
  let output = '';
  const write = (s) => { output += s; };
  const summary = await run({ rootDir: dir, verify, reporter: defaultReporter({ write, color }) });

  const st = Object.fromEntries(summary.results.map((r) => [r.test.name, r.status]));
  assert.deepEqual(st, { good: 'passed', bad: 'failed', later: 'todo', off: 'skipped', broken: 'failed' }, `statuses: ${JSON.stringify(st)}`);
  assert.equal(summary.success, false, 'success should be false');
  assert.equal(summary.costUsd.toFixed(2), '0.03', `cost: ${summary.costUsd}`);

  const has = (s) => assert.ok(output.includes(s), `output should contain ${JSON.stringify(s)}\n---\n${output}`);
  has(' FAIL  t.test.md');
  has('✓ good');
  has('● S › bad\n\n    nope');
  has('● S › broken\n\n    boom');
  assert.match(output, /Tests:.*2 failed, 1 skipped, 1 todo, 1 passed, 5 total/, `Tests line\n${output}`);
  has('Test Suites: 1 failed, 1 total');

  const json = toJSON(summary);
  assert.equal(json.numFailedTests, 2, `numFailedTests: ${json.numFailedTests}`);
  const asserts = json.testResults.flatMap((f) => f.assertionResults);
  const off = asserts.find((a) => a.title === 'off');
  assert.ok(off, 'skipped assertion "off" present');
  assert.equal(off.status, 'pending', `skipped status: ${off.status}`);
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
