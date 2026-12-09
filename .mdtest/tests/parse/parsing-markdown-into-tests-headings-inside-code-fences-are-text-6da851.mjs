// mdtest-test: tests/parse.md#Parsing Markdown into tests › headings inside code fences are text
// mdtest-hash: 97de92d3d100ca52357dec23f10c91d4f719397440fd94a32d563db4af03ae72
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
