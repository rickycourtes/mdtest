// mdtest-test: tests/parse.md#Parsing Markdown into tests › frontmatter, line numbers and comments
// mdtest-hash: 4f9589abad40c082b4784b554d027e12baa6a7214c03b08458d8a57a6046d715
// Compiled by mdtest from tests/parse.md:50. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { parse } = await import(pathToFileURL(path.join(process.cwd(), 'src/parse.js')).href);
const text = [
  '---',
  'model: claude-sonnet-5-5',
  'timeout: 60000',
  'tools: [Read, Grep]',
  '---',
  '# A',
  '<!-- a comment',
  'spanning two lines -->',
  '## b',
  'visible',
  '',
].join('\n');
const { options, tests } = parse(text, 'x.md');
assert.deepEqual(options, { model: 'claude-sonnet-5-5', timeout: 60000, tools: ['Read', 'Grep'] }, 'options: ' + JSON.stringify(options));
const t = tests.find(t => t.name === 'b');
assert.ok(t, 'test b exists: ' + JSON.stringify(tests));
assert.equal(t.line, 9, 'line should be 9');
assert.equal(t.body.trim(), 'visible', 'body: ' + JSON.stringify(t.body));
const ctxEmpty = Array.isArray(t.context) ? t.context.length === 0 : String(t.context ?? '').trim() === '';
assert.ok(ctxEmpty, 'context empty: ' + JSON.stringify(t.context));
assert.ok(!JSON.stringify(tests).includes('comment'), 'comment stripped');
console.log('ok');
