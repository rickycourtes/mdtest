// mdtest-test: tests/eject.md#Eject › jest and vitest targets, and bad targets
// mdtest-hash: 3806b5e7f546c8567eb19b1d397617590235b2b6bee2102b1572bce8fe3c6f37
// Compiled by mdtest from tests/eject.md:36. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const imp = (p) => import(pathToFileURL(resolve(root, p)).href);
const { eject } = await imp('src/eject.js');
const { store } = await imp('src/cache.js');
const { collect } = await imp('src/run.js');

const dir = await mkdtemp(join(tmpdir(), 'mdtest-eject-targets-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'tests', 'cart.md'),
    '# Cart\n\n## totals\n\n### adds up\n\nThe total adds up.\n\n## fails\n\nThis one fails.\n');
  const { config, files } = await collect({ rootDir: dir });
  const tests = files.flatMap((f) => f.tests);
  const byName = Object.fromEntries(tests.map((t) => [t.name, t]));
  assert.ok(byName['adds up'] && byName['fails'], 'fixture tests parsed: ' + tests.map((t) => t.name));
  await store(dir, String(config.cacheDir), byName['adds up'], "console.log('ok');\n");
  await store(dir, String(config.cacheDir), byName['fails'], "console.log('out'); console.error('boom'); process.exit(3);\n");
  const log = () => {};

  // jest
  await eject({ rootDir: dir, to: 'jest', outDir: 'out-jest', log });
  const jestFile = join(dir, 'out-jest', 'tests', 'cart.test.js');
  assert.ok(existsSync(jestFile), 'jest: cart.test.js written');
  const jestSrc = await readFile(jestFile, 'utf8');
  assert.match(jestSrc, /\brequire\(/, 'jest: file uses require');
  const pkgPath = join(dir, 'out-jest', 'package.json');
  assert.ok(existsSync(pkgPath), 'jest: outDir/package.json written');
  const pkg = JSON.parse(await readFile(pkgPath, 'utf8'));
  assert.equal(pkg.type, 'commonjs', 'jest: package.json type');

  // vitest
  await eject({ rootDir: dir, to: 'vitest', outDir: 'out-vitest', log });
  const vFile = join(dir, 'out-vitest', 'tests', 'cart.test.mjs');
  assert.ok(existsSync(vFile), 'vitest: cart.test.mjs written');
  const vSrc = await readFile(vFile, 'utf8');
  assert.match(vSrc, /import\s+[^;]*from\s+['"]vitest['"]/, 'vitest: imports from vitest');

  // mocha
  await assert.rejects(
    eject({ rootDir: dir, to: 'mocha', outDir: 'out-mocha', log }),
    (e) => { assert.match(String(e?.message), /node, jest, vitest/, 'mocha: message names targets'); return true; },
    'mocha: eject rejects',
  );
  console.log('ok');
} finally {
  await rm(dir, { recursive: true, force: true });
}
