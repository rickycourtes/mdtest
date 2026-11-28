<!--
Context for every test in this project. Claude reads this before each test.
This file is never run as a test itself.
-->

# About this project

mdtest is a Node 20.3+ ES-module package: a Jest-style test runner whose
tests are Markdown files checked by Claude through the Claude Agent SDK.

- CLI entry point: `bin/mdtest.js`, commands and flags in `src/cli.js`.
- `src/parse.js` turns a Markdown file into tests; `src/discover.js` finds
  test files and loads config; `src/run.js` has `collect` and `run`;
  `src/reporter.js` has the Jest-style reporter and `toJSON`;
  `src/claude.js` builds the prompt and calls Claude; `src/init.js` is
  `mdtest init`.
- Check behaviour with a short script run from the repo root, e.g.
  `node --input-type=module -e "import { parse } from './src/parse.js'; …"`.
- `run` accepts a `verify(test, options)` function in place of Claude. Use a
  fake one (for example: pass when the test body contains `PASS`, return
  `{ error: 'boom' }` when it contains `ERROR`) so no check calls Claude, and
  pass `reporter: {}` unless the test is about output.
- Never change files in this repo. Build throwaway projects in a fresh
  directory from `mktemp -d` (or `fs.mkdtemp` in the script).
