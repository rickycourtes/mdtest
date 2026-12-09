// mdtest-test: tests/lint.md#Linting tests › --max-warnings sets how many are allowed
// mdtest-hash: a3f66e5c757dcd51868fd55be758cf10275f6163f8ff9bad655b43dd0c3b808b
// Compiled by mdtest from tests/lint.md:33. Edit the test, not this file.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = process.cwd();
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdtest-lint-maxw-'));
try {
  fs.mkdirSync(path.join(dir, 'tests'));
  fs.writeFileSync(path.join(dir, 'tests', 'x.md'), [
    '# S', '## vague', 'It works correctly and handles errors properly.', '## empty',
    '## todo: later', '## concrete', '`add(40, 2)` returns `42`.', '## loads',
    'The page loads as expected.', '',
  ].join('\n'));
  const run = (n) => spawnSync(process.execPath, [path.join(root, 'bin/mdtest.js'), 'lint', '--rootDir', dir, '--max-warnings', String(n)], { cwd: root, encoding: 'utf8', timeout: 30000 });
  const r7 = run(7);
  assert.equal(r7.status, 0, `--max-warnings 7 should exit 0, got ${r7.status}\n${r7.stdout}${r7.stderr}`);
  const r6 = run(6);
  assert.equal(r6.status, 1, `--max-warnings 6 should exit 1, got ${r6.status}\n${r6.stdout}${r6.stderr}`);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
