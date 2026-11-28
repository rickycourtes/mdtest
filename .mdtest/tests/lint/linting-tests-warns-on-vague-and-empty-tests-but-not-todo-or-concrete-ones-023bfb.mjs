// mdtest-test: tests/lint.md#Linting tests › warns on vague and empty tests, but not todo or concrete ones
// mdtest-hash: b0a5371d86a45e1887cf6ba90ef8343c4250aadfe307d31f8941895b8eca6713
// Compiled by mdtest from tests/lint.md:22. Edit the test, not this file.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdtest-lint-'));
try {
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests/x.md'),
    '# S\n## vague\nIt works correctly and handles errors properly.\n## empty\n## todo: later\n## concrete\n`add(40, 2)` returns `42`.\n## loads\nThe page loads as expected.\n');
  const r = spawnSync(process.execPath, [path.join(root, 'bin/mdtest.js'), 'lint', '--rootDir', dir], { cwd: root, encoding: 'utf8', timeout: 60000 });
  const out = (r.stdout || '') + (r.stderr || '');
  assert.equal(r.status, 1, `exit code should be 1, got ${r.status}\n${out}`);
  const lines = out.split('\n').map(l => l.trimEnd()).filter(l => l.trim());
  const warn = lines.filter(l => / — /.test(l));
  const re = /^(\S+:\d+)  (.+?)  — (.+)$/;
  for (const l of warn) assert.match(l, re, `line not in form "file:line  test name  — why": ${l}`);
  const of = (loc, name) => warn.filter(l => l.startsWith(`${loc}  ${name}  — `)).map(l => l.match(re)[3]);
  const noConcrete = w => /no concrete value, code span, command, file path or number/.test(w);
  const vague = of('tests/x.md:2', 'S › vague');
  assert.equal(vague.filter(noConcrete).length, 1, `vague: one no-concrete warning\n${out}`);
  for (const p of ['"works correctly"', '"handles errors"', '"properly"'])
    assert.equal(vague.filter(w => w.includes(p)).length, 1, `vague: one warning for ${p}\n${out}`);
  const empty = of('tests/x.md:4', 'S › empty');
  assert.ok(empty.some(w => w.includes('empty test')), `empty: "empty test" warning\n${out}`);
  const loads = of('tests/x.md:8', 'S › loads');
  assert.ok(loads.some(noConcrete), `loads: no-concrete warning\n${out}`);
  assert.ok(loads.some(w => w.includes('"as expected"')), `loads: "as expected" warning\n${out}`);
  assert.ok(!/later|concrete/.test(out.replace(/no concrete value/g, '')), `nothing should mention later or concrete tests\n${out}`);
  assert.equal(lines[lines.length - 1], '7 warnings in 3 tests', `last line\n${out}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
