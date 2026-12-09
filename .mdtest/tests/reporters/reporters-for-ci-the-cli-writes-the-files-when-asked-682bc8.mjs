// mdtest-test: tests/reporters.md#Reporters for CI › the CLI writes the files when asked
// mdtest-hash: 6fa6869160956eb77e494a5cc47b887e5945af50245eb88aa78984949fc1bfce
// Compiled by mdtest from tests/reporters.md:46. Edit the test, not this file.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
const src = readFileSync(join(process.cwd(), 'src/cli.js'), 'utf8');
assert.match(src, /junit:\s*\{\s*type:\s*'string'/, '--junit option takes a string path');
assert.match(src, /writeFile\(\s*values\.junit\s*,\s*toJUnit\(\s*summary\s*\)\s*\)/, '--junit writes toJUnit(summary) with writeFile');
const m = src.match(/if\s*\(\s*process\.env\.GITHUB_ACTIONS\s*===\s*'true'\s*\)\s*\{([\s\S]*?githubAnnotations[\s\S]*?)\n\s*\}/);
assert.ok(m, "annotations are printed only inside if (process.env.GITHUB_ACTIONS === 'true')");
const occurrences = src.split('githubAnnotations(').length - 1;
assert.equal(occurrences, 1, 'githubAnnotations called exactly once (inside the GITHUB_ACTIONS guard)');
assert.match(m[1], /values\.json\s*\?\s*\(\w+\)\s*=>\s*console\.error/, 'annotations go to stderr (console.error) when --json is set');
console.log('ok');
