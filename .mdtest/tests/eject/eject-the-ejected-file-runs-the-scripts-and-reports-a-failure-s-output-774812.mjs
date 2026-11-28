// mdtest-test: tests/eject.md#Eject › the ejected file runs the scripts and reports a failure's output
// mdtest-hash: 1705d930961ac7ed156681d3c1ee46ad175c7e903278b3c9e2098bd065b119dd
// Compiled by mdtest from tests/eject.md:18. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { spawnSync } from 'node:child_process';

const root = process.cwd();
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const { eject } = await imp('src/eject.js');
const { store } = await imp('src/cache.js');
const { collect } = await imp('src/run.js');

const dir = await mkdtemp(join(tmpdir(), 'mdtest-eject-run-'));
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'tests/cart.md'), '# Cart\n\n## totals\n\n### adds up\n\nThe total adds up.\n\n## fails\n\nThis one fails.\n');
  const { config, files } = await collect({ rootDir: dir });
  const tests = files.flatMap((f) => f.tests);
  const byName = Object.fromEntries(tests.map((t) => [t.name, t]));
  assert.ok(byName['adds up'] && byName['fails'], `expected tests "adds up" and "fails", got ${tests.map((t) => t.name)}`);
  await store(config.rootDir, String(config.cacheDir), byName['adds up'], "console.log('ok'); process.exit(0);");
  await store(config.rootDir, String(config.cacheDir), byName['fails'], "process.stdout.write('out\\n'); process.stderr.write('boom\\n'); process.exitCode = 3;");
  const res = await eject({ rootDir: dir, log: () => {} });
  assert.equal(res.ejected.length, 2, `expected 2 ejected, got ${JSON.stringify(res)}`);
  await rm(join(dir, '.mdtest'), { recursive: true, force: true });

  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests-ejected/tests/cart.test.mjs'], {
    cwd: dir, encoding: 'utf8', timeout: 60_000,
    env: { ...process.env, NODE_TEST_CONTEXT: undefined },
  });
  const out = r.stdout + r.stderr;
  assert.notEqual(r.status, 0, `node --test should exit non-zero, got ${r.status}\n${out}`);
  assert.match(r.stdout, /^\s*ok \d+ - adds up\s*$/m, `"adds up" should pass:\n${out}`);
  assert.match(r.stdout, /^\s*not ok \d+ - fails\s*$/m, `"fails" should be reported failed:\n${out}`);
  const idx = r.stdout.search(/^\s*not ok \d+ - fails\s*$/m);
  const block = r.stdout.slice(idx);
  for (const s of ['exited 3', 'out', 'boom']) {
    assert.ok(block.includes(s), `failure message of "fails" should contain ${JSON.stringify(s)}:\n${block}`);
  }
} finally {
  await rm(dir, { recursive: true, force: true });
}
