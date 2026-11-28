# Mutation check

`run({ rootDir, verify, compile, … })` from `src/run.js`, in a temp project
with a `tests/t.test.md`, a `lib.js` that exports `add = (a, b) => a + b`
and a `node_modules/` folder. Every check passes a fake `compile`, never
Claude. It returns `pass: true` with a `script` that imports `lib.js` from
`process.cwd()`. A strict script asserts `add(2, 2) === 4`; a vacuous one
only exits 0. The fake returns a `mutation` that turns `a + b` into
`a - b` in `lib.js`, unless the test body asks for another one.

## a script that fails on the mutated code is saved

A strict script with the mutation is `compiled`, has no `cacheNote`, and a
file for it exists under `.mdtest/`. `lib.js` in the project is unchanged
after the run, and no `mdtest-mutant-` folder is left in the system temp
directory.

## a script that still passes on the mutated code is not saved

A vacuous script with the mutation is `passed` with source `claude`, a
`cacheNote` that starts with `Not compiled:` and mentions `can't fail`,
and no file for it under `.mdtest/`.

## a missing or unusable mutation means the script is not saved

With no `mutation`, with a search text that is not in `lib.js`, or with a
file outside the project (`../x.js`) or in `node_modules/`, a strict script
is not saved and its `cacheNote` starts with `Not compiled:`.

## the mutated copy links node_modules instead of copying it

A strict script that also imports a package from the project's
`node_modules/` is saved: the package resolves in the temp copy.

## mutationCheck: false keeps the old behaviour

With `mutationCheck: false`, a vacuous script with no mutation is
`compiled` and saved.

## failing verdicts are not mutation-checked

A fake verdict of `pass: false` with a script that exits 1 and no mutation
is compiled and saved.
