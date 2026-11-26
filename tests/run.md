# Running tests

`run({ rootDir, verify, reporter, … })` from `src/run.js` returns a summary
with `results` (each with `test`, `status`, `attempts`, `error`), `success`,
`costUsd` and `bailed`. Every check here uses a fake `verify`, never Claude:
it passes when the body contains `PASS`, fails with reason `nope` otherwise,
returns `{ error: 'boom' }` when the body contains `ERROR`, and reports a
cost of `0.01` per call.

## reports statuses, sums cost and fails the run on failure

For `t.test.md` with suite `# S` and leaves `good` (PASS), `bad` (`no`),
`todo: later`, `skip: off` and `broken` (ERROR), run with
`defaultReporter({ write, color })` from `src/reporter.js` (colours turned
into identity functions so the output is plain):

- statuses are good passed, bad failed, later todo, off skipped,
  broken failed; `success` is false; total cost rounds to $0.03
- the output contains ` FAIL  t.test.md`, `✓ good`, `● S › bad` followed by
  a blank line and `    nope`, the same for `broken` with `boom`,
  `Tests:` with `2 failed, 1 skipped, 1 todo, 1 passed, 5 total`, and
  `Test Suites: 1 failed, 1 total`
- `toJSON(summary)` has `numFailedTests` 2, and the skipped test's
  assertion status is `pending`

## testNamePattern skips tests that don't match

With leaves `alpha` and `beta`, `testNamePattern: 'alp'` calls `verify`
only for `S › alpha`; `beta` is `skipped`.

## bail stops after the first failure

With leaves `a` (fails), `b` and `c`, `bail: true` and concurrency 1,
`verify` is called once, `bailed` is true, and the statuses are failed,
skipped, skipped.

## frontmatter overrides config, and fix runs one at a time

With `mdtest.config.json` `{ model: 'claude-opus-5-5', concurrency: 8 }`,
`a.test.md` whose frontmatter sets `model: claude-haiku-5-5`, and
`b.test.md` with none, `run` with `fix: true` and a `verify` that takes a
few milliseconds never has two checks in flight at once. `verify` receives
model `claude-haiku-5-5` for `A › x` and `claude-opus-5-5` for `B › y`, and
`fix: true` in its options.

## retries only when no verdict came back, and times out slow tests

With `retries: 1` and `timeout: 50`: a test whose first `verify` call
returns `{ error: 'overloaded' }` and whose second passes ends `passed` with
`attempts` 2. A test whose `verify` waits until `options.signal` aborts ends
`failed` with an error matching `Timed out after 50 ms`.

## the prompt carries the file, name, context and body

`buildPrompt` from `src/claude.js`, given a test with `file: 'a.test.md'`,
`line: 3`, `fullName: 'S › n'`, `context: ['Background.']` and
`body: 'It works.'`, contains `Test file: a.test.md:3`, `Test: S › n`,
`Background.` inside a `<context>` block and `It works.` inside a `<test>`
block, each on its own lines.
