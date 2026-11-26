# Changelog

## Unreleased

- Compiled tests: when Claude checks a test, it also writes a replay script.
  mdtest keeps the script only when its result agrees with Claude's verdict,
  saves it in `.mdtest/`, keyed by a hash of the test's text, and runs it
  with plain Node until that text changes. Replays are deterministic, take
  milliseconds and cost $0.
- `--replay` runs only compiled scripts and never calls Claude, for CI and
  hooks. `--recompile` compiles every test again.
- `compile` and `cacheDir` options; `compile: false` also works in a test
  file's frontmatter.
- A full run deletes the scripts of tests that no longer exist.
- The summary has a `Scripts:` line, test lines say `replay` or `compiled`,
  and JSON results carry `source`, `script` and `cacheNote`.

## 0.1.1

- mdtest's own tests are now Markdown files in `tests/`, checked by mdtest.
- Publishing no longer runs the tests (`prepublishOnly` removed), so it
  needs no Claude credential.

## 0.1.0

First release.

- Markdown test files: headings with sub-headings are suites, leaf headings
  are tests, with `skip:`, `only:` and `todo:` prefixes.
- Each test is checked by Claude through the Claude Agent SDK, read-only,
  with a structured verdict (pass, reason, evidence).
- `--fix` lets Claude change code until tests pass.
- A `tests/` folder by convention, plus `*.test.md` / `*.spec.md` anywhere.
- `tests/setup.md` (or any `setupFiles`) as context for every test.
- Config in `mdtest.config.{js,mjs,json}`, `package.json` `"mdtest"`, or
  `--config`, with a JSON schema, and per-file frontmatter overrides.
- `mdtest init` scaffolds the folder, config and npm script.
- Jest-style terminal output and JSON results.
