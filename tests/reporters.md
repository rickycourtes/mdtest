# Reporters for CI

`toJUnit(summary)` and `githubAnnotations(summary, { file })` in
`src/reporter.js` format the summary returned by `run()`. Every check here
runs `run({ rootDir, verify })` from `src/run.js` in a temporary project with
a fake `verify`, never Claude: it passes when the body contains `PASS`;
otherwise it fails with reason `bad 100%` + a newline + `second: line, x` and
evidence `ev1`. The project holds `tests/t.test.md` with suite `# S` and
leaves `good` (PASS), `bad` (`no`), `todo: later` and `skip: off`.

## JUnit has a testsuite per file and a testcase per test

`toJUnit(summary)` is well-formed XML starting with `<?xml`. The root
`testsuites` has `tests="4"`, `failures="1"`, `skipped="2"`. There is one
`testsuite` named after the test file, and four `testcase` elements named
`S › good`, `S › bad`, `S › later` and `S › off`, each with its `line`.

## JUnit failures carry reason and evidence, and skips are marked

`S › bad` contains a `failure` whose `message` attribute holds the reason
(newline written as `&#10;`) and whose text holds the reason followed by
`Evidence:` and `- ev1`. `S › later` and `S › off` each contain `skipped`;
`S › good` has no child element. Every `time` is in seconds, so a test that
took 1500 ms (set `durationMs` on a result by hand) shows `time="1.500"`.

## JUnit escapes markup in names and messages

For a test named `a < b & "c"` whose reason is `x > y`, the XML contains
`a &lt; b &amp; &quot;c&quot;` and `x &gt; y`, and no raw `<` inside any
attribute value or the failure text.

## annotations are one error line per failure

`githubAnnotations(summary)` returns exactly one line, for `S › bad`:
`::error file=tests/t.test.md,line=<line of bad>,title=S › bad::` followed by
the reason with `%` as `%25` and the newline as `%0A`, then `%0A%0AEvidence:`
and `%0A- ev1`. With `{ file: (f) => 'sub/' + f }` the file is
`sub/tests/t.test.md`. A summary with no failures gives no lines.

## annotation properties escape colon and comma

For a failing test titled `a: b, c` in a file named `x:y.md`, the line has
`file=x%3Ay.md` and `title=S › a%3A b%2C c`, and the message escapes `\r` as
`%0D`, so the line itself contains no raw newline.

## the CLI writes the files when asked

Running `main(['--junit', out, '--rootDir', dir])` from `src/cli.js` is not
possible without Claude, so read `src/cli.js` instead: `--junit <path>` writes
`toJUnit(summary)` with `writeFile`, and annotations print only when
`process.env.GITHUB_ACTIONS === 'true'`, to stderr when `--json` is set.

## watch decides what to re-run

`plan(config, changed)` from `src/watch.js`, with a loaded config for the
project above plus `tests/setup.md`: changing `tests/t.test.md` gives tests
`['tests/t.test.md']` and no replay; changing `tests/setup.md` gives tests
`'all'`; changing `src/cart.js` gives no tests and `replay: true`;
changing both a test and `src/cart.js` gives both.

## watch re-runs after a debounce and ignores noise

`watch({ rootDir, debounceMs: 50, signal, runOnce, log })` from
`src/watch.js`, with `runOnce` recording its jobs: after writing
`tests/t.test.md`, `src/cart.js`, `node_modules/x/y.js` and `.mdtest/a` and
waiting a little, `runOnce` was called twice — first with patterns that match
only `tests/t.test.md` and `replay: false`, then with `patterns: null` and
`replay: true` — and aborting the signal makes `watch` resolve.

## replay-only skips tests that were never compiled

`run({ rootDir, replay: true, skipUncompiled: true })` with no scripts in
`.mdtest/` never calls `verify` and ends with the tests `skipped`, so
`success` is true; without `skipUncompiled` the same run fails them with
`Not compiled`.
