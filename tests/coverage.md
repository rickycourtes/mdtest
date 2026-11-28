# Coverage

`run({ rootDir, coverage: … })` and the helpers in `src/coverage.js`, in a
temp project. Replay scripts are written by hand with `store` from
`src/cache.js`, using the test's text from `collect`, so no check calls
Claude. Compile with a fake `compile`, never Claude, as in `tests/cache.md`:
the project has `src/lib.js` with one called function `used()` and one
never-called function `unused()`, each over a few lines, and a compiled
test whose script imports `../../../src/lib.js` and calls `used()`.

## coverage is off by default and measures only project source

A run without the `coverage` config has no `summary.coverage`. With
`config: { coverage: true }`, `summary.coverage.files` has exactly one
entry, `src/lib.js`: not the script under `.mdtest/`, not anything under
`node_modules/`, and not a `*.test.js` file the script also imports.

## functions and lines come out as expected

For that file, `unused` has count 0 and `used` count above 0. `toSummary`
gives `functions.pct` of 50 and a `lines.pct` strictly between 0 and 100;
`formatTable` lists `src/lib.js` and the uncovered line numbers of `unused`.

## children of a replay are covered too

A script that runs `unused()` only inside a `child_process` it spawns with
`process.execPath` makes `unused` count above 0.

## the CLI writes the reports

`node bin/mdtest.js --replay --coverage --rootDir <project>` prints a table
with `% Lines`, and writes `coverage/coverage-summary.json` whose `total`
has `lines`, `statements`, `functions` and `branches`, with absolute file
paths as the other keys. With `coverageReporters: ["lcov"]` in the project's
config it writes `coverage/lcov.info` (containing `SF:` and `end_of_record`)
and no JSON summary.
