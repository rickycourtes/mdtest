// mdtest-test: tests/eject.md#Eject › the ejected file runs the scripts and reports a failure's output
// mdtest-hash: 632c35f91406b78add2b391c469c268056e3a5e06f63cb7ae70803e1415edd29
// Compiled by mdtest from tests/eject.md:18. Edit the test, not this file.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { eject } = await import(pathToFileURL(join(root, 'src/eject.js')).href);
const { store } = await import(pathToFileURL(join(root, 'src/cache.js')).href);
const { collect } = await import(pathToFileURL(join(root, 'src/run.js')).href);

const dir = await mkdtemp(join(tmpdir(), 'mdtest-eject-run-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'tests/cart.md'), '# Cart\n\n## totals\n\n### adds up\n\nThe total adds up.\n\n## fails\n\nThis one fails.\n');
  const { config, files } = await collect({ rootDir: dir });
  const tests = files.flatMap((f) => f.tests);
  const addsUp = tests.find((t) => t.name === 'adds up');
  const fails = tests.find((t) => t.name === 'fails');
  assert.ok(addsUp && fails, `expected both tests, got ${tests.map((t) => t.fullName)}`);
  const cacheDir = String(config.cacheDir);
  await store(dir, cacheDir, addsUp, "console.log('ok'); process.exit(0);");
  await store(dir, cacheDir, fails, "console.log('out'); console.error('boom'); process.exit(3);");
  const res = await eject({ rootDir: dir, log: () => {} });
  assert.equal(res.ejected.length, 2, `ejected: ${JSON.stringify(res)}`);
  await rm(join(dir, cacheDir), { recursive: true, force: true });

  const env = { ...process.env };
  delete env.NODE_TEST_CONTEXT; delete env.NODE_OPTIONS;
  const r = spawnSync(process.execPath, ['--test', '--test-reporter=tap', 'tests-ejected'], { cwd: dir, encoding: 'utf8', env, timeout: 60_000 });
  const out = (r.stdout ?? '') + (r.stderr ?? '');
  assert.notEqual(r.status, 0, `node --test should exit non-zero, got ${r.status}\n${out}`);
  assert.match(out, /^\s*ok \d+ - adds up/m, `adds up should pass:\n${out}`);
  assert.match(out, /^\s*not ok \d+ - fails/m, `fails should be reported failed:\n${out}`);
  const after = out.slice(out.search(/not ok \d+ - fails/));
  const msg = (after.split(/\n\s*code:|\n\s*stack:/)[0]);
  assert.match(msg, /exited 3/, `fails message should contain "exited 3":\n${msg}`);
  assert.match(msg, /^\s*out\s*$/m, `fails message should contain "out":\n${msg}`);
  assert.match(msg, /^\s*boom\s*$/m, `fails message should contain "boom":\n${msg}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
