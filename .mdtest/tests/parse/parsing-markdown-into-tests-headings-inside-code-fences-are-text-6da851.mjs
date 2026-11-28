// mdtest-test: tests/parse.md#Parsing Markdown into tests › headings inside code fences are text
// mdtest-hash: f35c7162090521feeef5eed1283cd018ed362f65c595c62d8fc071c2a75519bc
// Compiled by mdtest from tests/parse.md:44. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { parse } = await import(pathToFileURL(path.join(process.cwd(), 'src/parse.js')).href);
const md = ['# Shell', '', '## prints a comment', '', '```sh', '# not a heading', 'echo hi', '```', ''].join('\n');
const { tests } = parse(md, 'shell.md');
assert.equal(tests.length, 1, `expected exactly one test, got ${tests.length}: ${JSON.stringify(tests.map(t => t.fullName))}`);
assert.ok(tests[0].body.includes('# not a heading'), `body should contain "# not a heading", got: ${JSON.stringify(tests[0].body)}`);
console.log('ok', JSON.stringify(tests[0].name));
