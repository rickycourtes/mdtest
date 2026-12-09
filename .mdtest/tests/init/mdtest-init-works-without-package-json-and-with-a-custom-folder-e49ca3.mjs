// mdtest-test: tests/init.md#mdtest init › works without package.json and with a custom folder
// mdtest-hash: 115dcd600b00d8a3a5e6ccf05b08c7a59788bd36bda8592b6954d981556086ae
// Compiled by mdtest from tests/init.md:27. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { init } = await import(pathToFileURL(join(root, 'src/init.js')).href);
const { collect } = await import(pathToFileURL(join(root, 'src/run.js')).href);

const dir = await mkdtemp(join(tmpdir(), 'mdtest-init-spec-'));
try {
  const written = await init({ rootDir: dir, testDir: 'spec', log: () => {} });
  assert.deepEqual([...written].sort(), ['mdtest.config.json', 'spec/example.md', 'spec/setup.md'].sort(),
    `init should return config, spec/setup.md, spec/example.md; got ${JSON.stringify(written)}`);
  assert.equal(existsSync(join(dir, 'package.json')), false, 'init must not create package.json');
  const { files } = await collect({ rootDir: dir });
  const found = files.map((f) => f.file.replace(/\\/g, '/'));
  assert.deepEqual(found, ['spec/example.md'], `collect should find only spec/example.md; got ${JSON.stringify(found)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
