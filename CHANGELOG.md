# Changelog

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
