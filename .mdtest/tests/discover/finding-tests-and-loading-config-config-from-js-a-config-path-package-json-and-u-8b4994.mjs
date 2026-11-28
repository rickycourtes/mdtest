// mdtest-test: tests/discover.md#Finding tests and loading config › config from JS, a --config path, package.json, and unknown keys
// mdtest-hash: bea5144d718844846a409b03fa07b845d5bc4d044ade80c734183079804143e0
// Compiled by mdtest from tests/discover.md:25. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { collect } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const base = await mkdtemp(join(tmpdir(), 'mdtest-config-'));
const md = '# Suite\n\n## a test\n\nPASS\n';
const put = async (root, rel, text) => {
  await mkdir(join(root, rel, '..'), { recursive: true });
  await writeFile(join(root, rel), text);
};
const names = (r) => r.files.map((f) => f.file).sort();
try {
  // 1. JS config
  const p1 = join(base, 'p1');
  await put(p1, 'mdtest.config.js', 'export default { testDir: "spec", model: "claude-sonnet-5-5" };\n');
  await put(p1, 'spec/a.md', md);
  await put(p1, 'tests/ignored.md', md);
  const r1 = await collect({ rootDir: p1 });
  assert.equal(r1.config.model, 'claude-sonnet-5-5', 'JS config: config.model');
  assert.deepEqual(names(r1), ['spec/a.md'], 'JS config: only spec/a.md found');

  // 2. configPath with rootDir relative to config folder
  const p2 = join(base, 'p2');
  await put(p2, 'config/mdtest.json', JSON.stringify({ rootDir: '..', testDir: 'checks' }));
  await put(p2, 'checks/a.md', md);
  const r2 = await collect({ rootDir: p2, configPath: 'config/mdtest.json' });
  assert.deepEqual(names(r2), ['checks/a.md'], 'configPath: finds checks/a.md');
  await assert.rejects(collect({ rootDir: p2, configPath: 'config/missing.json' }), /Config file not found/, 'missing configPath rejects');

  // 3. unknown key
  const p3 = join(base, 'p3');
  await put(p3, 'mdtest.config.json', JSON.stringify({ $schema: './schema.json', modle: 'x' }));
  await put(p3, 'tests/a.md', md);
  await assert.rejects(collect({ rootDir: p3 }), (e) => {
    assert.match(e.message, /Unknown option in mdtest\.config\.json: modle/, `unknown key message: ${e.message}`);
    return true;
  });

  // 4. package.json
  const p4 = join(base, 'p4');
  await put(p4, 'package.json', JSON.stringify({ name: 'x', mdtest: { testDir: '.' } }));
  await put(p4, 'a.md', md);
  const r4 = await collect({ rootDir: p4 });
  assert.ok(names(r4).includes('a.md'), `package.json: finds a.md, got ${JSON.stringify(names(r4))}`);
} finally {
  await rm(base, { recursive: true, force: true });
}
console.log('ok');
