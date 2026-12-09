// mdtest-test: tests/discover.md#Finding tests and loading config › setup files become context for every test
// mdtest-hash: 95ea5ad0305d6413dd846b4d0d38dcbdc3209a02bf70854ab7583d2a98551646
// Compiled by mdtest from tests/discover.md:16. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { collect } = await import(pathToFileURL(path.join(process.cwd(), 'src/run.js')).href);
const base = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-setup-'));
try {
  const a = path.join(base, 'a');
  await fs.mkdir(path.join(a, 'tests'), { recursive: true });
  await fs.writeFile(path.join(a, 'tests/setup.md'), '<!-- a comment -->\n\nCode is in lib/.\n');
  await fs.writeFile(path.join(a, 'tests/a.md'), 'File context.\n\n# A\n\n## x\n\nPASS\n');
  const { files } = await collect({ rootDir: a });
  const f = files.find((x) => x.file.replace(/\\/g, '/') === 'tests/a.md');
  assert.ok(f, `tests/a.md collected; got ${JSON.stringify(files.map((x) => x.file))}`);
  assert.equal(f.tests.length, 1, 'one test');
  assert.deepEqual(f.tests[0].context, ['Code is in lib/.', 'File context.'], 'context');

  const b = path.join(base, 'b');
  await fs.mkdir(path.join(b, 'tests'), { recursive: true });
  await fs.writeFile(path.join(b, 'tests/a.md'), '# A\n\n## x\n\nPASS\n');
  await fs.writeFile(path.join(b, 'mdtest.config.json'), JSON.stringify({ setupFiles: ['docs/context.md'] }));
  await assert.rejects(collect({ rootDir: b }), (e) => {
    assert.equal(e.message, 'Setup file not found: docs/context.md');
    return true;
  });
} finally {
  await fs.rm(base, { recursive: true, force: true });
}
