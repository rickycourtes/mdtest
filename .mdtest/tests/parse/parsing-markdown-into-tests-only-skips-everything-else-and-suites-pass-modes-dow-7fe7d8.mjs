// mdtest-test: tests/parse.md#Parsing Markdown into tests › only skips everything else and suites pass modes down
// mdtest-hash: 052b7d2571ac97cfd2fa72270610609ce056c55413ad9099c18478fda5c50046
// Compiled by mdtest from tests/parse.md:37. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { parse } = await import(pathToFileURL(path.join(process.cwd(), 'src/parse.js')).href);
const text = `# only: Focus

## a

Body a.

## b

Body b.

# Other

## c

Body c.
`;
const { tests } = parse(text, 'x.md');
const modes = tests.map(t => t.mode);
assert.deepEqual(modes, ['only', 'only', 'skip'], `modes should be only, only, skip; got ${JSON.stringify(modes)}`);
assert.equal(tests[0].fullName, 'Focus › a', `first fullName should be "Focus › a"; got ${JSON.stringify(tests[0].fullName)}`);
console.log('ok');
