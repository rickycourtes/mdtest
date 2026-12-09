// mdtest-test: tests/coverage.md#Coverage › the CLI writes the reports
// mdtest-hash: 6b0a6256fee3722974a15fb793bd442ba84d1b86c2ce1d5c1f8e981df3282caa
// Compiled by mdtest from tests/coverage.md:29. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm, access } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, isAbsolute } from 'node:path';
import { execFile } from 'node:child_process';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { collect } = await import(pathToFileURL(join(root, 'src/run.js')).href);
const { store } = await import(pathToFileURL(join(root, 'src/cache.js')).href);
const bin = join(root, 'bin/mdtest.js');

const exists = (p) => access(p).then(() => true, () => false);
const runCli = (dir) => new Promise((resolve) => {
  execFile(process.execPath, [bin, '--replay', '--coverage', '--rootDir', dir], { timeout: 60000, env: { ...process.env, NO_COLOR: '1' } },
    (err, stdout, stderr) => resolve({ code: err ? err.code : 0, stdout, stderr }));
});

async function makeProject(config) {
  const dir = await mkdtemp(join(tmpdir(), 'mdtest-cov-cli-'));
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'package.json'), JSON.stringify({ name: 'p', type: 'module' }));
  await writeFile(join(dir, 'src/lib.js'), `export function used() {
  const a = 1;
  const b = 2;
  return a + b;
}

export function unused() {
  const x = 10;
  const y = 20;
  return x * y;
}
`);
  await writeFile(join(dir, 'tests/t.test.md'), '# Lib\n\n## used works\n\nused() returns 3.\n');
  if (config) await writeFile(join(dir, 'mdtest.config.json'), JSON.stringify(config));
  const collected = await collect({ rootDir: dir });
  const files = collected.files ?? collected;
  const tests = files.flatMap((f) => f.tests);
  assert.equal(tests.length, 1, 'setup: one test collected');
  await store(dir, '.mdtest', tests[0], `import assert from 'node:assert/strict';\nimport { used } from '../../../src/lib.js';\nassert.equal(used(), 3);\n`);
  return dir;
}

const dirs = [];
try {
  // Default reporters
  const a = await makeProject();
  dirs.push(a);
  const r1 = await runCli(a);
  assert.equal(r1.code, 0, `CLI run should succeed: ${r1.stdout}${r1.stderr}`);
  assert.ok(r1.stdout.includes('% Lines'), `stdout should contain a table with "% Lines": ${r1.stdout}`);
  const sumPath = join(a, 'coverage/coverage-summary.json');
  assert.ok(await exists(sumPath), 'coverage/coverage-summary.json written');
  const summary = JSON.parse(await readFile(sumPath, 'utf8'));
  assert.ok(summary.total, 'summary has total');
  for (const k of ['lines', 'statements', 'functions', 'branches']) assert.ok(k in summary.total, `total has ${k}: ${JSON.stringify(summary.total)}`);
  const others = Object.keys(summary).filter((k) => k !== 'total');
  assert.ok(others.length > 0, 'summary has file keys');
  for (const k of others) assert.ok(isAbsolute(k), `file key is absolute: ${k}`);

  // lcov only
  const b = await makeProject({ coverageReporters: ['lcov'] });
  dirs.push(b);
  const r2 = await runCli(b);
  assert.equal(r2.code, 0, `CLI lcov run should succeed: ${r2.stdout}${r2.stderr}`);
  const lcovPath = join(b, 'coverage/lcov.info');
  assert.ok(await exists(lcovPath), 'coverage/lcov.info written');
  const lcov = await readFile(lcovPath, 'utf8');
  assert.ok(lcov.includes('SF:'), `lcov contains SF: ${lcov}`);
  assert.ok(lcov.includes('end_of_record'), `lcov contains end_of_record: ${lcov}`);
  assert.equal(await exists(join(b, 'coverage/coverage-summary.json')), false, 'no JSON summary with lcov only');
} finally {
  for (const d of dirs) await rm(d, { recursive: true, force: true });
}
console.log('ok');
