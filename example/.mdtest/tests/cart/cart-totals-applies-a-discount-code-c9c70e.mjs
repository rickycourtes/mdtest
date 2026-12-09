// mdtest-test: tests/cart.md#Cart › totals › applies a discount code
// mdtest-hash: 7877c51dcb036e0772d00968deba065b4d5e196eb2920b8bebdae4949667ee13
// Compiled by mdtest from tests/cart.md:28. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { Cart } = await import(pathToFileURL(path.join(process.cwd(), 'src/cart.js')).href);
const c = new Cart().add('a', 1005, 1).add('b', 333, 2);
const full = c.total();
assert.equal(full, 1671);
const got = c.total('SAVE10');
assert.equal(got, Math.floor(full * 0.9), `total('SAVE10') should be ${Math.floor(full*0.9)}, got ${got}`);
