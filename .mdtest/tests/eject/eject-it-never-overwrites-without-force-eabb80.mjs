// mdtest-test: tests/eject.md#Eject › it never overwrites without force
// mdtest-hash: db0c0491f6d187bc613a7274d46c432ee2cb283f14b86e42d96760f3929ed5d6
// Compiled by mdtest from tests/eject.md:31. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, stat, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const { eject } = await imp('src/eject.js');
const { store } = await imp('src/cache.js');
const { collect } = await imp('src/run.js');

const dir = await mkdtemp(join(tmpdir(), 'mdtest-eject-force-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'tests/cart.md'), '# Cart\n\n## totals\n\n### adds up\n\nThe total adds up.\n\n## fails\n\nThis one fails.\n');
  const { config, files } = await collect({ rootDir: dir });
  const tests = files.flatMap((f) => f.tests);
  const addsUp = tests.find((t) => t.name === 'adds up');
  const fails = tests.find((t) => t.name === 'fails');
  assert.ok(addsUp && fails, 'cart.md should have tests "adds up" and "fails"');
  await store(config.rootDir, String(config.cacheDir), addsUp, "console.log('ok');");
  await store(config.rootDir, String(config.cacheDir), fails, "console.log('out'); console.error('boom'); process.exit(3);");

  const log = () => {};
  const outDir = 'out-ejected';
  await eject({ rootDir: dir, outDir, log });

  const snap = async () => {
    const m = new Map();
    const walk = async (d) => {
      for (const e of await readdir(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) await walk(p);
        else { const s = await stat(p); m.set(p, `${s.mtimeMs}|${s.size}|${await readFile(p, 'utf8')}`); }
      }
    };
    await walk(join(dir, outDir));
    return m;
  };
  const before = await snap();
  assert.ok(before.size > 0, 'first eject should write files');
  await new Promise((r) => setTimeout(r, 20));

  let err;
  try { await eject({ rootDir: dir, outDir, log }); } catch (e) { err = e; }
  assert.ok(err, 'second eject without force should reject');
  assert.match(String(err.message), /--force/, `rejection message should contain --force, got: ${err.message}`);
  const after = await snap();
  assert.deepEqual([...after.entries()], [...before.entries()], 'second eject without force should change no file');

  const res = await eject({ rootDir: dir, outDir, log, force: true });
  assert.ok(res && res.written.length > 0, `eject with force should succeed, got ${JSON.stringify(res)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
