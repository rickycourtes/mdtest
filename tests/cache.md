# Compiled tests

`run({ rootDir, verify, compile, … })` from `src/run.js`, in a temp project
with a `tests/t.test.md`. Every check here passes a fake `compile`, never
Claude, and a `verify` that throws if it is called. The fake `compile`
returns a verdict whose `pass` is whether the body contains `PASS`, with a
`script` that the test body names: `ok` is a script that exits 0, `bad` one
that throws an `AssertionError` with message `math holds`, `hang` one that
never exits. Results carry `source` (`compiled`, `replay` or `claude`),
`script` and `cacheNote`; the summary carries `pruned`. The fake returns
no `mutation`, so these runs set `mutationCheck: false` (see
`tests/mutation.md`).

## the first run compiles and saves the script; the second replays it with no compile call

A test with body `PASS ok` is `compiled` on the first run, and a file under
`.mdtest/tests/t.test/` starts with `// mdtest-test:` and `// mdtest-hash:`
lines. A second run calls `compile` zero times, the test is `passed` with
source `replay`, and its cost is 0.

## a failing replay fails the test with the script's assertion message

A test with body `FAIL bad` is compiled on the first run (both say fail).
On the second run it is `failed`, source `replay`, and its reason contains
`math holds`.

## a script that disagrees with the verdict is not saved

A test with body `PASS bad` (verdict pass, script fails) is `passed` with
source `claude`, a `cacheNote` that starts with `Not compiled:`, and no file
for it under `.mdtest/`. With body `PASS hang` and `timeout: 1500` the same
holds, and the note says `timed out`.

## editing a test's text recompiles only that test

With two compiled tests, changing one's body calls `compile` once, for that
test; the other replays.

## a full run prunes scripts of removed tests; a filtered run does not

After renaming a compiled test's heading, a run with `testNamePattern` set
leaves the old script in place and `pruned` is empty. A run with no filter
removes it and lists it in `pruned`.

## replay never calls Claude and fails tests that have no script

With `replay: true` and no `compile`, a compiled test replays, and a test
that was never compiled is `failed` with an error that starts with
`Not compiled:` and contains `--replay`. A file with frontmatter
`compile: false` has its tests `skipped`.

## a custom verify without compile keeps the old behaviour

`run({ verify })` with no `compile` calls `verify` for every test, writes
nothing under `.mdtest/`, and every result has source `claude`.
