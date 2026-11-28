// mdtest-test: tests/replay-runner.md#Replay runners › a custom runner and bad values
// mdtest-hash: 692779f243f03abe1048fdd719a388e8edffc8f3669937f42868ca1f296fb571
// Compiled by mdtest from tests/replay-runner.md:45. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run, collect } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const verify = async () => { throw new Error('verify must not be called'); };
let compiles = 0;
const compile = async (test) => {
  compiles++;
  const body = test.body;
  // isolated mode check proves the custom command (python3 -I) is used
  const script = body.includes('pyok')
    ? 'import sys\nassert sys.flags.isolated == 1, "not isolated"\nprint("ok")\n'
    : 'assert 1 + 1 == 3, "math holds"\n';
  return { verdict: { pass: body.includes("PASS"), reason: "fake", evidence: [], script }, costUsd: 0 };
};

const dirs = [];
async function project(config, md) {
  const dir = await mkdtemp(join(tmpdir(), 'mdtest-custom-runner-'));
  dirs.push(dir);
  await mkdir(join(dir, 'tests'));
  if (config) await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify(config));
  await writeFile(join(dir, 'tests', 'a.md'), md);
  return dir;
}

try {
  // custom runner
  const dir = await project({ replayRunner: { ext: '.py3', command: ['python3', '-I'] }, mutationCheck: false }, '# A\n\n## ok\n\nPASS pyok\n');
  const r1 = await run({ rootDir: dir, verify, compile, reporter: {} });
  const res1 = (r1.results ?? r1.tests ?? []).flatMap?.((x) => x) ?? [];
  const t1 = res1[0];
  assert.ok(t1, `first run has a result: ${JSON.stringify(Object.keys(r1))}`);
  assert.equal(t1.status, 'passed', `first run passes: ${JSON.stringify(t1.verdict ?? t1.error)}`);
  assert.ok(String(t1.script).endsWith('.py3'), `script ends in .py3: ${t1.script}`);
  const text = await readFile(join(dir, t1.script), 'utf8');
  assert.match(text, /^# mdtest-test:/, 'script header');
  compiles = 0;
  const r2 = await run({ rootDir: dir, verify, compile, reporter: {} });
  const t2 = r2.results[0];
  assert.equal(compiles, 0, 'second run does not compile');
  assert.equal(t2.source, 'replay', `second run replays: ${t2.source}`);
  assert.equal(t2.status, 'passed', `replay with python3 -I passes: ${JSON.stringify(t2.verdict)}`);
  assert.ok(t2.verdict.evidence.some((e) => e.startsWith('python3 -I ')), `replayed with python3 -I: ${t2.verdict.evidence}`);

  // unknown name in config
  const bad1 = await project({ replayRunner: 'perl' }, '# A\n\n## t\n\nPASS pyok\n');
  await assert.rejects(collect({ rootDir: bad1 }), (e) => { assert.match(String(e.message), /Unknown replayRunner/); return true; }, 'config perl rejects');
  // unknown name in frontmatter
  const bad2 = await project(null, '---\nreplayRunner: perl\n---\n# A\n\n## t\n\nPASS pyok\n');
  await assert.rejects(collect({ rootDir: bad2 }), (e) => { assert.match(String(e.message), /Unknown replayRunner/); return true; }, 'frontmatter perl rejects');
  console.log('ok');
} finally {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
}
