// mdtest-test: tests/replay-runner.md#Replay runners › the compile verifier is told which runner to write for
// mdtest-hash: 119a05831f7fef88a822365f7ad3c8a823c356cdcf2ee35da952489c6e5d3a6f
// Compiled by mdtest from tests/replay-runner.md:29. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import os from 'node:os';
import { pathToFileURL } from 'node:url';
const root = process.cwd();
const { run } = await import(pathToFileURL(join(root, 'src/run.js')).href);
const { compileRules } = await import(pathToFileURL(join(root, 'src/claude.js')).href);

const scripts = {
  pyok: 'import sys\nsys.exit(0)\n',
  shok: 'test -d tests\n',
  nodeok: 'process.exit(0);\n',
};
const base = await mkdtemp(join(os.tmpdir(), 'mdtest-runner-'));
try {
  const cases = [
    { name: 'config python', config: { replayRunner: 'python' }, fm: '', body: 'PASS pyok', expect: 'python' },
    { name: 'config shell', config: { replayRunner: 'shell' }, fm: '', body: 'PASS shok', expect: 'shell' },
    { name: 'frontmatter shell', config: {}, fm: '---\nreplayRunner: shell\n---\n\n', body: 'PASS shok', expect: 'shell' },
    { name: 'frontmatter python', config: { replayRunner: 'shell' }, fm: '---\nreplayRunner: python\n---\n\n', body: 'PASS pyok', expect: 'python' },
    { name: 'default node', config: {}, fm: '', body: 'PASS nodeok', expect: 'node' },
  ];
  let i = 0;
  for (const c of cases) {
    const dir = join(base, String(i++));
    await mkdir(join(dir, 'tests'), { recursive: true });
    await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify(c.config));
    await writeFile(join(dir, 'tests', 'a.md'), `${c.fm}# Suite\n\n## one\n\n${c.body}\n`);
    const seen = [];
    const compile = async (test, options) => {
      seen.push(options?.runner);
      const name = Object.keys(scripts).find((k) => test.body.includes(k));
      return { pass: test.body.includes('PASS'), reason: 'fake', evidence: [], script: scripts[name], costUsd: 0 };
    };
    const verify = async () => { throw new Error('verify must not be called'); };
    await run({ rootDir: dir, verify, compile, reporter: {} });
    assert.equal(seen.length, 1, `${c.name}: compile called once, got ${seen.length}`);
    assert.ok(seen[0], `${c.name}: options.runner is set`);
    assert.equal(seen[0].name, c.expect, `${c.name}: runner.name should be ${c.expect}, got ${seen[0]?.name}`);
    const rules = compileRules(seen[0]);
    if (c.expect === 'python') assert.match(rules, /python3/, 'python rules name python3');
    if (c.expect === 'shell') assert.match(rules, /set -eu/, 'shell rules name set -eu');
    assert.match(rules, /exit 0 when every expectation holds/i, `${c.name}: rules require exit 0 only when every expectation holds`);
  }
  console.log('ok');
} finally {
  await rm(base, { recursive: true, force: true });
}
