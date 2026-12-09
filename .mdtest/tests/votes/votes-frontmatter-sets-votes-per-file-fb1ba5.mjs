// mdtest-test: tests/votes.md#Votes › frontmatter sets votes per file
// mdtest-hash: f59402fe8c058b7f481abaa7baa196718faa1bf063b1731e543999d014c94d1e
// Compiled by mdtest from tests/votes.md:31. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdir, mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-votes-fm-'));
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'tests', 'two.md'), '---\nvotes: 2\n---\n# Two\n\n## t2\n\nPASS here.\n');
  await writeFile(join(dir, 'tests', 'one.md'), '# One\n\n## t1\n\nPASS here.\n');
  const calls = {};
  const verify = async (test) => {
    const n = (calls[test.fullName] = (calls[test.fullName] ?? 0) + 1);
    await new Promise((r) => setTimeout(r, 10));
    const body = test.body ?? '';
    let pass = body.includes('PASS');
    if (body.includes('FLIP')) pass = n % 2 === 1;
    return { verdict: { pass, reason: pass ? 'ok' : 'nope', evidence: [] }, costUsd: 0.01 };
  };
  const summary = await run({ rootDir: dir, verify, reporter: {}, config: {} });
  const byName = Object.fromEntries(summary.results.map((r) => [r.test.fullName, r]));
  const k2 = Object.keys(byName).find((k) => k.includes('t2'));
  const k1 = Object.keys(byName).find((k) => k.includes('t1'));
  assert.ok(k2 && k1, `both tests ran: ${JSON.stringify(Object.keys(byName))}`);
  assert.equal(calls[k2], 2, `votes: 2 frontmatter file calls verify twice, got ${calls[k2]}`);
  assert.equal(calls[k1], 1, `no-frontmatter file calls verify once, got ${calls[k1]}`);
  assert.equal(byName[k2].status, 'passed', `t2 status ${byName[k2].status}`);
  assert.equal(byName[k1].status, 'passed', `t1 status ${byName[k1].status}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
