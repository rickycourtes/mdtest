# Votes

`votes: n` (config, frontmatter or `--votes <n>`, default 1) has
`run({ rootDir, verify, compile, reporter: {}, config })` from `src/run.js`
ask for n verdicts per test that is checked rather than replayed. Every
check here uses a fake `verify`, never Claude: it reports cost `0.01` and
waits about 10 ms per call, and counts its calls per test name. It passes
when the body contains `PASS`; when the body contains `FLIP` it passes on
odd-numbered calls for that test (counted when the call starts) and fails
with reason `nope` on even ones.

## agreeing votes pass and sum their cost

With `votes: 3` and concurrency 4, a test whose body is `PASS` calls
`verify` 3 times, ends `passed` with `attempts` 3, and its `costUsd` rounds
to `0.03`. A body of `nope` (no `PASS`) also calls it 3 times and ends
`failed` with reason `nope`.

## disagreeing votes fail and list each verdict

With `votes: 3`, a test whose body is `FLIP` ends `failed`. Its
`verdict.reason` starts with `The 3 votes disagree (2 pass, 1 fail):`
and then has one line per vote, in call order: `1. pass — ok`,
`2. fail — nope`, `3. pass — ok` (the fake's passing reason being `ok`).

## votes share the run's concurrency

With `votes: 3`, `concurrency: 2` and two `PASS` tests, `verify` is called
6 times but never has more than 2 calls in flight at once.

## frontmatter sets votes per file

With no `votes` in config, a file whose frontmatter is `votes: 2` calls
`verify` twice for its one `PASS` test, and a file with no frontmatter calls
it once.

## disagreement is never compiled

Pass `compile` as a fake that calls the same `verify` and adds
`script: 'process.exit(0)'` to a passing verdict (`process.exit(1)` to a
failing one). With `votes: 3` and `mutationCheck: false` (these scripts
can't fail, and this test is about votes), a `PASS` test ends with `source`
`compiled` and a script under `.mdtest/`. A `FLIP` test ends `failed` with
`source` `claude`, no `script`, `cacheNote` `Not compiled: the votes
disagree.`, and no file for it under `.mdtest/`.

## fix mode takes one vote

With `votes: 3` and `fix: true`, a `PASS` test calls `verify` once.
