import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { collect, run } from './run.js';
import { defaultReporter, formatList, toJSON } from './reporter.js';

const HELP = `mdtest — tests written in Markdown, checked by Claude

Usage
  mdtest [pattern...] [options]   Run the tests
  mdtest init [--testDir dir] [--force]
                                  Add a tests folder, config file and npm script
  mdtest eject [pattern...] --to <node|jest|vitest> [--outDir dir] [--force]
                                  Turn compiled tests into plain test files (free)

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
      --to <runner>           eject: node (default), jest or vitest
      --outDir <dir>          eject: output folder (default: tests-ejected)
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
  if (values.json) console.log(JSON.stringify(json, null, 2));
  if (values.outputFile) await writeFile(values.outputFile, JSON.stringify(json, null, 2));
  return summary.success ? 0 : 1;
}
