// mdtest-test: tests/cache.md#Compiled tests › the first run compiles and saves the script; the second replays it with no compile call
// mdtest-hash: d22a1e00f8bf00162f76168c323d107bf13d54e8c1b100b4be782074facbb5c2
// Compiled by mdtest from tests/cache.md:14. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readdir, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const { run } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const scripts = {
  ok: 'process.exit(0);\n',
  bad: "import assert from 'node:assert/strict'; assert.equal(1, 2, 'math holds');\n",
  hang: 'setInterval(() => {}, 1000);\n',
};
let calls = 0;
const compile = async (test) => {
  calls++;
  const name = Object.keys(scripts).find((k) => new RegExp(`\\b${k}\\b`).test(test.body));
  return {
    verdict: { pass: test.body.includes('PASS'), reason: 'fake', evidence: [], script: scripts[name] },
    costUsd: 0.01, turns: 1, durationMs: 1,
  };
};
const verify = async () => { throw new Error('verify must not be called'); };

const dir = await mkdtemp(join(tmpdir(), 'mdtest-cache-'));
try {
  await mkdir(join(dir, 'tests'));
  await writeFile(join(dir, 'tests/t.test.md'), '# T\n\n## one\n\nPASS ok\n');
  const opts = { rootDir: dir, verify, compile, reporter: {}, config: { mutationCheck: false } };
  const first = await run(opts);
  const r1 = first.results?.[0] ?? first.files?.[0]?.results?.[0];
  assert.ok(r1, 'first run has a result: ' + JSON.stringify(Object.keys(first)));
  assert.equal(r1.source, 'compiled', `first run source is compiled (got ${r1.source}, note ${r1.cacheNote})`);
  const cdir = join(dir, '.mdtest/tests/t.test');
  const files = await readdir(cdir);
  assert.ok(files.length > 0, 'a file exists under .mdtest/tests/t.test/');
  let found = false;
  for (const f of files) {
    const lines = (await readFile(join(cdir, f), 'utf8')).split('\n');
    if (lines[0].startsWith('// mdtest-test:') && lines[1].startsWith('// mdtest-hash:')) found = true;
  }
  assert.ok(found, `a file starts with // mdtest-test: and // mdtest-hash: lines (files: ${files})`);
  calls = 0;
  const second = await run(opts);
  const r2 = second.results?.[0] ?? second.files?.[0]?.results?.[0];
  assert.equal(calls, 0, 'second run calls compile zero times');
  assert.equal(r2.status, 'passed', 'second run status passed');
  assert.equal(r2.source, 'replay', 'second run source replay');
  assert.equal(r2.costUsd, 0, 'second run cost is 0');
} finally {
  await rm(dir, { recursive: true, force: true });
}
