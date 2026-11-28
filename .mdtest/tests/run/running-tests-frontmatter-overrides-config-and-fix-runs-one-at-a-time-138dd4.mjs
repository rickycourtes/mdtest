// mdtest-test: tests/run.md#Running tests › frontmatter overrides config, and fix runs one at a time
// mdtest-hash: f08e962288003721abe59c3bef3b266468318fe6a2472f5e635820857f94a030
// Compiled by mdtest from tests/run.md:37. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-fix-'));
try {
  await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify({ model: 'claude-opus-5-5', concurrency: 8 }));
  await writeFile(join(dir, 'a.test.md'), '---\nmodel: claude-haiku-5-5\n---\n\n# A\n\n## x\n\nPASS\n');
  await writeFile(join(dir, 'b.test.md'), '# B\n\n## y\n\nPASS\n');
  let inFlight = 0, maxInFlight = 0;
  const calls = [];
  const verify = async (test, options) => {
    inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
    calls.push({ name: test.fullName, model: options.model, fix: options.fix });
    await new Promise((r) => setTimeout(r, 20));
    inFlight--;
    if (test.body.includes('ERROR')) return { error: 'boom', costUsd: 0.01 };
    const pass = test.body.includes('PASS');
    return { verdict: { pass, reason: pass ? 'ok' : 'nope', evidence: [] }, costUsd: 0.01 };
  };
  await run({ rootDir: dir, verify, reporter: {}, fix: true });
  assert.equal(maxInFlight, 1, `never two checks in flight at once; max was ${maxInFlight}`);
  const a = calls.find((c) => c.name === 'A › x');
  const b = calls.find((c) => c.name === 'B › y');
  assert.ok(a, `verify called for A › x; calls: ${JSON.stringify(calls)}`);
  assert.ok(b, `verify called for B › y; calls: ${JSON.stringify(calls)}`);
  assert.equal(a.model, 'claude-haiku-5-5', 'A › x model');
  assert.equal(b.model, 'claude-opus-5-5', 'B › y model');
  for (const c of calls) assert.equal(c.fix, true, `fix: true in options for ${c.name}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
