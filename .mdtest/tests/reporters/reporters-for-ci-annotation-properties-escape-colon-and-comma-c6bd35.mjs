// mdtest-test: tests/reporters.md#Reporters for CI › annotation properties escape colon and comma
// mdtest-hash: 4e60199c07e44b1d5a2dede4f3f84f45677c75c0e017b7d8b47fd536f5c97222
// Compiled by mdtest from tests/reporters.md:40. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { run } = await import(pathToFileURL(join(root, 'src/run.js')).href);
const { githubAnnotations } = await import(pathToFileURL(join(root, 'src/reporter.js')).href);

const dir = await mkdtemp(join(tmpdir(), 'mdtest-ann-colon-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'tmp', type: 'module' }));
  await writeFile(join(dir, 'tests', 'x:y.md'), '# S\n\n## a: b, c\n\nno\n');
  const verify = async (test) => test.body.includes('PASS')
    ? { verdict: { pass: true, reason: 'ok', evidence: [] }, costUsd: 0, turns: 0, durationMs: 0 }
    : { verdict: { pass: false, reason: 'bad 100%\r\nsecond: line, x', evidence: ['ev1'] }, costUsd: 0, turns: 0, durationMs: 0 };
  const summary = await run({ rootDir: dir, verify, reporter: {} });
  const lines = githubAnnotations(summary);
  assert.equal(lines.length, 1, `expected one annotation line, got ${JSON.stringify(lines)}`);
  const line = lines[0];
  const file = /file=([^,]*),/.exec(line)?.[1];
  assert.ok(file && file.endsWith('x%3Ay.md') && (file === 'x%3Ay.md' || file.endsWith('/x%3Ay.md')), `file property should be x%3Ay.md, got ${file} in ${line}`);
  assert.ok(line.includes('title=S › a%3A b%2C c::'), `title should be "S › a%3A b%2C c": ${line}`);
  assert.ok(line.includes('%0D'), `message should escape \\r as %0D: ${JSON.stringify(line)}`);
  assert.ok(!/[\r\n]/.test(line), `line must contain no raw newline: ${JSON.stringify(line)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
