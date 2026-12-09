// mdtest-test: tests/coverage.md#Coverage › coverage is off by default and measures only project source
// mdtest-hash: 84578deaec201a69b259046c6105af421ae12c89f11513a40a0b4828300ed628
// Compiled by mdtest from tests/coverage.md:11. Edit the test, not this file.

import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { run, collect } = await import(pathToFileURL(join(root, 'src/run.js')).href);
const { store } = await import(pathToFileURL(join(root, 'src/cache.js')).href);

const dir = await mkdtemp(join(tmpdir(), 'mdtest-covtest-'));
try {
  await mkdir(join(dir, 'tests'), { recursive: true });
  await mkdir(join(dir, 'src'), { recursive: true });
  await mkdir(join(dir, 'node_modules', 'dep'), { recursive: true });
  await writeFile(join(dir, 'package.json'), '{"name":"p","type":"module"}\n');
  await writeFile(join(dir, 'tests', 't.test.md'), '# T\n\n## uses lib\n\nPASS ok\n');
  await writeFile(join(dir, 'src', 'lib.js'),
    'export function used() {\n  const a = 1;\n  const b = 2;\n  return a + b;\n}\n\nexport function unused() {\n  const a = 3;\n  const b = 4;\n  return a * b;\n}\n');
  await writeFile(join(dir, 'src', 'lib.test.js'), 'export const helper = () => 42;\nhelper();\n');
  await writeFile(join(dir, 'node_modules', 'dep', 'package.json'), '{"name":"dep","type":"module","main":"index.js"}\n');
  await writeFile(join(dir, 'node_modules', 'dep', 'index.js'), 'export const dep = () => 1;\ndep();\n');

  const { config, files } = await collect({ rootDir: dir });
  const test = files[0].tests[0];
  const script = [
    "import { used } from '../../../src/lib.js';",
    "import { helper } from '../../../src/lib.test.js';",
    "import { dep } from 'dep';",
    "if (used() !== 3 || helper() !== 42 || dep() !== 1) process.exit(1);",
  ].join('\n');
  await store(dir, String(config.cacheDir), test, script);

  const compile = async () => { throw new Error('compile must not be called'); };
  const verify = async () => { throw new Error('verify must not be called'); };

  const off = await run({ rootDir: dir, verify, compile, reporter: {} });
  assert.equal(off.results[0].status, 'passed', `replay should pass without coverage: ${JSON.stringify(off.results[0].error ?? off.results[0].reason)}`);
  assert.equal(off.results[0].source, 'replay');
  assert.equal(off.coverage, undefined, `run without coverage config should have no summary.coverage, got ${JSON.stringify(off.coverage)}`);

  const on = await run({ rootDir: dir, verify, compile, reporter: {}, config: { coverage: true } });
  assert.equal(on.results[0].status, 'passed');
  assert.equal(on.results[0].source, 'replay');
  assert.ok(on.coverage, 'with coverage: true, summary.coverage should exist');
  const paths = on.coverage.files.map((f) => f.path);
  assert.deepEqual(paths, ['src/lib.js'], `summary.coverage.files should be exactly [src/lib.js], got ${JSON.stringify(paths)}`);
} finally {
  await rm(dir, { recursive: true, force: true });
}
