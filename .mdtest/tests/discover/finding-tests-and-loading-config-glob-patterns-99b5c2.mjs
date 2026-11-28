// mdtest-test: tests/discover.md#Finding tests and loading config › glob patterns
// mdtest-hash: 4d31958e79d100e6a65aa30010ce087e2abffed33efcf3a6c06dfdb018fa35b3
// Compiled by mdtest from tests/discover.md:37. Edit the test, not this file.

import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
const { globToRegExp } = await import(pathToFileURL(join(process.cwd(), 'src/discover.js')).href);
const cases = [
  ['**/*.test.md', 'a.test.md', true],
  ['**/*.test.md', 'x/y/a.test.md', true],
  ['**/*.test.md', 'a.md', false],
  ['**/__tests__/**/*.md', 'src/__tests__/a.md', true],
  ['**/__tests__/**/*.md', '__tests__/deep/a.md', true],
];
for (const [g, p, want] of cases) {
  const got = globToRegExp(g).test(p);
  assert.equal(got, want, `${g} ${want ? 'should' : 'should not'} match ${p}; got ${got}`);
}
console.log('ok');
