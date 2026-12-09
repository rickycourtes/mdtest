// mdtest-test: tests/lint.md#Linting tests › lint never calls Claude
// mdtest-hash: 7705be6994c8aae717de17511468aa88958dbe183a6d643c25b7bbb60bb51aa3
// Compiled by mdtest from tests/lint.md:44. Edit the test, not this file.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
const strip = (s) => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`])\/\/.*$/gm, '$1');

const lintSrc = strip(readFileSync(join(root, 'src/lint.js'), 'utf8'));
const imports = lintSrc.match(/^\s*import\b.*$|\bimport\s*\(|\brequire\s*\(/gm);
assert.equal(imports, null, `src/lint.js imports nothing; found: ${JSON.stringify(imports)}`);

const cli = strip(readFileSync(join(root, 'src/cli.js'), 'utf8'));
const m = cli.match(/if\s*\(\s*positionals\[0\]\s*===\s*['"]lint['"]\s*\)\s*\{/);
assert.ok(m, 'lint branch of main found in src/cli.js');
let i = m.index + m[0].length, depth = 1;
while (depth && i < cli.length) { if (cli[i] === '{') depth++; else if (cli[i] === '}') depth--; i++; }
const body = cli.slice(m.index + m[0].length, i - 1);
assert.doesNotMatch(body, /(^|[^.\w])run\s*\(/, 'lint branch does not call run');
const stmts = body.trim().split(/;\s*/).filter(Boolean);
assert.match(stmts[stmts.length - 1], /^return\b/, `lint branch ends with return; last statement: ${stmts.at(-1)}`);
const mainAt = cli.search(/function\s+main\s*\(/);
assert.ok(mainAt !== -1 && mainAt < m.index, "lint branch is inside main");
const after = cli.slice(mainAt).search(/(^|[^.\w])run\s*\(/m);
const firstRun = after === -1 ? -1 : mainAt + after;
assert.ok(firstRun === -1 || firstRun > i, `lint branch returns before run is called (run call at ${firstRun}, branch ends at ${i})`);
console.log('ok');
