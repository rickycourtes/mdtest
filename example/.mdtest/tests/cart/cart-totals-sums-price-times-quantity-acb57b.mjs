// mdtest-test: tests/cart.md#Cart › totals › sums price times quantity
// mdtest-hash: 5748dbac1251b9736caad37b1695044f97c2e5383f1b0ed1058246d74dfdc6ed
// Compiled by mdtest from tests/cart.md:24. Edit the test, not this file.

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const { Cart } = await import(pathToFileURL(path.join(process.cwd(), 'src/cart.js')).href);
const c = new Cart();
c.add('apple', 50, 2);
c.add('pear', 120, 1);
assert.equal(c.total(), 220, `expected total 220, got ${c.total()}`);
