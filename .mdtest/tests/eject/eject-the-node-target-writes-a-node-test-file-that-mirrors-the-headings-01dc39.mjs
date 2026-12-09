// mdtest-test: tests/eject.md#Eject › the node target writes a node:test file that mirrors the headings
// mdtest-hash: aaaea659d6278b3233227720edd7c4bbaf0db9a01ca1b1ebe3b78a0790e559ed
// Compiled by mdtest from tests/eject.md:10. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const { eject } = await imp('src/eject.js');
const { store } = await imp('src/cache.js');
const { collect } = await imp('src/run.js');

const dir = await mkdtemp(join(tmpdir(), 'mdtest-eject-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'tests/cart.md'), `# Cart\n\n## totals\n\n### adds up\n\nThe total of 2 and 3 is 5.\nIt is shown in the footer.\n\n## fails\n\nThis one fails on purpose.\n`);
  const { config, files } = await collect({ rootDir: dir });
  const tests = files.flatMap((f) => f.tests);
  const addsUp = tests.find((t) => t.name === 'adds up');
  const fails = tests.find((t) => t.name === 'fails');
  assert.ok(addsUp && fails, 'fixture tests parsed');
  await store(dir, String(config.cacheDir), addsUp, `console.log('ok'); process.exit(0);`);
  await store(dir, String(config.cacheDir), fails, `console.log('out'); console.error('boom'); process.exit(3);`);

  const result = await eject({ rootDir: dir, log: () => {} });
  const out = join(dir, 'tests-ejected/tests/cart.test.mjs');
  assert.ok(existsSync(out), 'tests-ejected/tests/cart.test.mjs exists');
  const src = await readFile(out, 'utf8');
  assert.match(src, /from ['"]node:test['"]/, 'imports node:test');
  const iCart = src.indexOf('describe("Cart"');
  assert.ok(iCart >= 0, 'has describe("Cart"');
  const cartEnd = src.indexOf('\n});', iCart);
  const iTotals = src.indexOf('describe("totals"', iCart);
  assert.ok(iTotals > iCart && iTotals < cartEnd, 'describe("totals" inside describe("Cart"');
  const iIt = src.indexOf('it("adds up"', iTotals);
  assert.ok(iIt > iTotals && iIt < cartEnd, 'it("adds up" inside totals');
  for (const line of addsUp.body.split('\n').filter((l) => l.trim())) {
    assert.ok(new RegExp(`^\\s*// ${line.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, 'm').test(src), `body line as // comment: ${line}`);
  }
  const scripts = join(dir, 'tests-ejected/scripts/tests/cart');
  const copied = existsSync(scripts) ? await readdir(scripts) : [];
  assert.ok(copied.length >= 1, `script copied to tests-ejected/scripts/tests/cart/ (found ${copied})`);
  assert.equal(result.ejected.length, 2, `result lists two ejected tests: ${JSON.stringify(result.ejected)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
