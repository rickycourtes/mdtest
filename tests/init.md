# mdtest init

`init({ rootDir, testDir?, log })` from `src/init.js` returns the list of
files it wrote. Run it in fresh temporary directories with a silent `log`.

## scaffolds tests, config and an npm script in a Node project

In a directory whose `package.json` is `{ name: 'shop', scripts: { test: 'jest' } }`
written with 4-space indent:

- `init` returns `mdtest.config.json`, `tests/setup.md`, `tests/example.md`
  and `package.json`, in that order
- the config's `testDir` is `tests` and its `$schema` points into
  `node_modules/…/schema.json`
- `package.json` gains `scripts["test:md"] = "mdtest"`, keeps
  `scripts.test` as `jest`, and keeps its 4-space indent
- `collect({ rootDir })` from `src/run.js` finds only `tests/example.md`,
  with one `run` test and one `todo` test; the run test's body mentions
  `` `shop` `` and it has two context entries
- running `init` a second time writes nothing (returns an empty list)

## replaces the npm init placeholder test script

When `scripts.test` is `echo "Error: no test specified" && exit 1`, after
`init` the scripts are exactly `{ test: 'mdtest' }`.

## works without package.json and with a custom folder

In an empty directory with `testDir: 'spec'`, `init` returns
`mdtest.config.json`, `spec/setup.md` and `spec/example.md`, creates no
`package.json`, and `collect` finds only `spec/example.md`.
