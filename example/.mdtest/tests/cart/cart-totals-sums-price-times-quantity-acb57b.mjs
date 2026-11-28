// mdtest-test: tests/cart.md#Cart › totals › sums price times quantity
// mdtest-hash: 2d137acb4d307fb294d73a375b95df905563750638b6f7a1c08adb8896ac1ded
// Compiled by mdtest from tests/cart.md:24. Edit the test, not this file.

import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import path from 'node:path';
const { Cart } = await import(pathToFileURL(path.join(process.cwd(), 'src/cart.js')).href);
const c = new Cart();
c.add('apple', 50, 2);
c.add('pear', 120, 1);
assert.equal(c.total(), 220, `expected total 220, got ${c.total()}`);
