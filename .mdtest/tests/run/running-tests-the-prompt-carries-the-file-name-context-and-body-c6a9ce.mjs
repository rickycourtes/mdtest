// mdtest-test: tests/run.md#Running tests › the prompt carries the file, name, context and body
// mdtest-hash: d9428581e23faef3fb84bf4e3d62b9115643708e024f50a9cb44edd8512a6a4d
// Compiled by mdtest from tests/run.md:53. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const { buildPrompt } = await import(pathToFileURL(path.join(process.cwd(), 'src/claude.js')).href);
const prompt = buildPrompt({ file: 'a.test.md', line: 3, fullName: 'S › n', context: ['Background.'], body: 'It works.' });
assert.equal(typeof prompt, 'string', 'buildPrompt returns a string');
const lines = prompt.split('\n');
const has = (l, what) => assert.ok(lines.includes(l), `${what}: expected line ${JSON.stringify(l)} in prompt:\n${prompt}`);
has('Test file: a.test.md:3', 'file line');
has('Test: S › n', 'name line');
const ctxOpen = lines.indexOf('<context>');
const ctxClose = lines.indexOf('</context>');
assert.ok(ctxOpen >= 0 && ctxClose > ctxOpen, `<context> block on its own lines:\n${prompt}`);
assert.ok(lines.slice(ctxOpen + 1, ctxClose).includes('Background.'), `Background. inside <context>:\n${prompt}`);
const tOpen = lines.indexOf('<test>');
const tClose = lines.indexOf('</test>');
assert.ok(tOpen >= 0 && tClose > tOpen, `<test> block on its own lines:\n${prompt}`);
assert.ok(lines.slice(tOpen + 1, tClose).includes('It works.'), `It works. inside <test>:\n${prompt}`);
console.log('ok');
