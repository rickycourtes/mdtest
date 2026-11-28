// mdtest-test: tests/parse.md#Parsing Markdown into tests › a file with no headings is one test named after the file
// mdtest-hash: 07ec88e6360b12dfaa4f3e73e6f7de9d66269474e16db249cf9541765f9f7eeb
// Compiled by mdtest from tests/parse.md:61. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { parse } = await import(pathToFileURL(path.join(process.cwd(), 'src/parse.js')).href);
const text = 'The README mentions the license.';
const { tests } = parse(text, 'docs/readme.test.md');
assert.equal(tests.length, 1, `expected one test, got ${tests.length}`);
assert.equal(tests[0].name, 'readme', `expected name "readme", got ${JSON.stringify(tests[0].name)}`);
assert.equal(tests[0].body, text, `expected body to be the sentence, got ${JSON.stringify(tests[0].body)}`);
