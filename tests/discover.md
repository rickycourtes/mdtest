# Finding tests and loading config

`collect({ rootDir, patterns?, configPath? })` from `src/run.js` returns
`{ config, files }`, where each file has `file` (a path relative to the
root) and `tests`. Build each project in a fresh temporary directory.

## discovers tests/ and *.test.md, skipping README, setup and node_modules

In a project with `tests/cart.md`, `tests/deep/checkout.md`,
`tests/README.md`, `tests/setup.md`, `src/a.test.md`, `docs/b.spec.md`,
`notes.md` and `node_modules/pkg/d.test.md` (each with a heading and a leaf
test, except `setup.md`), `collect` finds exactly `docs/b.spec.md`,
`src/a.test.md`, `tests/cart.md` and `tests/deep/checkout.md`, sorted. With
`patterns: ['docs']` it finds only `docs/b.spec.md`.

## setup files become context for every test

With `tests/setup.md` containing an HTML comment and then `Code is in lib/.`,
and `tests/a.md` starting with `File context.` before `# A` / `## x`, the
test's `context` is `['Code is in lib/.', 'File context.']`.

When `mdtest.config.json` sets `setupFiles: ['docs/context.md']` and that
file doesn't exist, `collect` rejects with `Setup file not found: docs/context.md`.

## config from JS, a --config path, package.json, and unknown keys

- `mdtest.config.js` exporting `{ testDir: "spec", model: "claude-sonnet-5-5" }`:
  `config.model` is `claude-sonnet-5-5` and only `spec/a.md` is found, not
  `tests/ignored.md`.
- `configPath: 'config/mdtest.json'` with `{ rootDir: '..', testDir: 'checks' }`
  finds `checks/a.md`: `rootDir` is relative to the config file's folder.
  A `configPath` that doesn't exist rejects with `Config file not found`.
- `mdtest.config.json` with a typo key `modle` (next to `$schema`) rejects
  with `Unknown option in mdtest.config.json: modle`.
- `package.json` with `"mdtest": { "testDir": "." }` finds a root-level `a.md`.

## glob patterns

`globToRegExp` from `src/discover.js`: `**/*.test.md` matches `a.test.md`
and `x/y/a.test.md` but not `a.md`; `**/__tests__/**/*.md` matches
`src/__tests__/a.md` and `__tests__/deep/a.md`.
