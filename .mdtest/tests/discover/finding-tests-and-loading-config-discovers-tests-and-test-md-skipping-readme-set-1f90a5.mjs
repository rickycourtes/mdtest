// mdtest-test: tests/discover.md#Finding tests and loading config › discovers tests/ and *.test.md, skipping README, setup and node_modules
// mdtest-hash: b93b7fa74271b34b810d4d5c04ea3300fae976973f4ed32eccfd72030e48057e
// Compiled by mdtest from tests/discover.md:7. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { pathToFileURL } from 'node:url';

const { collect } = await import(pathToFileURL(join(process.cwd(), 'src/run.js')).href);
const root = await mkdtemp(join(tmpdir(), 'mdtest-discover-'));
try {
  const body = (n) => `# ${n}\n\n## does a thing\n\nIt works.\n`;
  const files = ['tests/cart.md', 'tests/deep/checkout.md', 'tests/README.md', 'src/a.test.md', 'docs/b.spec.md', 'notes.md', 'node_modules/pkg/d.test.md'];
  for (const f of files) {
    await mkdir(dirname(join(root, f)), { recursive: true });
    await writeFile(join(root, f), body(f));
  }
  await writeFile(join(root, 'tests/setup.md'), 'Some shared context.\n');

  const all = await collect({ rootDir: root });
  const got = all.files.map((f) => f.file);
  assert.deepEqual(got, ['docs/b.spec.md', 'src/a.test.md', 'tests/cart.md', 'tests/deep/checkout.md'], `collect default files: ${JSON.stringify(got)}`);

  const docs = await collect({ rootDir: root, patterns: ['docs'] });
  const got2 = docs.files.map((f) => f.file);
  assert.deepEqual(got2, ['docs/b.spec.md'], `collect patterns ['docs']: ${JSON.stringify(got2)}`);
} finally {
  await rm(root, { recursive: true, force: true });
}
