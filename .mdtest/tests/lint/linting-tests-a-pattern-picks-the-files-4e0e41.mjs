// mdtest-test: tests/lint.md#Linting tests › a pattern picks the files
// mdtest-hash: 143be098f17fadd236d026136fecab232e862df2297f381873a366a979dd28ed
// Compiled by mdtest from tests/lint.md:38. Edit the test, not this file.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdtest-lint-pattern-'));
try {
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests/x.md'), [
    '# S', '## vague', 'It works correctly and handles errors properly.', '## empty',
    '## todo: later', '## concrete', '`add(40, 2)` returns `42`.', '## loads', 'The page loads as expected.', '',
  ].join('\n'));
  fs.writeFileSync(path.join(dir, 'tests/ok.md'), '# T\n## fine\nPrints `ok` and exits 0.\n');
  const r = spawnSync(process.execPath, [path.join(process.cwd(), 'bin/mdtest.js'), 'lint', 'ok', '--rootDir', dir],
    { cwd: process.cwd(), encoding: 'utf8', timeout: 30000 });
  const out = (r.stdout || '') + (r.stderr || '');
  assert.ok(out.includes('No lint warnings.'), `expected "No lint warnings." in output, got:\n${out}`);
  assert.equal(r.status, 0, `expected exit 0, got ${r.status}; output:\n${out}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
