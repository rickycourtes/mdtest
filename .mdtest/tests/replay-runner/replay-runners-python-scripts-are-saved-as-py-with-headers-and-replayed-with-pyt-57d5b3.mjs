// mdtest-test: tests/replay-runner.md#Replay runners › python scripts are saved as .py with # headers and replayed with python3
// mdtest-hash: d0867acd8d562abf0f859a935ac3c83ec1352d0b23e9aa453af1cbaa85d1924f
// Compiled by mdtest from tests/replay-runner.md:13. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const dir = await mkdtemp(join(tmpdir(), 'mdtest-py-'));
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify({ replayRunner: 'python', mutationCheck: false }));
  await writeFile(join(dir, 'tests', 'a.md'), '# Py\n\n## ok\n\nPASS pyok\n\n## bad\n\nFAIL pybad\n');
  const scripts = { pyok: 'import sys\nsys.exit(0)\n', pybad: 'assert 1 + 1 == 3, "math holds"\n' };
  let calls = 0;
  const compile = async (test) => {
    calls++;
    const body = test.body;
    const name = Object.keys(scripts).find((k) => body.includes(k));
    return { verdict: { pass: body.includes('PASS'), reason: 'fake', evidence: [], script: scripts[name] }, costUsd: 0, turns: 1, durationMs: 0 };
  };
  const verify = () => { throw new Error('verify must not be called'); };
  const byName = (s) => Object.fromEntries(s.results.map((r) => [r.test.name, r]));

  const first = byName(await run({ rootDir: dir, verify, compile, reporter: {} }));
  assert.equal(first.ok.source, 'compiled', `first run: ok source is ${first.ok.source} ${JSON.stringify(first.ok)}`);

  const all = [];
  const rec = async (d) => { for (const e of await readdir(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) await rec(p); else all.push(p); } };
  await rec(join(dir, '.mdtest'));
  const okFiles = [];
  for (const f of all) { const t = await readFile(f, 'utf8'); if (t.includes('pyok') || t.includes('sys.exit(0)')) okFiles.push([f, t]); }
  assert.equal(okFiles.length, 1, `one script for pyok under .mdtest/, found ${JSON.stringify(all)}`);
  const [okPath, okText] = okFiles[0];
  assert.ok(okPath.endsWith('.py'), `pyok script ends in .py: ${okPath}`);
  const lines = okText.split('\n');
  assert.ok(lines[0].startsWith('# mdtest-test:'), `first line: ${lines[0]}`);
  assert.ok(lines[1].startsWith('# mdtest-hash:'), `second line: ${lines[1]}`);

  calls = 0;
  const second = byName(await run({ rootDir: dir, verify, compile, reporter: {} }));
  assert.equal(calls, 0, `second run compile calls: ${calls}`);
  assert.equal(second.ok.status, 'passed', `ok status: ${second.ok.status} ${second.ok.error ?? ''}`);
  assert.equal(second.ok.source, 'replay', `ok source: ${second.ok.source}`);
  assert.equal(second.bad.status, 'failed', `bad status: ${second.bad.status}`);
  assert.equal(second.bad.source, 'replay', `bad source: ${second.bad.source}`);
  const reason = second.bad.verdict?.reason ?? second.bad.error ?? '';
  assert.ok(reason.includes('AssertionError: math holds'), `bad reason: ${reason}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
