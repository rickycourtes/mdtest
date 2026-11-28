# Eject

`eject({ rootDir, to?, outDir?, force?, patterns?, log })` from `src/eject.js`,
in a temp project with a `tests/cart.md` whose headings are `Cart` › `totals`
› `adds up` and `Cart` › `fails`. Compiled scripts are made by hand with
`store` from `src/cache.js` (never Claude): `adds up` prints `ok` and exits 0,
`fails` prints `out` to stdout and `boom` to stderr and exits 3. `log` is a
no-op unless a test says otherwise. Nothing here calls Claude.

## the node target writes a node:test file that mirrors the headings

After `eject({ rootDir })`, `tests-ejected/tests/cart.test.mjs` exists, imports
`node:test`, has a `describe("Cart"` containing `describe("totals"` and an
`it("adds up"`, and contains the test's Markdown body as `//` comments. The
script is copied to `tests-ejected/scripts/tests/cart/`, and the result lists
two ejected tests.

## the ejected file runs the scripts and reports a failure's output

Running `node --test tests-ejected/tests/cart.test.mjs` in the temp project
(pass the file, not the folder: Node 21 to 24 don't expand folders) (it works with
`.mdtest/` deleted first) exits non-zero, `adds up` passes, and `fails` is
reported failed with `exited 3`, `out` and `boom` in its message.

## stale and uncompiled tests are skipped and reported

After editing the body of `adds up`, a new `eject` into a fresh `--outDir`
lists it under `stale` and not `ejected`. A third test that never had a script
is listed under `uncompiled`. Neither appears in the output file, and the log
output has a `Stale` and an `Uncompiled` section.

## it never overwrites without force

A second `eject` into the same `outDir` rejects with a message containing
`--force` and changes no file. With `force: true` it succeeds.

## jest and vitest targets, and bad targets

`to: 'jest'` writes `cart.test.js` using `require` plus an `outDir/package.json`
of type `commonjs`; `to: 'vitest'` writes `cart.test.mjs` importing from
`vitest`. `to: 'mocha'` rejects with a message naming `node, jest, vitest`.
