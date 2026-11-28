import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { formatTable, writeReports } from './coverage.js';
import { collect, run } from './run.js';
import { defaultReporter, formatList, toJSON } from './reporter.js';

const HELP = `mdtest — tests written in Markdown, checked by Claude

Usage
  mdtest [pattern...] [options]   Run the tests
  mdtest init [--testDir dir] [--force]
                                  Add a tests folder, config file and npm script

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
  -b, --bail                  Stop after the first failing test
  -j, --concurrency <n>       Tests checked at once (default 4; fix mode: 1)
  -m, --model <id>            Claude model, e.g. claude-opus-5-5
  -e, --effort <level>        low | medium | high | xhigh | max
      --timeout <ms>          Per-test timeout (default 300000)
      --maxBudgetUsd <usd>    Per-test spending cap
      --retries <n>           Retry a test that ended without a verdict
      --json                  Print results as JSON
      --outputFile <path>     Write JSON results to a file
      --rootDir <dir>         Project directory (default: cwd)
      --testDir <dir>         Test folder (default: tests)
      --version               Print the version
  -v, --verbose               Stream Claude's tool calls as it works
  -h, --help                  Show this help

Exit code is 1 when any test fails.`;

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
      bail: { type: 'boolean', short: 'b' },
      concurrency: { type: 'string', short: 'j' },
      model: { type: 'string', short: 'm' },
      effort: { type: 'string', short: 'e' },
      timeout: { type: 'string' },
      maxBudgetUsd: { type: 'string' },
      retries: { type: 'string' },
      json: { type: 'boolean' },
      outputFile: { type: 'string' },
      rootDir: { type: 'string' },
      config: { type: 'string', short: 'c' },
      testDir: { type: 'string' },
      force: { type: 'boolean' },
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
      retries: num(values.retries),
    },
  };

  if (values.list) {
    const { files } = await collect(options);
    console.log(values.json ? JSON.stringify(files, null, 2) : formatList(files));
    return 0;
  }

  const summary = await run({
    ...options,
    reporter: values.json ? {} : defaultReporter({ verbose: values.verbose }),
  });
  const json = toJSON(summary);
  if (summary.coverage) await reportCoverage(summary.coverage, rootDir, Boolean(values.json));
  if (values.json) console.log(JSON.stringify(json, null, 2));
  if (values.outputFile) await writeFile(values.outputFile, JSON.stringify(json, null, 2));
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
