// mdtest-test: tests/init.md#mdtest init › works without package.json and with a custom folder
// mdtest-hash: ae623b562d01e3abbe3c8f06ca838c3a5c9c27e3fd7450397b30a2e17d192b05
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
