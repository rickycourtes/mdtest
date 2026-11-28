# Linting tests

`mdtest lint [pattern...]` (`node bin/mdtest.js lint`) parses the tests and
warns on vague ones, without calling Claude. `lint(files, sourceOf)` and
`formatLint(warnings)` from `src/lint.js` do the work; each warning is
`{ file, line, name, why }`, with `name` the test's full name.

Build a throwaway project with `tests/x.md`:

```md
# S
## vague
It works correctly and handles errors properly.
## empty
## todo: later
## concrete
`add(40, 2)` returns `42`.
## loads
The page loads as expected.
```

## warns on vague and empty tests, but not todo or concrete ones

`node bin/mdtest.js lint --rootDir <dir>` exits 1 and prints, for
`tests/x.md:2  S › vague`, one warning that there is no concrete value,
code span, command, file path or number, and one each for the phrases
`"works correctly"`, `"handles errors"` and `"properly"`;
`tests/x.md:4  S › empty` with `empty test`; and `tests/x.md:8  S › loads`
with no concrete value and `"as expected"`. Each line has the form
`file:line  test name  — why`. Nothing mentions `later` or `concrete`. The
last line is `7 warnings in 3 tests`.

## --max-warnings sets how many are allowed

The same command with `--max-warnings 7` exits 0; with `--max-warnings 6`
it exits 1.

## a pattern picks the files

With a second file `tests/ok.md` holding `# T` and `## fine` with body
``Prints `ok` and exits 0.``, `node bin/mdtest.js lint ok --rootDir <dir>`
prints `No lint warnings.` and exits 0.

## lint never calls Claude

`src/lint.js` imports nothing, and the `lint` branch of `main` in
`src/cli.js` returns before `run` is called.
