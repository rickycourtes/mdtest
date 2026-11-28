// mdtest-test: tests/replay-runner.md#Replay runners › shell scripts from frontmatter are saved as .sh and run with sh -eu
// mdtest-hash: 3be925acc0d5d254f4bd28d030655d84060ba8733b116da0877a6c67a49c4de3
// Compiled by mdtest from tests/replay-runner.md:22. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);

const scripts = {
  shok: 'test -d tests\n',
  shbad: 'echo "math holds" >&2\nexit 1\n',
  unset: 'echo "$NOT_SET"\n',
};
let compiles = 0;
const compile = async (test) => {
  compiles++;
  const body = test.body;
  const name = Object.keys(scripts).find((k) => new RegExp(`\\b${k}\\b`).test(body));
  return { verdict: { pass: body.includes('PASS'), reason: 'fake', evidence: [], script: scripts[name] }, costUsd: 0, turns: 0, durationMs: 0 };
};
const verify = async () => { throw new Error('verify must not be called'); };

const dir = await mkdtemp(join(tmpdir(), 'mdtest-shell-'));
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify({ mutationCheck: false }));
  await writeFile(join(dir, 'tests', 'sh.md'),
    '---\nreplayRunner: shell\n---\n# Shell\n\n## ok\n\nPASS shok\n\n## bad\n\nFAIL shbad\n\n## unset\n\nFAIL unset\n');
  const flat = (r) => (r.files ?? []).flatMap((f) => f.results ?? f.tests ?? []);
  const first = await run({ rootDir: dir, verify, compile, reporter: {} });
  const r1 = flat(first);
  assert.equal(r1.length, 3, `three results on first run, got ${JSON.stringify(Object.keys(first))}`);
  const byName = (rs, n) => rs.find((r) => r.test.name === n || r.test.id.endsWith(n));
  for (const n of ['ok', 'bad', 'unset']) {
    const r = byName(r1, n);
    assert.equal(r.source, 'compiled', `${n} compiled on first run: ${r.source} ${r.cacheNote ?? ''}`);
    assert.match(r.script, /\.sh$/, `${n} script ends in .sh: ${r.script}`);
  }
  const okText = await readFile(join(dir, byName(r1, 'ok').script), 'utf8');
  const lines = okText.split('\n');
  assert.match(lines[0], /^# mdtest-test:/, `first header line is a # comment: ${lines[0]}`);
  assert.match(lines[1], /^# mdtest-hash:/, `second header line is a # comment: ${lines[1]}`);

  compiles = 0;
  const second = await run({ rootDir: dir, verify, compile, reporter: {} });
  const r2 = flat(second);
  assert.equal(compiles, 0, `no compile on replay, got ${compiles}`);
  const ok = byName(r2, 'ok');
  assert.equal(ok.source, 'replay'); assert.equal(ok.verdict.pass, true, `shok replays as passed: ${ok.verdict.reason}`);
  const bad = byName(r2, 'bad');
  assert.equal(bad.source, 'replay'); assert.equal(bad.verdict.pass, false, 'shbad replays as failed');
  assert.match(bad.verdict.reason, /math holds/, `shbad reason contains math holds: ${bad.verdict.reason}`);
  const un = byName(r2, 'unset');
  assert.equal(un.source, 'replay');
  assert.equal(un.verdict.pass, false, `echo "$NOT_SET" exits non-zero under sh -eu: ${un.verdict.reason}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
console.log('ok');
