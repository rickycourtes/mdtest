// mdtest-test: tests/cart.md#Cart › adding items › puts a new item in the cart
// mdtest-hash: 63e4c1137fa3d175b87381ac006df102c81ad1faefb7d7d6fd38c90a6380970e
// Compiled by mdtest from tests/cart.md:9. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { Cart } = await import(pathToFileURL(path.join(process.cwd(), 'src/cart.js')).href);
const c = new Cart();
c.add('apple', 50);
const items = [...c.items];
assert.equal(items.length, 1, `expected one line, got ${JSON.stringify(items)}`);
assert.equal(items[0].sku, 'apple', 'sku');
assert.equal(items[0].price, 50, 'price');
assert.equal(items[0].qty, 1, 'qty');
