// mdtest-test: tests/votes.md#Votes › disagreement is never compiled
// mdtest-hash: de7c342992ed9e8da97b1f3279e20567e4865a163bf49529d13438b294e836bd
// Compiled by mdtest from tests/votes.md:37. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-votes-compile-'));
async function walk(d) {
  let out = [];
  for (const e of await readdir(d, { withFileTypes: true }).catch(() => [])) {
    const p = join(d, e.name);
    if (e.isDirectory()) out = out.concat(await walk(p)); else out.push(p);
  }
  return out;
}
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'tests', 'a.md'), '# A\n\n## good one\n\nPASS\n\n## flaky one\n\nFLIP\n');
  const calls = {};
  const verify = async (test) => {
    calls[test.name] = (calls[test.name] ?? 0) + 1;
    const n = calls[test.name];
    await new Promise((r) => setTimeout(r, 10));
    let pass = false, reason = 'nope';
    if (test.body.includes('PASS')) { pass = true; reason = 'ok'; }
    else if (test.body.includes('FLIP')) { pass = n % 2 === 1; reason = pass ? 'ok' : 'nope'; }
    return { verdict: { pass, reason, evidence: [] }, costUsd: 0.01, turns: 1, durationMs: 10 };
  };
  const compile = async (test, options) => {
    const r = await verify(test, options);
    if (r.verdict) r.verdict = { ...r.verdict, script: r.verdict.pass ? 'process.exit(0)' : 'process.exit(1)' };
    return r;
  };
  const summary = await run({ rootDir: dir, verify, compile, reporter: {}, config: { votes: 3, mutationCheck: false } });
  const results = summary.results ?? summary.files?.flatMap((f) => f.results ?? f.tests) ?? [];
  const find = (s) => results.find((r) => (r.test?.name ?? '').includes(s));
  const good = find('good one');
  const flip = find('flaky one');
  assert.ok(good, `PASS test result missing; keys: ${Object.keys(summary)}`);
  assert.ok(flip, 'FLIP test result missing');
  assert.equal(good.source, 'compiled', `PASS test source: ${good.source} (${good.cacheNote})`);
  assert.ok(typeof good.script === 'string' && /^\.mdtest[\/\\]/.test(good.script), `PASS test script under .mdtest/: ${good.script}`);
  const files = await walk(join(dir, '.mdtest'));
  assert.ok(files.some((f) => f.endsWith(good.script.replace(/^\.mdtest/, ''))), `PASS script file exists: ${files}`);
  assert.equal(flip.status, 'failed', `FLIP status: ${flip.status}`);
  assert.equal(flip.source, 'claude', `FLIP source: ${flip.source}`);
  assert.equal(flip.script, undefined, `FLIP script: ${flip.script}`);
  assert.equal(flip.cacheNote, 'Not compiled: the votes disagree.', `FLIP cacheNote: ${flip.cacheNote}`);
  assert.equal(files.length, 1, `only the PASS test's file under .mdtest/: ${files.join(', ')}`);
  for (const f of files) {
    const t = await readFile(f, 'utf8');
    assert.ok(!t.includes('flaky one'), `file for FLIP test found: ${f}`);
  }
  console.log('ok');
} finally {
  await rm(dir, { recursive: true, force: true });
}
