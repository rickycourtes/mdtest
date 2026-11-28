// mdtest-test: tests/cache.md#Compiled tests › a custom verify without compile keeps the old behaviour
// mdtest-hash: d6ac78889f12537b3cc77eac17b708d72e59ca282a072c04ec3f7703ffe9e11e
// Compiled by mdtest from tests/cache.md:52. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { run } = await import(pathToFileURL(path.join(process.cwd(), 'src/run.js')).href);
const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-nocompile-'));
try {
  await fs.mkdir(path.join(dir, 'tests'));
  await fs.writeFile(path.join(dir, 'tests/t.test.md'), '# T\n\n## one\n\nPASS ok\n\n## two\n\nfails bad\n\n## three\n\nPASS ok again\n');
  const called = [];
  const verify = async (test) => { called.push(test.name ?? test.title); return { pass: test.body.includes('PASS'), reason: 'fake', evidence: [] }; };
  const out = await run({ rootDir: dir, verify, reporter: {} });
  const results = out.results ?? out.tests ?? out.files?.flatMap(f => f.tests ?? f.results);
  assert.ok(Array.isArray(results), 'results array found: ' + JSON.stringify(Object.keys(out)));
  assert.equal(results.length, 3, 'three results');
  assert.equal(called.length, 3, 'verify called for every test, got ' + called.length);
  for (const r of results) assert.equal(r.source, 'claude', `result source is claude, got ${r.source}`);
  const exists = await fs.stat(path.join(dir, '.mdtest')).then(() => true, () => false);
  if (exists) {
    const files = await fs.readdir(path.join(dir, '.mdtest'), { recursive: true });
    assert.deepEqual(files, [], 'nothing written under .mdtest/');
  }
} finally { await fs.rm(dir, { recursive: true, force: true }); }
