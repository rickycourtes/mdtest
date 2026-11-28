// mdtest-test: tests/coverage.md#Coverage › functions and lines come out as expected
// mdtest-hash: db0b3d35e12e6751787b05e2cbcadeff9772fc2823db0de0dee40c40437dbc95
// Compiled by mdtest from tests/coverage.md:18. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const imp = (p) => import(pathToFileURL(join(root, p)).href);
const { run, collect } = await imp('src/run.js');
const { store } = await imp('src/cache.js');
const { toSummary, formatTable } = await imp('src/coverage.js');

const dir = await mkdtemp(join(tmpdir(), 'mdtest-covfn-'));
try {
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'tests'), { recursive: true });
  await writeFile(join(dir, 'package.json'), '{"type":"module"}\n');
  const lib = [
    'export function used() {',      // 1
    '  const a = 1;',                // 2
    '  const b = 2;',                // 3
    '  return a + b;',               // 4
    '}',                             // 5
    '',                              // 6
    'export function unused() {',    // 7
    '  const x = 10;',               // 8
    '  const y = 20;',               // 9
    '  return x * y;',               // 10
    '}',                             // 11
    '',
  ].join('\n');
  await writeFile(join(dir, 'src/lib.js'), lib);
  await writeFile(join(dir, 'tests/t.test.md'), '# T\n\n## uses lib\n\nPASS calls used\n');

  const { config, files } = await collect({ rootDir: dir });
  const test = files[0].tests[0];
  const script = "import { used } from '../../../src/lib.js';\nif (used() !== 3) throw new Error('bad');\n";
  await store(dir, String(config.cacheDir), test, script);

  const compile = async () => { throw new Error('compile must not be called'); };
  const verify = async () => { throw new Error('verify must not be called'); };
  const summary = await run({ rootDir: dir, config: { coverage: true }, compile, verify, reporter: {}, mutationCheck: false });
  assert.equal(summary.results[0].status, 'passed', `replay should pass: ${JSON.stringify(summary.results[0].error ?? summary.results[0].reason)}`);
  assert.ok(summary.coverage, 'summary.coverage missing');
  const f = summary.coverage.files.find((x) => x.path === 'src/lib.js');
  assert.ok(f, `src/lib.js not in coverage: ${JSON.stringify(summary.coverage.files.map((x) => x.path))}`);

  const fnUnused = f.functions.find((x) => x.name === 'unused');
  const fnUsed = f.functions.find((x) => x.name === 'used');
  assert.ok(fnUnused && fnUsed, `functions: ${JSON.stringify(f.functions)}`);
  assert.equal(fnUnused.count, 0, 'unused count should be 0');
  assert.ok(fnUsed.count > 0, `used count should be > 0, got ${fnUsed.count}`);

  const s = toSummary(summary.coverage.files, dir);
  const entry = s[join(dir, 'src/lib.js')];
  assert.ok(entry, `toSummary has no entry for src/lib.js: ${Object.keys(s)}`);
  assert.equal(entry.functions.pct, 50, 'functions.pct');
  assert.ok(entry.lines.pct > 0 && entry.lines.pct < 100, `lines.pct should be strictly between 0 and 100, got ${entry.lines.pct}`);

  const table = formatTable(summary.coverage.files);
  const row = table.split('\n').find((l) => l.startsWith('src/lib.js'));
  assert.ok(row, `formatTable does not list src/lib.js:\n${table}`);
  const uncoveredCol = row.split('|').pop();
  const listed = new Set();
  for (const part of uncoveredCol.split(',').map((p) => p.trim()).filter(Boolean)) {
    const [a, b] = part.split('-').map(Number);
    for (let i = a; i <= (b ?? a); i++) listed.add(i);
  }
  const unusedLines = [7, 8, 9, 10, 11].filter((l) => f.lines.has(l) && f.lines.get(l) === 0);
  assert.ok(unusedLines.length > 0, `no uncovered lines of unused found: ${JSON.stringify([...f.lines])}`);
  for (const l of [8, 9, 10]) assert.ok(listed.has(l), `formatTable uncovered column "${uncoveredCol.trim()}" lacks unused's line ${l}`);
  for (const l of unusedLines) assert.ok(listed.has(l), `formatTable uncovered column lacks line ${l}`);
  console.log(table);
} finally {
  await rm(dir, { recursive: true, force: true });
}
