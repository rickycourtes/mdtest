import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { parse } from './parse.js';
import { findTestFiles, loadConfig, readSetupFiles } from './discover.js';
import { compileWithClaude, verifyWithClaude } from './claude.js';
import { collectCoverage, makeRawDir, removeRawDir } from './coverage.js';
import { exitText, lookup, mutantCopy, prune, replay, replayReason, resolveRunner, stage, store, upgradeHeader } from './cache.js';

/**
 * @typedef {import('./parse.js').TestCase} TestCase
 * @typedef {import('./parse.js').TestFile} TestFile
 * @typedef {'passed' | 'failed' | 'skipped' | 'todo'} Status
 * @typedef {{
 *   test: TestCase, status: Status, durationMs: number, costUsd: number, attempts: number,
 *   verdict?: import('./claude.js').Verdict, error?: string,
 *   source?: 'claude' | 'compiled' | 'replay', script?: string, cacheNote?: string, warning?: string,
 *   uncountedAttempts?: number, budgetStopped?: boolean,
 * }} TestResult
 * @typedef {{
 *   files: { file: string, results: TestResult[] }[], results: TestResult[],
 *   durationMs: number, costUsd: number, success: boolean, bailed: boolean, pruned: string[],
 *   coverage?: import('./coverage.js').CoverageReport,
 *   uncountedChecks: number, budgetStopped: boolean, maxRunBudgetUsd?: number,
 * }} RunSummary
 * uncountedChecks counts Claude sessions that ended without reporting their
 * cost, so costUsd is a lower bound when it is above 0.
 * @typedef {{
 *   onStart?: (info: { files: TestFile[], fix: boolean, claudeTests: number, maxRunBudgetUsd?: number }) => void,
 *   onTestStart?: (test: TestCase) => void,
 *   onTestEvent?: (test: TestCase, event: { kind: string, text: string }) => void,
 *   onTestDone?: (result: TestResult) => void,
 *   onFileDone?: (file: string, results: TestResult[]) => void,
 *   onDone?: (summary: RunSummary) => void,
 * }} Reporter
 * @typedef {{
 *   rootDir?: string, configPath?: string, patterns?: string[], testNamePattern?: string, fix?: boolean, bail?: boolean,
 *   skipUncompiled?: boolean, verbose?: boolean, verify?: import('./claude.js').Verifier, reporter?: Reporter,
 *   compile?: import('./claude.js').Verifier, recompile?: boolean, replay?: boolean,
 *   config?: Partial<import('./discover.js').Config>,
 * }} RunOptions
 *
 * compile is the verifier that also returns a replay script. It defaults to
 * compileWithClaude, unless a custom verify is given without one: then tests
 * are never compiled. replay runs only compiled scripts and never calls
 * Claude; a test with no script for its current text fails. recompile
 * ignores the scripts there are and compiles every test again.
 *
 * @typedef {{
 *   on: boolean, skipMissing?: boolean, compile?: import('./claude.js').Verifier, recompile: boolean, replayOnly: boolean, env?: Record<string, string>,
 * }} CacheMode
 *
 * The run's spending, shared by every Claude check. Once spent reaches cap,
 * no new check starts: the tests left are skipped (replays still run).
 * @typedef {{ cap?: number, spent: number, stopped: boolean }} Budget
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
  if (shared.length) {
    for (const f of files) {
      for (const t of f.tests) {
        t.context = [...shared, ...t.context];
        t.setupCount = shared.length;
      }
    }
  }
  // A bad replayRunner fails here, before any test runs (and in --list).
  resolveRunner(config.replayRunner);
  for (const f of files) {
    if (f.options.replayRunner === undefined) continue;
    try {
      resolveRunner(f.options.replayRunner);
    } catch (err) {
      throw new Error(`${f.file}: ${err instanceof Error ? err.message : err}`);
    }
  }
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
  // Every verdict, votes included, shares one pool of `concurrency` slots.
  const slots = pool(concurrency);
  const compile = options.compile ?? (options.verify ? undefined : compileWithClaude);
  /** @type {CacheMode} */
  const cache = {
    on: config.compile !== false && !fix && Boolean(compile || options.replay),
    compile: options.replay ? undefined : compile,
    recompile: Boolean(options.recompile) && !options.replay,
    replayOnly: Boolean(options.replay),
    skipMissing: Boolean(options.replay && options.skipUncompiled),
  };

  const cap = Number(config.maxRunBudgetUsd);
  /** @type {Budget} */
  const budget = { cap: cap > 0 ? cap : undefined, spent: 0, stopped: false };

  // Replays run with V8 coverage on when asked; the files land in rawCoverage.
  const rawCoverage = config.coverage && cache.on ? await makeRawDir() : undefined;
  if (rawCoverage) cache.env = { NODE_V8_COVERAGE: rawCoverage };

  const claudeTests = await countClaudeTests(files, config, cache, fix);
  reporter.onStart?.({ files, fix, claudeTests, maxRunBudgetUsd: budget.cap });

  /** @type {Map<string, TestResult[]>} */
  const byFile = new Map(files.map((f) => [f.file, []]));
  /** @type {Map<string, number>} */
  const remaining = new Map(files.map((f) => [f.file, f.tests.length]));
  const order = new Map(files.flatMap((f) => f.tests.map((t, i) => [t.id, i])));
  const runners = new Map(files.map((f) => [f.file, resolveRunner(f.options.replayRunner ?? config.replayRunner)]));
  /** @param {string} file */
  const runnerOf = (file) => /** @type {import('./cache.js').Runner} */ (runners.get(file));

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
      const result = await runOne(test, { ...config, ...pick(opts) }, verify, fix, bail.signal, reporter, cache, slots, budget);
      finish(result);
      if (options.bail && result.status === 'failed') bail.abort();
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, queue.length) }, worker));

  const all = files.flatMap((f) => /** @type {TestResult[]} */ (byFile.get(f.file)));
  // Scripts of deleted or renamed tests go, but only when every test was in
  // this run: a filtered run would delete the scripts it left out.
  const whole = !options.patterns?.length && !options.testNamePattern && !bail.signal.aborted &&
    !files.some((f) => f.tests.some((t) => t.mode === 'only'));
  const pruned = cache.on && whole
    ? await prune(config.rootDir, String(config.cacheDir), files.flatMap((f) => f.tests), (t) => runnerOf(t.file))
    : [];
  /** @type {import('./coverage.js').CoverageReport | undefined} */
  let coverage;
  if (rawCoverage) {
    const files = await collectCoverage(rawCoverage, {
      rootDir: config.rootDir,
      cacheDir: String(config.cacheDir),
      coverageDirectory: String(config.coverageDirectory),
    });
    await removeRawDir(rawCoverage);
    coverage = { files, directory: String(config.coverageDirectory), reporters: [...config.coverageReporters] };
  }
  /** @type {RunSummary} */
  const summary = {
    coverage,
    files: files.map((f) => ({ file: f.file, results: /** @type {TestResult[]} */ (byFile.get(f.file)) })),
    results: all,
    durationMs: Date.now() - started,
    costUsd: all.reduce((s, r) => s + r.costUsd, 0),
    // A run that stopped at its budget left tests unchecked, so it doesn't pass.
    success: all.every((r) => r.status !== 'failed') && !budget.stopped,
    bailed: bail.signal.aborted,
    pruned,
    uncountedChecks: all.reduce((s, r) => s + (r.uncountedAttempts ?? 0), 0),
    budgetStopped: budget.stopped,
    ...(budget.cap !== undefined ? { maxRunBudgetUsd: budget.cap } : {}),
  };
  reporter.onDone?.(summary);
  return summary;
}

/**
 * How many tests this run will hand to Claude (the rest replay, skip or fail
 * for want of a script), so the reporter can say so before spending.
 * @param {TestFile[]} files
 * @param {import('./discover.js').Config} config
 * @param {CacheMode} cache
 * @param {boolean} fix
 */
async function countClaudeTests(files, config, cache, fix) {
  let n = 0;
  for (const f of files) {
    const conf = { ...config, ...pick(f.options) };
    const runner = resolveRunner(conf.replayRunner);
    for (const t of f.tests) {
      if (t.mode === 'skip' || t.mode === 'todo') continue;
      if (fix || !cache.on || conf.compile === false) {
        if (!(cache.replayOnly && conf.compile === false)) n++;
      } else if (!cache.replayOnly && (cache.recompile || !(await lookup(config.rootDir, String(config.cacheDir), t, runner)))) n++;
    }
  }
  return n;
}

/**
 * @param {TestCase} test
 * @param {import('./discover.js').Config} config
 * @param {import('./claude.js').Verifier} verify
 * @param {boolean} fix
 * @param {AbortSignal} bailSignal
 * @param {Reporter} reporter
 * @param {CacheMode} cache
 * @param {Pool} slots
 * @param {Budget} budget
 * @returns {Promise<TestResult>}
 */
async function runOne(test, config, verify, fix, bailSignal, reporter, cache, slots, budget) {
  // A test that opts out of compiling needs Claude, which --replay never calls.
  if (cache.replayOnly && config.compile === false) {
    return { test, status: 'skipped', durationMs: 0, costUsd: 0, attempts: 0 };
  }
  if (!cache.on || config.compile === false) {
    const { disagreed: _, ...asked } = await askVotes(test, config, verify, fix, bailSignal, reporter, slots, budget);
    return { ...asked, source: 'claude' };
  }

  const started = Date.now();
  const { rootDir } = config;
  const cacheDir = String(config.cacheDir);
  const timeout = Number(config.timeout);
  const runner = resolveRunner(config.replayRunner);
  const found = cache.recompile ? undefined : await lookup(rootDir, cacheDir, test, runner);
  // A script keyed the pre-0.4 way (setup files in the hash) gets the new key,
  // so a later setup edit doesn't recompile it. --replay never writes.
  if (found && !cache.replayOnly) await upgradeHeader(rootDir, found, test, runner);
  if (found) {
    const r = await replay(rootDir, found, { timeout, signal: bailSignal, env: cache.env, runner });
    return {
      test,
      status: r.pass ? 'passed' : 'failed',
      durationMs: Date.now() - started,
      costUsd: 0,
      attempts: 1,
      source: 'replay',
      script: found,
      verdict: {
        pass: r.pass,
        reason: r.pass ? 'Replay script passed.' : replayReason(r),
        evidence: [`${runner.display} ${found}`],
      },
    };
  }
  if (!cache.compile && cache.skipMissing) {
    return { test, status: 'skipped', durationMs: 0, costUsd: 0, attempts: 0 };
  }
  if (!cache.compile) {
    return {
      test,
      status: 'failed',
      durationMs: 0,
      costUsd: 0,
      attempts: 0,
      error: 'Not compiled: no replay script matches this test\'s text. Run mdtest without --replay to compile it.',
    };
  }

  const { disagreed, ...result } = await askVotes(test, config, cache.compile, false, bailSignal, reporter, slots, budget, runner);
  const { script, mutation, ...verdict } = result.verdict ?? {};
  if (!result.verdict) return { ...result, source: 'claude' };
  if (disagreed) return { ...result, verdict: /** @type {import('./claude.js').Verdict} */ (verdict), source: 'claude', cacheNote: 'Not compiled: the votes disagree.' };
  const out = { ...result, verdict: /** @type {import('./claude.js').Verdict} */ (verdict), source: /** @type {const} */ ('claude') };
  if (!script) return { ...out, cacheNote: 'Not compiled: Claude returned no replay script.' };

  // Keep the script only if it agrees with Claude when mdtest runs it itself.
  const trial = await stage(rootDir, cacheDir, test, script, runner);
  const r = await replay(rootDir, trial, { timeout, signal: bailSignal, env: cache.env, runner });
  await rm(join(rootDir, trial), { force: true });
  if (bailSignal.aborted) return out;
  if (r.pass !== verdict.pass) {
    const said = r.pass ? 'passed' : r.output && !r.timedOut ? `failed: ${replayReason(r).split('\n')[0]}` : exitText(r);
    return { ...out, cacheNote: `Not compiled: Claude's verdict is ${verdict.pass ? 'pass' : 'fail'}, but its replay script ${said}` };
  }
  // A passing script must also be able to fail: run it against broken code.
  // With mutationCheck "warn" a script the check can't vouch for is still
  // saved, with a warning: the check edits a copy of the project, so it can't
  // break a server, database or service the test reaches outside that copy.
  let warning;
  if (verdict.pass && config.mutationCheck !== false) {
    const note = await mutationNote(rootDir, cacheDir, test, script, mutation, { timeout, signal: bailSignal, runner });
    if (bailSignal.aborted) return out;
    if (note && config.mutationCheck !== 'warn') return { ...out, cacheNote: `Not compiled: ${note}` };
    if (note) warning = `Saved without a mutation check: ${note}`;
  }
  const saved = await store(rootDir, cacheDir, test, script, runner);
  return { ...out, durationMs: Date.now() - started, source: 'compiled', script: saved, ...(warning ? { warning } : {}) };
}

/**
 * Runs a script in a temp copy of the project with the mutation applied.
 * @returns {Promise<string | undefined>} why the check failed, or undefined if the script failed as it should
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {TestCase} test
 * @param {string} script
 * @param {import('./claude.js').Mutation | undefined} mutation
 * @param {{ timeout: number, signal: AbortSignal, runner: import('./cache.js').Runner }} options
 */
async function mutationNote(rootDir, cacheDir, test, script, mutation, options) {
  if (!mutation) return 'Claude returned no mutation, so there is no check that its replay script can fail.';
  let dir;
  try {
    dir = await mutantCopy(rootDir, cacheDir, mutation);
  } catch (err) {
    return `Claude's mutation does not apply: ${err instanceof Error ? err.message : String(err)}`;
  }
  try {
    const trial = await stage(dir, cacheDir, test, script, options.runner);
    const r = await replay(dir, trial, options);
    if (r.pass) {
      return `its replay script still passed with Claude's mutation of ${mutation.file} applied, so it can't fail. ` +
        'If the test checks a server, database or anything else outside the project folder, the mutated copy never reaches it: ' +
        'set mutationCheck: "warn" (config or frontmatter) to save such scripts anyway.';
    }
    return undefined;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * @typedef {<T>(fn: () => Promise<T>) => Promise<T>} Pool
 * @param {number} size
 * @returns {Pool}
 */
function pool(size) {
  let active = 0;
  /** @type {(() => void)[]} */
  const waiting = [];
  return async (fn) => {
    if (active >= size) await new Promise((r) => waiting.push(() => r(undefined)));
    else active++;
    try {
      return await fn();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else active--;
    }
  };
}

/**
 * Asks for `votes` verdicts at once and
 * passes only when they all agree. Every vote takes a slot from the run's
 * pool, so at most `concurrency` verdicts are in flight in all. Fix mode always takes one vote, since
 * fixes edit the project. The verdict, script included, is the first vote's;
 * on disagreement it is a failure that lists every vote, with no script.
 * @param {TestCase} test
 * @param {import('./discover.js').Config} config
 * @param {import('./claude.js').Verifier} verify
 * @param {boolean} fix
 * @param {AbortSignal} bailSignal
 * @param {Reporter} reporter
 * @param {Pool} slots
 * @param {Budget} budget
 * @param {import('./cache.js').Runner} [runner] the replay runner, when compiling
 * @returns {Promise<TestResult & { disagreed?: boolean }>}
 */
async function askVotes(test, config, verify, fix, bailSignal, reporter, slots, budget, runner) {
  const votes = fix ? 1 : Math.max(1, Math.floor(Number(config.votes) || 1));
  const ask = () => slots(() => askClaude(test, config, verify, fix, bailSignal, reporter, budget, runner));
  if (votes === 1) return ask();
  const started = Date.now();
  /** @type {TestResult[]} */
  const results = await Promise.all(Array.from({ length: votes }, ask));
  const costUsd = results.reduce((s, r) => s + r.costUsd, 0);
  const attempts = results.reduce((s, r) => s + r.attempts, 0);
  const uncountedAttempts = results.reduce((s, r) => s + (r.uncountedAttempts ?? 0), 0);
  const base = { test, durationMs: Date.now() - started, costUsd, attempts, ...(uncountedAttempts ? { uncountedAttempts } : {}) };
  const stopped = results.find((r) => r.budgetStopped);
  if (stopped) return { ...base, status: 'skipped', budgetStopped: true, error: stopped.error };
  const said = (r) => (r.verdict ? (r.verdict.pass ? 'pass' : 'fail') : 'no verdict');
  const kinds = new Set(results.map(said));
  if (kinds.size === 1) {
    const first = results[0];
    if (!first.verdict) return { ...first, ...base };
    // All agree: keep the first vote that came with a replay script.
    const withScript = results.find((r) => r.verdict?.script) ?? first;
    return { ...withScript, ...base };
  }
  const counts = ['pass', 'fail', 'no verdict']
    .map((k) => [k, results.filter((r) => said(r) === k).length])
    .filter(([, n]) => n)
    .map(([k, n]) => `${n} ${k}`)
    .join(', ');
  const lines = results.map((r, i) => {
    const why = (r.verdict?.reason || r.error || '').split('\n')[0];
    return `  ${i + 1}. ${said(r)}${why ? ` — ${why}` : ''}`;
  });
  return {
    ...base,
    status: 'failed',
    disagreed: true,
    verdict: {
      pass: false,
      reason: `The ${votes} votes disagree (${counts}):\n${lines.join('\n')}`,
      evidence: results.flatMap((r) => r.verdict?.evidence ?? []),
    },
  };
}

/**
 * Asks Claude (or the given verifier) for a verdict, retrying only when none came.
 * @param {TestCase} test
 * @param {import('./discover.js').Config} config
 * @param {import('./claude.js').Verifier} verify
 * @param {boolean} fix
 * @param {AbortSignal} bailSignal
 * @param {Reporter} reporter
 * @param {Budget} budget
 * @param {import('./cache.js').Runner} [runner] the replay runner, when compiling
 * @returns {Promise<TestResult>}
 */
async function askClaude(test, config, verify, fix, bailSignal, reporter, budget, runner) {
  const started = Date.now();
  let costUsd = 0;
  let attempts = 0;
  let uncountedAttempts = 0;
  let last;
  const tries = 1 + Math.max(0, Number(config.retries) || 0);
  const counted = () => (uncountedAttempts ? { uncountedAttempts } : {});
  while (attempts < tries) {
    if (budget.cap !== undefined && budget.spent >= budget.cap) {
      budget.stopped = true;
      return {
        test, status: 'skipped', durationMs: Date.now() - started, costUsd, attempts, ...counted(), budgetStopped: true,
        error: `Not checked: the run reached its budget (maxRunBudgetUsd $${budget.cap}).`,
      };
    }
    // A check may spend no more than what is left of the run's budget.
    const left = budget.cap === undefined ? undefined : budget.cap - budget.spent;
    const perTest = config.maxBudgetUsd === undefined ? undefined : Number(config.maxBudgetUsd);
    const maxBudgetUsd = left === undefined ? perTest : Math.min(perTest ?? Infinity, left);
    attempts++;
    const timeout = AbortSignal.timeout(Number(config.timeout));
    const signal = AbortSignal.any([timeout, bailSignal]);
    last = await verify(test, {
      cwd: config.rootDir,
      model: config.model,
      effort: config.effort,
      tools: config.tools,
      maxTurns: config.maxTurns,
      maxBudgetUsd,
      sandbox: config.sandbox,
      fix,
      signal,
      ...(runner ? { runner } : {}),
      onEvent: reporter.onTestEvent ? (e) => reporter.onTestEvent?.(test, e) : undefined,
    }).catch((err) => ({ error: String(err?.message ?? err), costUsd: 0, turns: 0, durationMs: 0 }));
    if (timeout.aborted) last = { ...last, verdict: undefined, error: `Timed out after ${config.timeout} ms` };
    costUsd += last.costUsd ?? 0;
    budget.spent += last.costUsd ?? 0;
    if (last.costKnown === false) uncountedAttempts++;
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
    ...counted(),
    ...(verdict ? { verdict } : {}),
    ...(!verdict && last?.error ? { error: last.error } : {}),
  };
}

/** Per-file frontmatter keys that may override the config. */
function pick(opts) {
  const keys = ['model', 'effort', 'timeout', 'maxTurns', 'maxBudgetUsd', 'tools', 'retries', 'compile', 'votes', 'replayRunner', 'mutationCheck'];
  return Object.fromEntries(keys.filter((k) => opts[k] !== undefined).map((k) => [k, opts[k]]));
}
