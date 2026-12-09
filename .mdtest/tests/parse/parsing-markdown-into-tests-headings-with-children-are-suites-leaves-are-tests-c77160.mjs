// mdtest-test: tests/parse.md#Parsing Markdown into tests › headings with children are suites, leaves are tests
// mdtest-hash: 6a28c27486788684dd54ef646b17fe80ccbbc43e8bd190b4c263ee5ed596d423
// Compiled by mdtest from tests/parse.md:6. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { parse } = await import(pathToFileURL(path.join(process.cwd(), 'src/parse.js')).href);
const text = `Shared intro.

# Cart
Cart context.

## add
### one item
Adds one.
### two items
Adds two.

## total
Sums lines.
`;
const { tests } = parse(text, 'cart.test.md');
assert.deepEqual(tests.map(t => t.fullName), ['Cart › add › one item', 'Cart › add › two items', 'Cart › total'], 'fullNames');
assert.deepEqual(tests[0].context, ['Shared intro.', 'Cart context.'], 'first test context');
assert.equal(tests[0].body, 'Adds one.', 'first test body');
assert.deepEqual(tests[0].path, ['Cart', 'add'], 'first test path');
assert.equal(tests[2].line, 12, 'third test line');
console.log('ok');
