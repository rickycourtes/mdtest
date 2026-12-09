// mdtest-test: tests/eject.md#Eject › stale and uncompiled tests are skipped and reported
// mdtest-hash: ad28e43ce29c6e58e338681c698172dd76875722521c79a7ddf70cff4eb5b949
// Compiled by mdtest from tests/eject.md:24. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { eject } = await import(pathToFileURL(join(root, 'src/eject.js')).href);
const { store } = await import(pathToFileURL(join(root, 'src/cache.js')).href);
const { collect } = await import(pathToFileURL(join(root, 'src/run.js')).href);

const dir = await mkdtemp(join(tmpdir(), 'mdtest-eject-stale-'));
try {
  await writeFile(join(dir, 'package.json'), '{ "type": "module" }\n');
  await mkdir(join(dir, 'tests'));
  const md = (addsUpBody, third) => `# Cart\n\n## totals\n\n### adds up\n\n${addsUpBody}\n\n## fails\n\nThe cart fails.\n${third ? '\n## third\n\nNever compiled.\n' : ''}`;
  const file = join(dir, 'tests/cart.md');
  await writeFile(file, md('The total adds up.', false));
  const { config, files } = await collect({ rootDir: dir });
  const tests = files.flatMap((f) => f.tests);
  const byName = (n) => tests.find((t) => t.name === n);
  assert.ok(byName('adds up') && byName('fails'), 'setup: tests parsed');
  await store(dir, String(config.cacheDir), byName('adds up'), "console.log('ok'); process.exit(0);");
  await store(dir, String(config.cacheDir), byName('fails'), "console.log('out'); console.error('boom'); process.exit(3);");

  // edit body of adds up, add a third test that never had a script
  await writeFile(file, md('The total adds up, edited.', true));
  const lines = [];
  const r = await eject({ rootDir: dir, outDir: 'out-fresh', log: (l) => lines.push(l) });
  const names = (arr) => arr.map((n) => n.test);
  assert.ok(names(r.stale).some((n) => n.includes('adds up')), `adds up listed under stale; stale=${JSON.stringify(names(r.stale))}`);
  assert.ok(!names(r.ejected).some((n) => n.includes('adds up')), `adds up not under ejected; ejected=${JSON.stringify(names(r.ejected))}`);
  assert.ok(names(r.uncompiled).some((n) => n.includes('third')), `third listed under uncompiled; uncompiled=${JSON.stringify(names(r.uncompiled))}`);

  const out = await readFile(join(dir, 'out-fresh/tests/cart.test.mjs'), 'utf8');
  assert.ok(!out.includes('adds up'), 'output file does not mention adds up');
  assert.ok(!out.includes('"third"') && !out.includes('Never compiled'), 'output file does not mention third');

  const log = lines.join('\n');
  assert.match(log, /^Stale\b/m, `log has a Stale section; log=${log}`);
  assert.match(log, /^Uncompiled\b/m, `log has an Uncompiled section; log=${log}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
