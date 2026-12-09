// mdtest-test: tests/init.md#mdtest init › scaffolds tests, config and an npm script in a Node project
// mdtest-hash: 929c972f4832ed2c77129535311c664aad1afb15df7df1ab0e2b513e2b8637d1
// Compiled by mdtest from tests/init.md:6. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { init } = await import(pathToFileURL(join(root, 'src/init.js')).href);
const { collect } = await import(pathToFileURL(join(root, 'src/run.js')).href);

const dir = await mkdtemp(join(tmpdir(), 'mdtest-init-'));
try {
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'shop', scripts: { test: 'jest' } }, null, 4) + '\n');
  const log = () => {};
  const written = await init({ rootDir: dir, log });
  assert.deepEqual(written, ['mdtest.config.json', 'tests/setup.md', 'tests/example.md', 'package.json'], 'init return list');

  const config = JSON.parse(await readFile(join(dir, 'mdtest.config.json'), 'utf8'));
  assert.equal(config.testDir, 'tests', 'config testDir');
  assert.match(String(config.$schema), /node_modules\/.+\/schema\.json$/, `config $schema: ${config.$schema}`);

  const raw = await readFile(join(dir, 'package.json'), 'utf8');
  const pkg = JSON.parse(raw);
  assert.equal(pkg.scripts['test:md'], 'mdtest', 'scripts["test:md"]');
  assert.equal(pkg.scripts.test, 'jest', 'scripts.test kept');
  assert.match(raw, /^ {4}"name"/m, `4-space indent kept: ${raw}`);
  assert.doesNotMatch(raw, /^ {2}"/m, `no 2-space top-level indent: ${raw}`);

  const { files } = await collect({ rootDir: dir });
  assert.deepEqual(files.map((f) => f.file), ['tests/example.md'], 'collected files');
  const tests = files[0].tests;
  const runs = tests.filter((t) => t.mode === 'run');
  const todos = tests.filter((t) => t.mode === 'todo');
  assert.equal(tests.length, 2, `test count: ${tests.map((t) => t.mode)}`);
  assert.equal(runs.length, 1, 'one run test');
  assert.equal(todos.length, 1, 'one todo test');
  assert.ok(runs[0].body.includes('`shop`'), `run test body mentions \`shop\`: ${runs[0].body}`);
  assert.equal(runs[0].context.length, 2, `run test context entries: ${runs[0].context.length}`);

  const again = await init({ rootDir: dir, log });
  assert.deepEqual(again, [], 'second init writes nothing');
} finally {
  await rm(dir, { recursive: true, force: true });
}
