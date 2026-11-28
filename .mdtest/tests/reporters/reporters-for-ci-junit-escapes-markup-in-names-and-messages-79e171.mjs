// mdtest-test: tests/reporters.md#Reporters for CI › JUnit escapes markup in names and messages
// mdtest-hash: 125e2a1cd71685e2a97229afd49ffc138e3bda21b46a2b2a9b05b3e436c11894
// Compiled by mdtest from tests/reporters.md:26. Edit the test, not this file.

import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const { run } = await import(pathToFileURL(path.join(root, 'src/run.js')).href);
const { toJUnit } = await import(pathToFileURL(path.join(root, 'src/reporter.js')).href);

const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mdtest-junit-esc-'));
try {
  await fs.mkdir(path.join(dir, 'tests'));
  await fs.writeFile(path.join(dir, 'tests/t.test.md'),
    '# S\n\n## good\n\nPASS\n\n## a < b & "c"\n\nno\n');
  const verify = async (test) => {
    const body = test.body ?? '';
    if (body.includes('PASS')) return { verdict: { pass: true, reason: 'ok', evidence: [] } };
    return { verdict: { pass: false, reason: 'x > y', evidence: ['ev1'] } };
  };
  const summary = await run({ rootDir: dir, verify, reporter: {} });
  const xml = toJUnit(summary);
  assert.ok(xml.includes('a &lt; b &amp; &quot;c&quot;'), `name not escaped:\n${xml}`);
  assert.ok(xml.includes('x &gt; y'), `reason not escaped:\n${xml}`);
  for (const m of xml.matchAll(/="([^"]*)"/g)) {
    assert.ok(!m[1].includes('<'), `raw < in attribute value: ${m[1]}`);
  }
  const failures = [...xml.matchAll(/<failure\b[^>]*>([\s\S]*?)<\/failure>/g)];
  assert.ok(failures.length >= 1, `no failure element:\n${xml}`);
  for (const f of failures) assert.ok(!f[1].includes('<'), `raw < in failure text: ${f[1]}`);
} finally {
  await fs.rm(dir, { recursive: true, force: true });
}
