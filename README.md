# <sup><img src="assets/icon.svg" width="48" height="48" alt="" align="texttop"></sup>&nbsp; mdtest

Tests written in Markdown and checked by Claude. You describe behaviour in
plain language, and Claude reads the code, runs commands and decides whether
each test passes. The output looks like Jest's. You write no test code and no
fixtures, and it works on any project in any language.

<img src="assets/screenshot.webp" alt="Screenshot of mdtest" width="720">

```md
# Cart

The `Cart` class lives in `src/cart.js`.

## totals

### sums price times quantity

A cart with 2 × apple at 50 and 1 × pear at 120 totals 220.

### applies a discount code

`total('SAVE10')` takes 10% off the total, rounded down to whole cents.
```

Running `npx mdtest` gives output like this:

```
 FAIL  tests/cart.md (9.8 s)
  Cart
    totals
      ✓ sums price times quantity (4.1 s)
      ✕ applies a discount code (5.7 s)

  ● Cart › totals › applies a discount code

    total() takes no arguments and applies no discount.

      src/cart.js:19 total() { return this.items.reduce(...) }

    at tests/cart.md:12

Test Suites: 1 failed, 1 total
Tests:       1 failed, 1 passed, 2 total
Time:        9.8 s
Cost:        $0.0312
```

Then `npx mdtest --fix` has Claude change the code until the failing tests
pass. The Markdown is the spec.

Claude checks each test once. While it checks, it also writes a small Node
script that tests the same thing, and mdtest saves it in `.mdtest/`. Later
runs execute those scripts with no Claude: they give the same answer every
time, take milliseconds and cost $0, until you edit the test's text. See
[Compiled tests](#compiled-tests).

- [Why mdtest](#why-mdtest)
- [Quick start](#quick-start)
- [Project layout](#project-layout)
- [Writing tests](#writing-tests)
- [Configuration](#configuration)
- [CLI](#cli)
- [How a test is checked](#how-a-test-is-checked)
- [Compiled tests](#compiled-tests)
- [CI](#ci)
- [Security](#security)
- [Cost and speed](#cost-and-speed)
- [Library](#library)

## Why mdtest

**The spec and the test are the same file.** A test is a sentence about
behaviour, so product owners, reviewers and new teammates can read it. When the
behaviour changes, you edit the sentence, and nothing else can fall out of
date.

**No test code to maintain.** There are no mocks, fixtures, page objects or
helper files. Each replay script checks only what its test states, so a
refactor the test doesn't mention doesn't break it. When a test does break,
the failure says why and gives the `file:line` or the command output that
shows it.

**One runner for every layer and every language.** The same Markdown can check
a function, a CLI, an HTTP endpoint, a build output or a migration, in any
language, because Claude uses your project's own commands. You don't need a
separate harness for each kind of test.

**Deterministic and free after the first run.** Claude checks each test once
and compiles it to a plain Node script. Later runs, CI included, replay those
scripts in milliseconds for $0, with no API key, until you edit the test. You
pay for Claude only when a test is new or changed. See
[Compiled tests](#compiled-tests).

**Reviewable.** The compiled scripts are committed in `.mdtest/`, so a pull
request shows the test's text and the exact code that checks it.

**Test-first in practice.** Write the behaviour you want, see it fail, and run
`--fix` to have Claude write the smallest change that makes it pass, without
being able to touch the spec.

**Nothing to migrate.** mdtest runs alongside Jest, Vitest, pytest or anything
else. It uses Jest's conventions (`describe` and `it` as headings, `skip:`,
`only:`, `todo:`, `-t`, `--bail`, JSON results), so it feels familiar from the
first run.

### When to keep your current runner

Start by adding mdtest next to your existing suite, not by replacing it. It is
strongest for acceptance, integration and contract tests, the checks people
describe in words. Keep code-based tests for:

- fine-grained unit tests on hot paths, where you need thousands of cases
  per second, including property-based and fuzz tests
- code-coverage gates (mdtest doesn't report coverage yet)
- checks that need exact control of time, randomness or mocked I/O

## Quick start

```bash
npm i -D @rickycourtes/mdtest
npx mdtest init      # tests/ folder, mdtest.config.json, an npm script
npx mdtest --list    # shows the tests it found (free, no Claude calls)
npx mdtest           # checks them
```

Requirements:

- Node 20.3 or later.
- A Claude credential: `ANTHROPIC_API_KEY` in the environment, or a one-time
  sign-in with the [Claude Code](https://code.claude.com) CLI.

mdtest runs Claude through the
[Claude Agent SDK](https://code.claude.com/docs/en/agent-sdk), which installs
with it. Your project doesn't need to be JavaScript: `npx` works anywhere,
and Claude runs whatever commands your project uses.

## Project layout

```
your-project/
├── mdtest.config.json      # optional; created by `mdtest init`
├── tests/
│   ├── setup.md            # context for every test: never run as a test
│   ├── cart.md             # a test file
│   ├── checkout/
│   │   └── payments.md     # folders nest freely
│   └── README.md           # ignored, so you can document your tests
└── src/
    └── cart.test.md        # *.test.md / *.spec.md also work next to the code
```

- **`tests/`**: every `.md` file in it is a test file, except `README.md` and
  setup files. Change the folder with `testDir`.
- **`tests/setup.md`**: Markdown that Claude reads before every test. Say what
  the project is, where code lives and how to run it, for example "Run the
  server with `npm start`; it listens on port 3000". This makes every test
  shorter, cheaper and more reliable. Add more files with `setupFiles`.
- **`*.test.md` and `*.spec.md`** are picked up anywhere, if you'd rather keep
  tests next to the code.

## Writing tests

| Markdown                         | Jest equivalent                            |
| -------------------------------- | ------------------------------------------ |
| Heading with sub-headings        | `describe`                                 |
| Heading with no sub-headings     | `it` / `test`: its text is the test        |
| Text under a `describe` heading  | Shared context for every test below it     |
| Text before the first heading    | Context for every test in the file         |
| `## skip: name`                  | `it.skip` (on a suite: skips all inside)   |
| `## only: name`                  | `it.only` (skips the rest of the file)     |
| `## todo: name`, or no text      | `it.todo`                                  |
| `<!-- comment -->`               | A note for people; never sent to Claude    |
| A file with no headings          | One test, named after the file             |
| `tests/setup.md`                 | `setupFiles`                               |

Headings inside code fences are ignored, so you can put shell snippets and
sample output in a test.

What makes a good test:

- **One behaviour per heading.** Each leaf is checked on its own, so a failure
  points at one thing.
- **Concrete expectations.** "`add('a', 50, 0)` throws" beats "validates
  quantities".
- **Say where to look**, in `setup.md` or a suite's context. Claude finds
  things faster and spends less.
- **Ask for a run** when that is the real check: "`npm run build` succeeds and
  writes `dist/index.js`", or "`GET /health` on the dev server returns 200".

## Configuration

`mdtest init` writes `mdtest.config.json`. mdtest looks for config in this
order:

1. the file passed with `--config path`
2. `mdtest.config.js` or `mdtest.config.mjs` (`export default { ... }`, or a
   function that returns the config)
3. `mdtest.config.json`
4. an `"mdtest"` key in `package.json`

```json
{
  "$schema": "./node_modules/@rickycourtes/mdtest/schema.json",
  "testDir": "tests",
  "setupFiles": ["tests/setup.md"],
  "model": "claude-opus-5-5",
  "effort": "medium",
  "concurrency": 4,
  "timeout": 300000,
  "maxBudgetUsd": 0.5
}
```

The `$schema` line gives you autocomplete and checking in your editor.
Unknown keys are an error, so a typo doesn't silently do nothing.

| Option                   | Default                                          | What it does                                                    |
| ------------------------ | ------------------------------------------------ | --------------------------------------------------------------- |
| `rootDir`                | the config file's folder                         | Project directory Claude works in                               |
| `testDir`                | `"tests"`                                        | Folder of Markdown tests                                        |
| `testMatch`              | `["<testDir>/**/*.md", "**/*.test.md", "**/*.spec.md"]` | Globs that find test files                               |
| `testPathIgnorePatterns` | `["/node_modules/", "/\\.git/", "/README\\.md$"]` | Regexes for paths to skip                                       |
| `setupFiles`             | `["<testDir>/setup.md"]`                         | Markdown context for every test. The default may be missing; a configured file must exist |
| `model`                  | Claude Code's default                            | Claude model ID                                                 |
| `effort`                 | model default                                    | `low`, `medium`, `high`, `xhigh` or `max`                       |
| `concurrency`            | `4`                                              | Tests checked at once (fix mode: 1)                             |
| `timeout`                | `300000`                                         | Per-test timeout, in ms                                         |
| `maxTurns`               | `40`                                             | Most agent turns per test                                       |
| `maxBudgetUsd`           | none                                             | Per-test spending cap                                           |
| `maxRunBudgetUsd`        | none                                             | Spending cap for the whole run (see [Cost and speed](#cost-and-speed)) |
| `tools`                  | `["Read", "Grep", "Glob", "Bash"]`               | Claude Code tools while checking (fix mode adds `Edit`, `Write`) |
| `retries`                | `0`                                              | Retries for a test that ended without a verdict                 |
| `votes`                  | `1`                                              | Verdicts per Claude check; they must all agree or the test fails and isn't compiled |
| `compile`                | `true`                                           | Compile each test into a replay script and replay it after      |
| `mutationCheck`          | `true`                                           | Keep a passing test's script only if it fails on a breaking edit; `"warn"` keeps it anyway, with a warning |
| `cacheDir`               | `".mdtest"`                                      | Folder for the replay scripts, relative to `rootDir`. Commit it |
| `sandbox`                | `false`                                          | Run Claude's commands in the SDK sandbox. See [Security](#security) |
| `coverage`               | `false`                                          | Collect coverage of what replay scripts run (see [Coverage](#coverage)) |
| `coverageDirectory`      | `"coverage"`                                     | Where coverage reports are written, relative to `rootDir`       |
| `coverageReporters`      | `["text", "json-summary"]`                       | `text` (table), `json-summary` (`coverage-summary.json`), `lcov` (`lcov.info`) |
| `replayRunner`           | `"node"`                                         | Language of replay scripts: `"node"`, `"python"`, `"shell"` or `{ "ext", "command" }` |

A test file can override `model`, `effort`, `timeout`, `maxTurns`,
`maxBudgetUsd`, `tools`, `retries`, `votes`, `compile` and `mutationCheck` in frontmatter:

```md
---
model: claude-haiku-5-5
timeout: 60000
tools: [Read, Grep]
---
# Docs
...
```

## CLI

```
mdtest [pattern...] [options]          Run the tests
mdtest init [--testDir dir] [--force]  Add a tests folder, config file and npm script
mdtest eject [pattern...] --to <node|jest|vitest> [--outDir dir] [--force]
                                       Turn compiled tests into plain test files (free)
mdtest lint [pattern...] [--max-warnings n]
                                       Warn on vague tests (free, no Claude)

  -c, --config <path>         Config file (default: mdtest.config.{js,mjs,json})
  -t, --testNamePattern <re>  Run only tests whose full name matches
      --fix                   Let Claude change code until tests pass
      --replay                Run only compiled scripts, never Claude (CI, hooks);
                              a test with no script for its text fails
      --recompile             Ignore compiled scripts and compile again
      --coverage              Collect coverage of the JS/TS that replay scripts run
      --coverageDirectory <dir>  Where coverage reports go (default: coverage)
      --list                  List the tests without running them (free)
      --sandbox               Run Claude's commands in the SDK sandbox: no network,
                              no Anthropic credentials (see Security)
  -b, --bail                  Stop after the first failing test
  -j, --concurrency <n>       Tests checked at once (default 4; fix mode: 1)
  -m, --model <id>            Claude model, e.g. claude-opus-5-5
  -e, --effort <level>        low | medium | high | xhigh | max
      --timeout <ms>          Per-test timeout (default 300000)
      --maxBudgetUsd <usd>    Per-test spending cap
      --maxRunBudgetUsd <usd> Spending cap for the whole run: once reached, no new
                              Claude check starts and the run fails (replays go on)
      --retries <n>           Retry a test that ended without a verdict
      --votes <n>             Check each test n times; all verdicts must agree
      --json                  Print results as JSON (Jest-like shape)
      --outputFile <path>     Write JSON results to a file
      --junit <path>          Write JUnit XML results to a file
  -w, --watch                 Re-run on changes (see below)
      --rootDir <dir>         Project directory (default: cwd)
      --testDir <dir>         Test folder (default: tests)
  -v, --verbose               Stream Claude's tool calls as it works
      --version               Print the version
```

Patterns are regexes matched against test file paths, as in Jest, or paths to
test files: `npx mdtest checkout`, `npx mdtest tests/cart.md`. The exit code
is 1 when any test fails.

`--watch` re-runs after changes, debounced. Editing a test or setup Markdown
file re-runs the affected tests, compiling as needed. Editing any other file
replays only the tests that are already compiled, so code edits never call
Claude. `node_modules`, `.git` and the cache folder are ignored.

`mdtest lint` prints `file:line  test name  — why` for each test that is
empty without `todo:`, has no concrete value (code span, quote, number, file
path or flag), or leans on a vague phrase like "works correctly" or "as
expected". It exits 1 when there are more warnings than `--max-warnings`
(default 0).

`mdtest init` never overwrites a file unless you pass `--force`. It adds a
`test` script to `package.json`, or `test:md` if `test` is already taken.

## How a test is checked

Each test runs in a fresh Claude session in the project directory, with the
`Read`, `Grep`, `Glob` and `Bash` tools. Claude is told to investigate, never
change project files, and return a structured verdict: `pass`, a one-line
`reason`, and `evidence` as `file:line` references or commands with their
output. A test passes only when every expectation in it holds. An
expectation that can't be checked fails.

The project's `CLAUDE.md` and `.claude/settings.json` are loaded, so project
conventions and permission rules apply.

With `--fix`, Claude can also use `Edit` and `Write`. It makes the smallest
change that makes the test true and must not edit Markdown test files. Fix
mode runs one test at a time and lists the files it changed under each test.
Commit before running it, so you can review the diff.

Retries apply only when Claude ends without a verdict (a timeout, an API
error). A failing verdict is never re-rolled.

## Compiled tests

The first time mdtest meets a test, Claude checks it as above and also writes
its replay script: a standalone program (a Node ES module by default) that checks the same
expectations through the project's real interfaces (its modules, commands or
servers) and exits 0 only when they all hold. Claude runs the script before
returning it. mdtest then runs it a second time itself, and keeps it only
when its result agrees with Claude's verdict. A script that disagrees is
dropped, the test reports Claude's verdict, and a `!` line under it says why.

```
.mdtest/tests/cart/cart-totals-applies-a-discount-code-3fa2c1.mjs
```

Each script is keyed by a hash of its test's name, body and the context
from its own file (text above its headings). Setup files are not part of
the key. Until that text changes, every run replays the
script with its runner (`node` by default), from the project root, under the test's `timeout`. Its
whole process group is killed when it ends, so a server it starts can't
outlive it. A failing replay shows the assertion message from the script.

- Edit a test and only the tests whose text changed are compiled again.
  Changing the code under test never recompiles: the script is the test,
  and it runs against the new code.
- Editing a setup file recompiles nothing. Setup files tell Claude where
  things are; the expectations live in the tests. If a setup change should
  change the scripts (a new port, a moved entry point), run `--recompile`,
  with a pattern to limit it. Scripts compiled before 0.4 kept setup files
  in their key: they still replay, and the next normal run (not `--replay`)
  rewrites their key, so upgrading recompiles nothing.
- A full run (no pattern, `-t` or `only:`) deletes the scripts of tests that
  no longer exist.
- `--recompile` compiles again, for example after a refactor the test
  doesn't mention breaks a script that reached too far in.
- `--replay` never calls Claude. A test with no script for its current text
  fails, so CI notices a test nobody compiled.
- `compile: false`, in the config or a file's frontmatter, keeps Claude as
  the judge on every run, for checks a script can't make (prose, design,
  judgement). `--replay` skips those tests.
- A script that exits 0 proves little if it can't fail. So for a passing
  test Claude also names a `mutation`, a small edit that breaks the code
  under test. mdtest applies it in a temporary copy of the project
  (`node_modules` linked, not copied) and keeps the script only if it fails
  there. Turn this off with `mutationCheck: false`.
- The mutation check edits a copy of the project, so it can't break what a
  test reaches outside it: a server already running, a database, a remote
  service. Such a script keeps passing on the copy, so it is never saved, and
  Claude checks the test again on every run. For those tests set
  `mutationCheck: "warn"` (config or frontmatter): the script is saved, and a
  `!` line and the `Scripts:` count say it was saved without a mutation check.
- Fix mode never uses or writes scripts. After a fix, a normal run replays
  the existing script against the fixed code.

### Replay runners

`replayRunner` sets the language Claude writes replay scripts in, so a
Python or Go project doesn't need Node-flavoured tests:

| Value                                  | Script | Run as                | Claude may use                                      |
| -------------------------------------- | ------ | --------------------- | --------------------------------------------------- |
| `"node"` (default)                     | `.mjs` | `node <script>`       | `node:` built-ins and the project's packages        |
| `"python"`                             | `.py`  | `python3 <script>`    | the standard library (`assert`, `unittest`) and installed packages |
| `"shell"`                              | `.sh`  | `sh -eu <script>`     | POSIX `sh` and the commands on the system           |
| `{ "ext": ".rb", "command": ["ruby"] }` | `.rb`  | `ruby <script>`       | that language's standard library and the project's packages |

A custom runner may also set `comment` (default `"#"`), the line-comment
marker for the script's header. A file's frontmatter can pick one of the
names (`replayRunner: python`). The runner is part of each script's hash,
so switching it compiles the affected tests again, and the next full run
deletes their old scripts. Node scripts compiled before this option existed
stay valid.

Commit `.mdtest/`. Then a clone or CI replays every compiled test with no
credential, and code review shows exactly what each test checks.

### Leaving mdtest

`mdtest eject --to node` (or `jest`, `vitest`) turns your compiled tests into
ordinary test files, with no Claude and no mdtest at run time:

```
mdtest eject [pattern] --to node [--outDir tests-ejected] [--force]
```

It writes one test file per Markdown file, with a `describe` per heading, an
`it` per test and the Markdown body as a comment. Each `it` runs its replay
script with its `replayRunner` from the project root and fails with the script's stdout
and stderr unless it exits 0. The scripts are copied next to the output, so
`.mdtest/` isn't needed. Tests whose script is stale or missing are skipped and
listed. Nothing is overwritten without `--force`.

## Coverage

`mdtest --replay --coverage` runs the compiled scripts with Node's built-in
V8 coverage (`NODE_V8_COVERAGE`, inherited by any process a script spawns)
and prints a Jest-like table of `% Funcs` and `% Lines` per source file,
plus `coverage/coverage-summary.json` in Istanbul's summary shape. Add
`"coverageReporters": ["text", "json-summary", "lcov"]` for `coverage/lcov.info`.

What it covers, and what it doesn't:

- Only **replays**. Tests Claude checks directly (not yet compiled,
  `compile: false`, `--fix`) run no code under coverage, so run it with
  `--replay` once the scripts are compiled.
- Only JS and TS **run under Node** from those scripts, in files that
  loaded: under `rootDir`, outside `node_modules`, `cacheDir`, the coverage
  folder and `*.test.*` / `*.spec.*` files. A file no script loaded is absent,
  not 0%. TypeScript counts only when Node runs it in place (type
  stripping); code transpiled by a loader isn't mapped back to its source.
- Lines are approximated from V8's byte ranges and the source text (comments
  and blank lines skipped). There is no branch data: `statements` repeats
  the line counts and `branches` is `Unknown` in the summary.
- A process killed by a timeout or by mdtest's cleanup of a server a script
  left running writes no coverage.

## CI

```yaml
# .github/workflows/mdtest.yml
name: mdtest
on: [pull_request]
jobs:
  mdtest:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: { node-version: 22 }
      - run: npm ci
      - run: npx mdtest --replay --outputFile mdtest-results.json
```

With `.mdtest/` committed, `--replay` needs no `ANTHROPIC_API_KEY`. Drop
`--replay` and add the key to have CI compile new or edited tests too, but
only on branches you trust: see [Security](#security).

## Security

mdtest runs code from the repository it tests, in two ways. Treat both as
you would `npm test` on that repository.

**Claude runs commands.** Compile, verify and fix runs go through the Claude
Agent SDK with `permissionMode: 'dontAsk'` and the tools in `tools` allowed,
`Bash` included, with the project as the working directory. Claude reads and
runs whatever it decides it needs: the project's scripts, its test suites,
`node -e`. It also loads the project's `CLAUDE.md` and `.claude/settings.json`
(`settingSources: ['project']`), which can add instructions, hooks and
permission rules. Whoever controls the repository's content (a test file, a
README, a source comment, `CLAUDE.md`) can steer what Claude does, and
anything Bash runs inherits the environment of the mdtest process, which holds
`ANTHROPIC_API_KEY` unless you turn on `sandbox`. Fix mode also lets Claude
edit files. A test file's frontmatter can change `tools`, so a test can
grant itself more tools than the config does.

**Replay scripts are code.** Everything in `.mdtest/` is a Node program that
`--replay` and normal runs execute with plain `node`, with your user's
permissions and no sandbox. Claude wrote it, but anyone can edit it in a pull
request. Review changes to `.mdtest/` the way you review any other code; a
diff there is a diff to code CI will run. mdtest removes `ANTHROPIC_*`
variables and `CLAUDE_CODE_OAUTH_TOKEN` from the environment replay scripts
get, always, since they never call Claude. Other secrets in the environment
(a `GITHUB_TOKEN`, cloud credentials) are passed through.

### Safe CI

- **Pull requests, from forks especially:** run `--replay` only, in a job
  with no secrets. The `pull_request` event already withholds repository
  secrets from fork PRs; keep it that way. A malicious PR can still run any
  code in that job (it can change `.mdtest/` or `package.json`), exactly as
  with any other test runner, so give the job nothing worth stealing.
- **Compiling (Claude, with `ANTHROPIC_API_KEY`):** only on `push` to
  branches you trust, or on a manual or scheduled trigger, after the change
  is reviewed and merged. Then commit the new `.mdtest/` scripts back, or
  compile locally and commit them in the PR.
- **Never** run mdtest from `pull_request_target` (or `workflow_run`) with a
  checkout of the PR's head. That runs the PR author's code and prompts with
  your secrets in scope.

### The `sandbox` option

`sandbox: true` in the config, or `--sandbox`, turns on the Claude Agent SDK's
own command sandbox (Seatbelt on macOS, bubblewrap on Linux and WSL) for
compile, verify and fix runs. With it:

- every Bash command Claude runs is sandboxed, and the
  `dangerouslyDisableSandbox` escape is ignored (`allowUnsandboxedCommands:
  false`);
- sandboxed commands get no network except localhost (`allowedDomains: []`,
  `strictAllowlist: true`, `allowLocalBinding: true`);
- `ANTHROPIC_API_KEY`, `ANTHROPIC_AUTH_TOKEN` and `CLAUDE_CODE_OAUTH_TOKEN`
  are unset inside the sandbox (`credentials.envVars` with `mode: 'deny'`);
- `WebFetch` and `WebSearch` are removed, since they run inside Claude Code
  and the sandbox does not cover them;
- the SDK's default filesystem rules apply: commands can write in the project
  folder and temp folders only;
- if the sandbox can't start (unsupported platform, bubblewrap missing),
  the run fails instead of running unsandboxed (`failIfUnavailable: true`).

Pass an object instead of `true` to change these. It is Claude Agent SDK
sandbox settings, merged over mdtest's: `network` key by key, and
`credentials.envVars` added to the three above. For example, to let commands
install packages:

```json
{ "sandbox": { "network": { "allowedDomains": ["registry.npmjs.org"] } } }
```

`sandbox` can't be set from a test's frontmatter. The SDK passes these as
flag settings, and per its settings docs the project's `.claude/settings.json`
can't loosen the keys above once they are set there.

What it does **not** prevent:

- **Prompt injection.** Claude still reads the repository and can be talked
  into a wrong verdict, or into writing a replay script that does something
  else. The sandbox limits what its commands can reach, not what it decides.
- **Replay scripts.** They run outside the sandbox. Review `.mdtest/`.
- **Reads.** Sandboxed commands can still read most files your user can
  (SSH keys, `~/.aws`, other env vars) unless you add
  `filesystem.denyRead` or `credentials` entries. With no network they have
  no direct way to send them out, but what they read can end up in Claude's
  verdict, in a replay script, or in files under the project.
- **The tools that are not Bash.** Read, Grep and Glob follow the permission
  rules, not the sandbox, and the Claude Code process itself holds the API key
  so it can call the API.
- **Unsupported platforms.** Native Windows has no sandbox here, and neither
  does a Linux machine or container without bubblewrap: `sandbox: true` fails
  on those rather than running unsandboxed.

For untrusted code, the dependable boundary is still the job itself: a
throwaway runner or container with no secrets beyond a spend-capped API key.

`--junit mdtest-junit.xml` writes JUnit XML for CI dashboards: a `testsuite`
per test file, a `testcase` per test, the reason and evidence in each
`failure`, `skipped` for skipped and todo tests, times in seconds. When
`GITHUB_ACTIONS=true`, each failure also prints as a
`::error file=…,line=…,title=…::reason` annotation, shown on the PR diff.

## Cost and speed

Compiling a test is a Claude session: seconds and a few cents. Replaying it
is a Node process: milliseconds and $0. Before a run, mdtest says how many
tests Claude will check. The summary prints the total cost and a `Scripts:`
line with how many tests replayed, compiled, could not compile, and were
pruned. A test that could not compile is checked by Claude again on every
run, so the summary warns about those in bold, with what they cost this run.
If a Claude check ends without reporting what it spent (its process
crashed or was killed), the cost line says the total is a lower bound and
how many checks went uncounted. To keep compiles down:

- Use `--list` (free) while writing tests.
- Run a slice with `-t` or a file pattern.
- Use a lower `effort` or a smaller `model` for simple checks.
- Set `maxBudgetUsd` as a per-test cap, and `maxRunBudgetUsd` (or
  `--maxRunBudgetUsd`) as a cap for the whole run. Each check may spend only
  what is left of the run's budget; once it is spent, no new check starts,
  the tests left are skipped (replays still run) and the run fails. Both caps
  can go a little over: the SDK checks a budget between Claude's turns, not
  during one, and checks already running finish.
- Keep `setup.md` specific, so Claude doesn't have to search for things.

## Library

```js
import { run, collect, parse, defaultReporter } from '@rickycourtes/mdtest';

const summary = await run({ rootDir: '.', reporter: defaultReporter() });
process.exitCode = summary.success ? 0 : 1;
```

`run` accepts a `verify(test, options)` function in place of Claude, for
example to try a reporter without API calls. A custom `verify` turns
compiling off unless you also pass `compile(test, options)`, a verifier whose
verdict carries the replay script as `script`. `run` also takes `replay` and
`recompile`, like the CLI flags. mdtest's own tests are Markdown
files in `tests/`.

## Try the example

```bash
git clone https://github.com/rickycourtes/mdtest && cd mdtest && npm i
npm run example          # checks example/tests/cart.md
npm run example -- --fix # Claude implements the discount code
```

`applies a discount code` fails on purpose. `--fix` makes it pass by
editing `example/src/cart.js`.

## License

MIT
