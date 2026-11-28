// mdtest-test: tests/cart.md#Cart › adding items › rejects a quantity of zero or less
// mdtest-hash: 4ed6d7ba574af0a878922fc9aa39bb7f2fbc13eb350a7358a4c8fb644bc8233d
// Compiled by mdtest from tests/cart.md:18. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { Cart } = await import(pathToFileURL(path.join(process.cwd(), 'src/cart.js')).href);
assert.throws(() => new Cart().add('apple', 50, 0), 'add with quantity 0 should throw');
assert.throws(() => new Cart().add('apple', 50, -1), 'add with quantity -1 should throw');
