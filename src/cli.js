import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { join, relative, resolve } from 'node:path';
import { formatTable, writeReports } from './coverage.js';
import { collect, run } from './run.js';
import { defaultReporter, formatList, githubAnnotations, toJSON, toJUnit } from './reporter.js';

const HELP = `mdtest — tests written in Markdown, checked by Claude

Usage
  mdtest [pattern...] [options]   Run the tests
  mdtest init [--testDir dir] [--force]
                                  Add a tests folder, config file and npm script
  mdtest eject [pattern...] --to <node|jest|vitest> [--outDir dir] [--force]
                                  Turn compiled tests into plain test files (free)
  mdtest lint [pattern...] [--max-warnings n]
                                  Warn on vague tests (free, no Claude)

  Patterns filter test file paths (regex), or name test files directly.
  Test files: every .md in tests/ (except README.md and setup.md),
  plus **/*.test.md and **/*.spec.md anywhere.

Options
  -c, --config <path>         Config file (default: mdtest.config.{js,mjs,json})
  -t, --testNamePattern <re>  Run only tests whose full name matches
      --fix                   Let Claude change code until tests pass
      --replay                Run only compiled scripts, never Claude (CI, hooks);
                              a test with no script for its text fails
      --recompile             Ignore compiled scripts and compile again
      --coverage              Collect coverage of the JS/TS that replay scripts run
                              (not Claude-checked runs); table + coverage/
      --coverageDirectory <dir>  Where reports go (default: coverage)
      --list                  List the tests without running them (free)
      --sandbox               Run Claude's commands in the SDK sandbox: no network,
                              no Anthropic credentials (see README "Security")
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
      --json                  Print results as JSON
      --outputFile <path>     Write JSON results to a file
      --junit <path>          Write JUnit XML results to a file
  -w, --watch                 Re-run on changes: edited tests re-run (compiling as
                              needed); other files replay compiled scripts only
      --rootDir <dir>         Project directory (default: cwd)
      --testDir <dir>         Test folder (default: tests)
      --to <runner>           eject: node (default), jest or vitest
      --outDir <dir>          eject: output folder (default: tests-ejected)
      --version               Print the version
  -v, --verbose               Stream Claude's tool calls as it works
  -h, --help                  Show this help

On GitHub Actions (GITHUB_ACTIONS=true) failures also print as ::error annotations.
Exit code is 1 when any test fails, or for lint, when there are more
warnings than --max-warnings (default 0).`;

/** @param {string[]} argv */
export async function main(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      testNamePattern: { type: 'string', short: 't' },
      fix: { type: 'boolean' },
      replay: { type: 'boolean' },
      recompile: { type: 'boolean' },
      coverage: { type: 'boolean' },
      coverageDirectory: { type: 'string' },
      list: { type: 'boolean' },
      sandbox: { type: 'boolean' },
      bail: { type: 'boolean', short: 'b' },
      concurrency: { type: 'string', short: 'j' },
      model: { type: 'string', short: 'm' },
      effort: { type: 'string', short: 'e' },
      timeout: { type: 'string' },
      maxBudgetUsd: { type: 'string' },
      maxRunBudgetUsd: { type: 'string' },
      retries: { type: 'string' },
      votes: { type: 'string' },
      'max-warnings': { type: 'string' },
      json: { type: 'boolean' },
      outputFile: { type: 'string' },
      junit: { type: 'string' },
      watch: { type: 'boolean', short: 'w' },
      rootDir: { type: 'string' },
      config: { type: 'string', short: 'c' },
      testDir: { type: 'string' },
      force: { type: 'boolean' },
      to: { type: 'string' },
      outDir: { type: 'string' },
      verbose: { type: 'boolean', short: 'v' },
      help: { type: 'boolean', short: 'h' },
      version: { type: 'boolean' },
    },
  });

  if (values.help) {
    console.log(HELP);
    return 0;
  }
  if (values.version) {
    const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
    console.log(pkg.version);
    return 0;
  }

  const rootDir = resolve(values.rootDir ?? process.cwd());
  if (positionals[0] === 'init') {
    const { init } = await import('./init.js');
    await init({ rootDir, testDir: values.testDir, force: values.force });
    return 0;
  }

  if (positionals[0] === 'eject') {
    const { eject } = await import('./eject.js');
    await eject({
      rootDir,
      configPath: values.config,
      patterns: positionals.slice(1),
      to: values.to,
      outDir: values.outDir,
      force: values.force,
    });
    return 0;
  }

  const num = (v) => (v === undefined ? undefined : Number(v));
  const options = {
    rootDir,
    configPath: values.config,
    patterns: positionals,
    testNamePattern: values.testNamePattern,
    fix: values.fix,
    replay: values.replay,
    recompile: values.recompile,
    bail: values.bail,
    config: {
      testDir: values.testDir,
      coverage: values.coverage,
      coverageDirectory: values.coverageDirectory,
      model: values.model,
      effort: values.effort,
      concurrency: num(values.concurrency),
      timeout: num(values.timeout),
      maxBudgetUsd: num(values.maxBudgetUsd),
      maxRunBudgetUsd: num(values.maxRunBudgetUsd),
      retries: num(values.retries),
      sandbox: values.sandbox || undefined,
      votes: num(values.votes),
    },
  };

  if (positionals[0] === 'lint') {
    const { lint, formatLint } = await import('./lint.js');
    const { config, files } = await collect({ ...options, patterns: positionals.slice(1) });
    const sources = new Map(await Promise.all(
      files.map(async (f) => /** @type {[string, string]} */ ([f.file, await readFile(join(config.rootDir, f.file), 'utf8')])),
    ));
    const warnings = lint(files, (file) => sources.get(file));
    console.log(values.json ? JSON.stringify(warnings, null, 2) : formatLint(warnings));
    const max = num(values['max-warnings']) ?? 0;
    return warnings.length > max ? 1 : 0;
  }

  if (values.list) {
    const { files } = await collect(options);
    console.log(values.json ? JSON.stringify(files, null, 2) : formatList(files));
    return 0;
  }

  /** Runs once and writes every output; returns the summary. */
  const once = async (extra = {}) => {
    const summary = await run({
      ...options,
      ...extra,
      reporter: values.json ? {} : defaultReporter({ verbose: values.verbose }),
    });
    const json = toJSON(summary);
    if (summary.coverage) await reportCoverage(summary.coverage, rootDir, Boolean(values.json));
    if (values.json) console.log(JSON.stringify(json, null, 2));
    if (values.outputFile) await writeFile(values.outputFile, JSON.stringify(json, null, 2));
    if (values.junit) await writeFile(values.junit, toJUnit(summary));
    if (process.env.GITHUB_ACTIONS === 'true') {
      // stderr under --json, so stdout stays parseable.
      const print = values.json ? (l) => console.error(l) : (l) => console.log(l);
      const repoPath = (f) => relative(process.cwd(), resolve(rootDir, f)).split('\\').join('/');
      for (const line of githubAnnotations(summary, { file: repoPath })) print(line);
    }
    return summary;
  };

  if (values.watch) {
    const { watch } = await import('./watch.js');
    await once();
    await watch({
      rootDir,
      configPath: values.config,
      config: options.config,
      runOnce: ({ patterns, replay }) =>
        once({ patterns: patterns ?? options.patterns, replay: replay || options.replay, skipUncompiled: replay }),
    });
    return 0;
  }

  const summary = await once();
  return summary.success ? 0 : 1;
}

/**
 * @param {import('./coverage.js').CoverageReport} report
 * @param {string} rootDir
 * @param {boolean} quiet keep stdout clean for --json
 */
async function reportCoverage(report, rootDir, quiet) {
  const out = quiet ? console.error : console.log;
  if (!report.files.length) {
    out('\nCoverage: no data. Only code that replay scripts ran is measured (not Claude-checked runs); run `mdtest --replay --coverage` after the tests are compiled.');
    return;
  }
  if (report.reporters.includes('text')) out(`\n${formatTable(report.files)}`);
  const written = await writeReports(report, rootDir);
  if (written.length) out(`Coverage written to ${written.join(', ')}`);
}
