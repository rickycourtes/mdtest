// mdtest-test: tests/parse.md#Parsing Markdown into tests › skip, todo and empty bodies
// mdtest-hash: ae82397024faca0fdc40ee6fb31346ddb85617dfd23e0bcecb63a30f28b9d328
// Compiled by mdtest from tests/parse.md:31. Edit the test, not this file.

import assert from 'node:assert/strict';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const { parse } = await import(pathToFileURL(path.join(process.cwd(), 'src/parse.js')).href);
const text = `# A

## skip: s

Some body for s.

## todo: t

## empty

## normal

A normal body.
`;
const { tests } = parse(text, 'x.md');
const got = tests.map(t => [t.name, t.mode]);
assert.deepEqual(got, [['s','skip'],['t','todo'],['empty','todo'],['normal','run']], `names/modes: ${JSON.stringify(got)}`);
console.log('ok', JSON.stringify(got));
