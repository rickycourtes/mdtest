// mdtest-test: tests/reporters.md#Reporters for CI › JUnit has a testsuite per file and a testcase per test
// mdtest-hash: f9b82f3d6dacb9d4578ec37f9b7c6d7758330aeabad6124e6557d9b3f92946ed
// Compiled by mdtest from tests/reporters.md:11. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const src = (p) => pathToFileURL(path.join(process.cwd(), p)).href;
const { run } = await import(src('src/run.js'));
const { toJUnit } = await import(src('src/reporter.js'));
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-junit-'));
try {
  await fs.mkdir(path.join(dir, 'tests'));
  await fs.writeFile(path.join(dir, 'tests/t.test.md'),
    '# S\n\n## good\n\nPASS\n\n## bad\n\nno\n\n## todo: later\n\n## skip: off\n\nPASS\n');
  const verify = async (test) => /PASS/.test(test.body)
    ? { verdict: { pass: true, reason: 'ok', evidence: [] }, costUsd: 0 }
    : { verdict: { pass: false, reason: 'bad 100%\nsecond: line, x', evidence: ['ev1'] }, costUsd: 0 };
  const summary = await run({ rootDir: dir, verify, reporter: {} });
  const x = toJUnit(summary);
  assert.ok(x.startsWith('<?xml'), 'starts with <?xml: ' + x.slice(0, 40));
  // well-formed: tag balance check
  const stack = [];
  const body = x.replace(/^<\?xml[^>]*\?>/, '');
  for (const m of body.matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|<|&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g)) {
    if (m[0] === '<' || m[0] === '&') assert.fail('malformed markup near index ' + m.index + ': ' + body.slice(m.index, m.index + 40));
    if (m[1]) assert.equal(stack.pop(), m[2], 'well-formed: closing ' + m[2]);
    else if (!m[4]) stack.push(m[2]);
  }
  assert.deepEqual(stack, [], 'well-formed: unclosed tags');
  const root = x.match(/<testsuites\b[^>]*>/)?.[0];
  assert.ok(root, 'root testsuites');
  assert.match(root, /\btests="4"/, 'tests="4": ' + root);
  assert.match(root, /\bfailures="1"/, 'failures="1": ' + root);
  assert.match(root, /\bskipped="2"/, 'skipped="2": ' + root);
  const suites = [...x.matchAll(/<testsuite\b[^>]*>/g)].map((m) => m[0]);
  assert.equal(suites.length, 1, 'one testsuite');
  assert.match(suites[0], /\bname="[^"]*t\.test\.md"/, 'testsuite named after file: ' + suites[0]);
  const cases = [...x.matchAll(/<testcase\b[^>]*>/g)].map((m) => m[0]);
  assert.equal(cases.length, 4, 'four testcases');
  const names = cases.map((c) => c.match(/\bname="([^"]*)"/)?.[1]);
  assert.deepEqual(names, ['S › good', 'S › bad', 'S › later', 'S › off'], 'testcase names');
  for (const c of cases) assert.match(c, /\bline="\d+"/, 'testcase has line: ' + c);
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
