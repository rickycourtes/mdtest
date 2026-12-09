# Changelog

## 0.4.0

Fixes for runs that kept paying Claude for the same tests.

- Editing a setup file no longer recompiles every test. Scripts are keyed
  by the test's name, body and the context from its own file; setup files
  are left out. Scripts compiled before 0.4 still replay, and the next normal
  run (not `--replay`) rewrites their key, so upgrading recompiles nothing.
  Run `--recompile` when a setup change should change the scripts.

- `mutationCheck: "warn"` (config or frontmatter) saves a passing test's
  script even when the mutation check can't show that it fails, with a
  warning. The check edits a copy of the project, so a test of a running
  server, a database or a remote service always "still passed" there and was
  never compiled: Claude checked it again on every run. The "can't fail" note
  now says so. `mutationCheck` can now be set in frontmatter.
- `maxRunBudgetUsd` (and `--maxRunBudgetUsd`) caps a whole run. Each Claude
  check may spend only what is left; once it is spent, no new check starts,
  the tests left are skipped (replays still run) and the run fails.
- A Claude check that ends without reporting what it spent (a crash or a
  killed process; timeouts do report) used to count as $0. The cost line now
  says the total is a lower bound and how many checks went uncounted
  (`uncountedChecks` in JSON).
- Before a run, mdtest says how many tests Claude will check. When tests
  can't be compiled, the summary warns in bold that Claude checks them on
  every run, with what they cost this run.
- JSON results carry `uncountedChecks` and `budgetStopped`, and per test
  `warning`, `uncountedAttempts` and `budgetStopped`.
- Library: `upgradeHeader`, and `specHash(test, runner, { withSetup })` for
  the pre-0.4 key. Tests carry `setupCount`.
- mdtest's own and the example's scripts carry the new key.

## 0.3.3

- README: the screenshot is WebP (70 KB, was 193 KB JPG).

## 0.3.2

- README: a screenshot of a test file and its run.

## 0.3.1

- Publish workflow: skip publishing when the version is already on npm, and
  explain npm auth failures with an error annotation. Releases now publish
  through npm trusted publishing (OIDC) with provenance.

## 0.3.0

Upgrading: every compiled script recompiles once, because the replay
contract changed (`COMPILE_VERSION` 2). Replay scripts no longer see
Anthropic credentials in their environment.

- Mutation check: when Claude compiles a passing test, it also names a small
  edit that breaks the code under test. mdtest applies it in a temp copy of
  the project and keeps the script only if it fails there, so a script that
  can't fail is never saved. On by default; `mutationCheck: false` turns it
  off.
- `--votes <n>` (and `votes` in config or frontmatter) checks a test n times
  and passes only when every verdict agrees. Disagreement fails the test and
  compiles no script.
- `mdtest lint` warns, for free, on tests that are empty, have no concrete
  value, or lean on vague phrases like "works correctly". `--max-warnings`
  sets the threshold.
- `replayRunner`: compile tests to `node` (default), `python`, `shell`, or a
  custom `{ ext, command }` runner, in config or frontmatter. Switching
  runners recompiles.
- `mdtest eject --to node|jest|vitest` turns compiled scripts into ordinary
  test files that run with no Claude and no mdtest.
- `--coverage` collects V8 coverage of the code replay scripts run, with a
  text table, `coverage-summary.json` and optional `lcov.info`
  (`coverageDirectory`, `coverageReporters`).
- `--junit <path>` writes JUnit XML. On GitHub Actions, failures also print
  as `::error` annotations on the test's file and line.
- `--watch` re-runs on changes. Editing a test re-runs it; editing code only
  replays compiled scripts, so it never calls Claude.
- `sandbox` (and `--sandbox`) runs Claude's commands in the Claude Agent SDK
  sandbox: no network beyond localhost and no Anthropic credentials.
- README: "Why mdtest" and "Security" sections.
- mdtest's own `.mdtest/` scripts are committed, and CI replays them for the
  repo and the example on Node 20, 22 and 24.

## 0.2.0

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
