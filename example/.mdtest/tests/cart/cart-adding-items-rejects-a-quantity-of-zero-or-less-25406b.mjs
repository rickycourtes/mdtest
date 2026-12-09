// mdtest-test: tests/cart.md#Cart › adding items › rejects a quantity of zero or less
// mdtest-hash: b78592b6c19f20b58217ebb80271e556183ba92f42b5c7dfdc737b76cbcb8648
// Compiled by mdtest from tests/cart.md:18. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { Cart } = await import(pathToFileURL(path.join(process.cwd(), 'src/cart.js')).href);
assert.throws(() => new Cart().add('apple', 50, 0), 'add with quantity 0 should throw');
assert.throws(() => new Cart().add('apple', 50, -1), 'add with quantity -1 should throw');
