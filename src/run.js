import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from './parse.js';
import { findTestFiles, loadConfig, readSetupFiles } from './discover.js';
import { verifyWithClaude } from './claude.js';

/**
 * @typedef {import('./parse.js').TestCase} TestCase
 * @typedef {import('./parse.js').TestFile} TestFile
 * @typedef {'passed' | 'failed' | 'skipped' | 'todo'} Status
 * @typedef {{
 *   test: TestCase, status: Status, durationMs: number, costUsd: number, attempts: number,
 *   verdict?: import('./claude.js').Verdict, error?: string,
 * }} TestResult
 * @typedef {{
 *   files: { file: string, results: TestResult[] }[], results: TestResult[],
 *   durationMs: number, costUsd: number, success: boolean, bailed: boolean,
 * }} RunSummary
 * @typedef {{
 *   onStart?: (info: { files: TestFile[], fix: boolean }) => void,
 *   onTestStart?: (test: TestCase) => void,
 *   onTestEvent?: (test: TestCase, event: { kind: string, text: string }) => void,
 *   onTestDone?: (result: TestResult) => void,
 *   onFileDone?: (file: string, results: TestResult[]) => void,
 *   onDone?: (summary: RunSummary) => void,
 * }} Reporter
 * @typedef {{
 *   rootDir?: string, configPath?: string, patterns?: string[], testNamePattern?: string, fix?: boolean, bail?: boolean,
 *   verbose?: boolean, verify?: import('./claude.js').Verifier, reporter?: Reporter,
 *   config?: Partial<import('./discover.js').Config>,
 * }} RunOptions
 */

/**
 * Finds and parses test files without running anything.
 * @param {RunOptions} [options]
 * @returns {Promise<{ config: import('./discover.js').Config, files: TestFile[] }>}
 */
export async function collect(options = {}) {
  const config = await loadConfig(options.rootDir ?? process.cwd(), options.config, options.configPath);
  const [paths, setup] = await Promise.all([findTestFiles(config, options.patterns), readSetupFiles(config)]);
  const files = await Promise.all(
    paths.map(async (p) => parse(await readFile(join(config.rootDir, p), 'utf8'), p)),
  );
  // Setup files are context for every test, ahead of the test file's own.
  const shared = setup.map((s) => s.text);
  if (shared.length) for (const f of files) for (const t of f.tests) t.context = [...shared, ...t.context];
  if (options.testNamePattern) {
    const re = new RegExp(options.testNamePattern, 'i');
    for (const f of files) for (const t of f.tests) if (!re.test(t.fullName) && t.mode !== 'todo') t.mode = 'skip';
  }
  return { config, files };
}

/**
 * @param {RunOptions} [options]
 * @returns {Promise<RunSummary>}
 */
export async function run(options = {}) {
  const started = Date.now();
  const { config, files } = await collect(options);
  const verify = options.verify ?? verifyWithClaude;
  const reporter = options.reporter ?? {};
  const fix = Boolean(options.fix);
  // Fixes edit the project, so they run one at a time.
  const concurrency = fix ? 1 : Math.max(1, Number(config.concurrency) || 1);
  const bail = new AbortController();

  reporter.onStart?.({ files, fix });

  /** @type {Map<string, TestResult[]>} */
  const byFile = new Map(files.map((f) => [f.file, []]));
  /** @type {Map<string, number>} */
  const remaining = new Map(files.map((f) => [f.file, f.tests.length]));
  const order = new Map(files.flatMap((f) => f.tests.map((t, i) => [t.id, i])));

  /** @param {TestResult} result */
  const finish = (result) => {
    const list = /** @type {TestResult[]} */ (byFile.get(result.test.file));
    list.push(result);
    reporter.onTestDone?.(result);
    const left = /** @type {number} */ (remaining.get(result.test.file)) - 1;
    remaining.set(result.test.file, left);
    if (left === 0) {
      list.sort((a, b) => /** @type {number} */ (order.get(a.test.id)) - /** @type {number} */ (order.get(b.test.id)));
      reporter.onFileDone?.(result.test.file, list);
    }
  };

  for (const f of files) if (f.tests.length === 0) reporter.onFileDone?.(f.file, []);

  /** @type {{ test: TestCase, opts: TestFile['options'] }[]} */
  const queue = [];
  for (const f of files) {
    for (const test of f.tests) {
      if (test.mode === 'skip' || test.mode === 'todo') {
        finish({ test, status: test.mode === 'todo' ? 'todo' : 'skipped', durationMs: 0, costUsd: 0, attempts: 0 });
      } else queue.push({ test, opts: f.options });
    }
  }

  const worker = async () => {
    for (let job = queue.shift(); job; job = queue.shift()) {
      const { test, opts } = job;
      if (bail.signal.aborted) {
        finish({ test, status: 'skipped', durationMs: 0, costUsd: 0, attempts: 0 });
        continue;
      }
      reporter.onTestStart?.(test);
      const result = await runOne(test, { ...config, ...pick(opts) }, verify, fix, bail.signal, reporter);
      finish(result);
      if (options.bail && result.status === 'failed') bail.abort();
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));

  const all = files.flatMap((f) => /** @type {TestResult[]} */ (byFile.get(f.file)));
  /** @type {RunSummary} */
  const summary = {
    files: files.map((f) => ({ file: f.file, results: /** @type {TestResult[]} */ (byFile.get(f.file)) })),
    results: all,
    durationMs: Date.now() - started,
    costUsd: all.reduce((s, r) => s + r.costUsd, 0),
    success: all.every((r) => r.status !== 'failed'),
    bailed: bail.signal.aborted,
  };
  reporter.onDone?.(summary);
  return summary;
}

/**
 * @param {TestCase} test
 * @param {import('./discover.js').Config} config
 * @param {import('./claude.js').Verifier} verify
 * @param {boolean} fix
 * @param {AbortSignal} bailSignal
 * @param {Reporter} reporter
 * @returns {Promise<TestResult>}
 */
async function runOne(test, config, verify, fix, bailSignal, reporter) {
  const started = Date.now();
  let costUsd = 0;
  let attempts = 0;
  let last;
  const tries = 1 + Math.max(0, Number(config.retries) || 0);
  while (attempts < tries) {
    attempts++;
    const timeout = AbortSignal.timeout(Number(config.timeout));
    const signal = AbortSignal.any([timeout, bailSignal]);
    last = await verify(test, {
      cwd: config.rootDir,
      model: config.model,
      effort: config.effort,
      tools: config.tools,
      maxTurns: config.maxTurns,
      maxBudgetUsd: config.maxBudgetUsd,
      fix,
      signal,
      onEvent: reporter.onTestEvent ? (e) => reporter.onTestEvent?.(test, e) : undefined,
    }).catch((err) => ({ error: String(err?.message ?? err), costUsd: 0, turns: 0, durationMs: 0 }));
    if (timeout.aborted) last = { ...last, verdict: undefined, error: `Timed out after ${config.timeout} ms` };
    costUsd += last.costUsd ?? 0;
    // Retry only when Claude could not reach a verdict, never to re-roll a failure.
    if (last.verdict || bailSignal.aborted) break;
  }
  const verdict = last?.verdict;
  return {
    test,
    status: verdict?.pass ? 'passed' : 'failed',
    durationMs: Date.now() - started,
    costUsd,
    attempts,
    ...(verdict ? { verdict } : {}),
    ...(!verdict && last?.error ? { error: last.error } : {}),
  };
}

/** Per-file frontmatter keys that may override the config. */
function pick(opts) {
  const keys = ['model', 'effort', 'timeout', 'maxTurns', 'maxBudgetUsd', 'tools', 'retries'];
  return Object.fromEntries(keys.filter((k) => opts[k] !== undefined).map((k) => [k, opts[k]]));
}
