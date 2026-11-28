# Replay runners

`run({ rootDir, verify, compile, … })` from `src/run.js`, in a temp project
with a `tests/` folder. Every check passes a fake `compile`, never Claude,
and a `verify` that throws if it is called. The fake `compile` returns a
verdict whose `pass` is whether the body contains `PASS`, with a `script`
the body names: `pyok` is a Python script that exits 0, `pybad` one that runs
`assert 1 + 1 == 3, "math holds"`, `shok` a shell script that runs
`test -d tests`, `shbad` one that prints `math holds` to stderr and exits 1.
The `replayRunner` option is set in `mdtest.config.json` or in a test file's
frontmatter. Python needs `python3` on the PATH.

## python scripts are saved as .py with # headers and replayed with python3

With `replayRunner: "python"` in the config, a test with body `PASS pyok` is
`compiled` on the first run and its script under `.mdtest/` ends in `.py`
and starts with `# mdtest-test:` and `# mdtest-hash:` lines. A second run
calls `compile` zero times and the test is `passed` with source `replay`. A
test with body `FAIL pybad` replays as `failed` with a reason containing
`AssertionError: math holds`.

## shell scripts from frontmatter are saved as .sh and run with sh -eu

A file with frontmatter `replayRunner: shell` compiles `PASS shok` to a `.sh`
script with `#` header lines. On replay it passes, and `FAIL shbad` fails
with a reason containing `math holds`. A script that only echoes an unset
variable (`echo "$NOT_SET"`) exits non-zero, because it runs with `set -eu`.

## the compile verifier is told which runner to write for

The `options` the fake `compile` receives carry `runner`, whose `name` is
`python`, `shell` or `node` to match the test's file, and the compile rules
from `compileRules(runner)` in `src/claude.js` name `python3` for Python and
`set -eu` for shell, while still requiring exit 0 only when every
expectation holds.

## switching runners recompiles and a full run prunes the old script

After a test is compiled with the python runner, changing the file's
`replayRunner` to `node` calls `compile` again for it, and the run's
`pruned` lists the old `.py` script. A Node test compiled before runners
existed keeps its hash: `specHash(test)` with the node runner equals the
sha256 of `{ v, name, context, body }`, so it is not recompiled.

## a custom runner and bad values

`replayRunner: { "ext": ".py3", "command": ["python3", "-I"] }` compiles to a
`.py3` script that replays with that command. An unknown name such as
`"perl"`, in the config or a file's frontmatter, makes `collect` throw an
error that contains `Unknown replayRunner`.
