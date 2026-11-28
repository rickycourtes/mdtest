// mdtest-test: tests/init.md#mdtest init › replaces the npm init placeholder test script
// mdtest-hash: 6cde5f5cbece7f05b3239a99855f3290616cf4718654fb18f156a593f5ac7aba
// Compiled by mdtest from tests/init.md:22. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { init } = await import(pathToFileURL(join(process.cwd(), 'src/init.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-init-placeholder-'));
try {
  await writeFile(join(dir, 'package.json'), JSON.stringify({
    name: 'demo', version: '1.0.0',
    scripts: { test: 'echo "Error: no test specified" && exit 1' },
  }, null, 2) + '\n');
  await init({ rootDir: dir, log: () => {} });
  const pkg = JSON.parse(await readFile(join(dir, 'package.json'), 'utf8'));
  assert.deepEqual(pkg.scripts, { test: 'mdtest' }, `scripts after init: ${JSON.stringify(pkg.scripts)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
