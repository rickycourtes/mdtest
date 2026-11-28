// mdtest-test: tests/reporters.md#Reporters for CI › JUnit failures carry reason and evidence, and skips are marked
// mdtest-hash: 38e7b3c2bf920aa1d5f60090b019cd2c4a0a1419c1ae193d253228bcb867ccdc
// Compiled by mdtest from tests/reporters.md:18. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { run } = await import(pathToFileURL(path.join(root, 'src/run.js')).href);
const { toJUnit } = await import(pathToFileURL(path.join(root, 'src/reporter.js')).href);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdtest-junit-'));
try {
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests/t.test.md'),
    '# S\n\n## good\n\nPASS\n\n## bad\n\nno\n\n## todo: later\n\nlater body\n\n## skip: off\n\noff body\n');
  const verify = async (test) => {
    const body = test.body ?? test.text ?? '';
    return body.includes('PASS')
      ? { verdict: { pass: true, reason: 'ok', evidence: [] }, costUsd: 0, turns: 0 }
      : { verdict: { pass: false, reason: 'bad 100%\nsecond: line, x', evidence: ['ev1'] }, costUsd: 0, turns: 0 };
  };
  const summary = await run({ rootDir: dir, verify, reporter: {} });
  const xmlOut = toJUnit(summary);
  const cases = {};
  for (const m of xmlOut.matchAll(/<testcase\b[^>]*name="([^"]*)"[^>]*?(\/>|>([\s\S]*?)<\/testcase>)/g)) cases[m[1]] = m;
  for (const n of ['S › good', 'S › bad', 'S › later', 'S › off']) assert.ok(cases[n], `testcase ${n} missing in:\n${xmlOut}`);
  const bad = cases['S › bad'][3] ?? '';
  const fm = bad.match(/<failure\b[^>]*message="([^"]*)"[^>]*>([\s\S]*?)<\/failure>/);
  assert.ok(fm, `S › bad has a failure element: ${bad}`);
  assert.ok(fm[1].includes('bad 100%&#10;second: line, x'), `failure message holds reason with &#10;: ${fm[1]}`);
  const text = fm[2];
  const i = text.indexOf('bad 100%\nsecond: line, x');
  const j = text.indexOf('Evidence:');
  const k = text.indexOf('- ev1');
  assert.ok(i >= 0 && j > i && k > j, `failure text holds reason then Evidence: then - ev1: ${JSON.stringify(text)}`);
  for (const n of ['S › later', 'S › off']) assert.match(cases[n][3] ?? '', /<skipped\b/, `${n} contains skipped`);
  assert.equal(cases['S › good'][2], '/>', `S › good has no child element: ${cases['S › good'][0]}`);
  const r = summary.files[0].results.find((x) => x.test.fullName === 'S › good');
  r.durationMs = 1500;
  const sr = summary.results.find((x) => x.test.fullName === 'S › good');
  if (sr) sr.durationMs = 1500;
  const x2 = toJUnit(summary);
  const good = x2.match(/<testcase\b[^>]*name="S › good"[^>]*>/)[0];
  assert.match(good, /time="1\.500"/, `1500 ms shows time="1.500": ${good}`);
  for (const m of x2.matchAll(/time="([^"]*)"/g)) assert.match(m[1], /^\d+\.\d{3}$/, `time in seconds: ${m[1]}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
