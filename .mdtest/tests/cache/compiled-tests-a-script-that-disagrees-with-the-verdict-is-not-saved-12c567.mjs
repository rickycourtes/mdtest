// mdtest-test: tests/cache.md#Compiled tests › a script that disagrees with the verdict is not saved
// mdtest-hash: 34a5a9aaf897696dc2692a744c23b129b88866a3c5290bf1dd3917426ba2d94f
// Compiled by mdtest from tests/cache.md:27. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);

const SCRIPTS = {
  ok: 'process.exit(0);\n',
  bad: "import assert from 'node:assert/strict';\nassert.equal(1, 2, 'math holds');\n",
  hang: 'setInterval(() => {}, 1000);\n',
};
const compile = async (test) => {
  const body = test.body ?? '';
  const name = Object.keys(SCRIPTS).find((k) => new RegExp(`\\b${k}\\b`).test(body));
  return { verdict: { pass: body.includes('PASS'), reason: 'fake', evidence: [], script: SCRIPTS[name] }, costUsd: 0 };
};
const verify = async () => { throw new Error('verify must not be called'); };

async function listFiles(dir) {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...await listFiles(p)); else out.push(p);
  }
  return out;
}

async function check(body, extra, label) {
  const dir = await mkdtemp(join(tmpdir(), 'mdtest-cache-disagree-'));
  try {
    await mkdir(join(dir, 'tests'), { recursive: true });
    await writeFile(join(dir, 'tests/t.test.md'), `# Suite\n\n## the test\n\n${body}\n`);
    const summary = await run({ rootDir: dir, verify, compile, reporter: {}, config: { mutationCheck: false, ...extra } });
    assert.equal(summary.results.length, 1, `${label}: one result`);
    const r = summary.results[0];
    assert.equal(r.status, 'passed', `${label}: status passed (got ${r.status}, ${r.error})`);
    assert.equal(r.source, 'claude', `${label}: source claude (got ${r.source})`);
    assert.ok(typeof r.cacheNote === 'string' && r.cacheNote.startsWith('Not compiled:'), `${label}: cacheNote starts with "Not compiled:" (got ${JSON.stringify(r.cacheNote)})`);
    const files = await listFiles(join(dir, '.mdtest'));
    assert.deepEqual(files, [], `${label}: no files under .mdtest/ (got ${JSON.stringify(files)})`);
    return r;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

await check('PASS bad', {}, 'PASS bad');
const h = await check('PASS hang', { timeout: 1500 }, 'PASS hang');
assert.ok(h.cacheNote.includes('timed out'), `PASS hang: note says "timed out" (got ${JSON.stringify(h.cacheNote)})`);
console.log('ok');
