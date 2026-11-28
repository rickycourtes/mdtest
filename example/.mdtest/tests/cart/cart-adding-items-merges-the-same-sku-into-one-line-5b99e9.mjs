// mdtest-test: tests/cart.md#Cart › adding items › merges the same sku into one line
// mdtest-hash: 8ad62a5023c90fc04315142bdad1733b3f1f18ea9472785b371fa957924f233a
// Compiled by mdtest from tests/cart.md:14. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { Cart } = await import(pathToFileURL(path.join(process.cwd(), 'src/cart.js')).href);
const c = new Cart();
c.add('apple', 100, 1);
c.add('apple', 100, 2);
const lines = c.items.filter((i) => i.sku === 'apple');
assert.equal(c.items.length, 1, `expected a single line, got ${JSON.stringify(c.items)}`);
assert.equal(lines.length, 1, 'expected one apple line');
assert.equal(lines[0].qty, 3, `expected qty 3, got ${lines[0].qty}`);
