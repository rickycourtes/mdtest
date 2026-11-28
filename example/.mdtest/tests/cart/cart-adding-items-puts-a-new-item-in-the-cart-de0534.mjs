// mdtest-test: tests/cart.md#Cart › adding items › puts a new item in the cart
// mdtest-hash: d87e87ea5601f1b90a734c7cb66c4f2a3daaf5f8d850ff1811d2d1d3ae253bae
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
