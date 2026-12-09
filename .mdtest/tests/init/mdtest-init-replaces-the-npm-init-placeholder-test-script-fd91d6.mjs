// mdtest-test: tests/init.md#mdtest init › replaces the npm init placeholder test script
// mdtest-hash: e88dba59536a118800e37c892c4fe0c5b095de4b3043959008e881624036d6e4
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
