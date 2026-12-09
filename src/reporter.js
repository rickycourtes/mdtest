// Jest-style terminal output.

/** @param {NodeJS.WriteStream | { isTTY?: boolean }} stream */
export function colors(stream = process.stdout) {
  const on = !process.env.NO_COLOR && (Boolean(process.env.FORCE_COLOR) || Boolean(stream.isTTY));
  const wrap = (open, close) => (s) => (on ? `\x1b[${open}m${s}\x1b[${close}m` : String(s));
  return {
    bold: wrap(1, 22), dim: wrap(2, 22), red: wrap(31, 39), green: wrap(32, 39),
    yellow: wrap(33, 39), magenta: wrap(35, 39), cyan: wrap(36, 39),
    passBadge: wrap('1;30;42', '0'), failBadge: wrap('1;37;41', '0'), runBadge: wrap('1;30;43', '0'),
  };
}

const time = (ms) => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${ms} ms`);
const money = (usd) => `$${usd.toFixed(usd < 1 ? 4 : 2)}`;

/**
 * @param {{ write?: (s: string) => void, verbose?: boolean, color?: ReturnType<typeof colors> }} [opts]
 * @returns {import('./run.js').Reporter}
 */
export function defaultReporter(opts = {}) {
  const write = opts.write ?? ((s) => process.stdout.write(s));
  const c = opts.color ?? colors();
  const out = (line = '') => write(`${line}\n`);
  let fixMode = false;

  return {
    onStart({ files, fix, claudeTests, maxRunBudgetUsd }) {
      fixMode = fix;
      const count = files.reduce((n, f) => n + f.tests.length, 0);
      const cap = maxRunBudgetUsd !== undefined ? `, run budget ${money(maxRunBudgetUsd)}` : '';
      if (!files.length) out(c.yellow('No Markdown tests found.'));
      else if (fix) out(c.dim(`Fix mode: Claude will change code to make ${count} test(s) pass${cap}.\n`));
      else if (claudeTests) out(c.yellow(`Claude will check ${claudeTests} of ${count} test(s); the rest replay for free${cap}.\n`));
    },
    onTestStart(test) {
      if (opts.verbose) out(`${c.runBadge(' RUNS ')} ${c.dim(test.file)} ${test.fullName}`);
    },
    onTestEvent(test, e) {
      if (!opts.verbose) return;
      const text = e.kind === 'tool' ? c.cyan(`› ${e.text}`) : c.dim(e.text.split('\n')[0].slice(0, 160));
      out(`  ${c.dim(test.name)} ${text}`);
    },
    onFileDone(file, results) {
      const failed = results.some((r) => r.status === 'failed');
      const ms = results.reduce((s, r) => s + r.durationMs, 0);
      out(`${failed ? c.failBadge(' FAIL ') : c.passBadge(' PASS ')} ${c.dim(dirOf(file))}${c.bold(baseOf(file))} ${c.dim(`(${time(ms)})`)}`);
      let shown = [];
      for (const r of results) {
        const path = r.test.path;
        let i = 0;
        while (i < path.length && shown[i] === path[i]) i++;
        for (; i < path.length; i++) out(`${'  '.repeat(i + 1)}${path[i]}`);
        shown = path;
        const pad = '  '.repeat(path.length + 1);
        const how = r.source === 'replay' || r.source === 'compiled' ? `, ${r.source}` : '';
        const extra = r.durationMs ? c.dim(` (${time(r.durationMs)}${how})`) : '';
        if (r.status === 'passed') out(`${pad}${c.green('✓')} ${c.dim(r.test.name)}${extra}`);
        else if (r.status === 'failed') out(`${pad}${c.red('✕')} ${r.test.name}${extra}`);
        else if (r.status === 'skipped') out(`${pad}${c.yellow('○')} ${c.dim(`skipped ${r.test.name}`)}`);
        else out(`${pad}${c.magenta('✎')} ${c.dim(`todo ${r.test.name}`)}`);
        if (fixMode && r.verdict?.changes?.length) {
          for (const ch of r.verdict.changes) out(`${pad}  ${c.cyan('±')} ${c.dim(ch)}`);
        }
        if (r.cacheNote) out(`${pad}  ${c.yellow('!')} ${c.dim(r.cacheNote)}`);
        if (r.warning) out(`${pad}  ${c.yellow('!')} ${c.dim(r.warning)}`);
        if (r.budgetStopped) out(`${pad}  ${c.yellow('!')} ${c.dim(r.error ?? 'Not checked: the run reached its budget.')}`);
      }
      for (const r of results.filter((x) => x.status === 'failed')) {
        out();
        out(c.red(c.bold(`  ● ${r.test.fullName}`)));
        out();
        out(indent(r.verdict?.reason || r.error || 'Failed', '    '));
        if (r.verdict?.evidence?.length) {
          out();
          for (const e of r.verdict.evidence) out(c.dim(`      ${e}`));
        }
        out();
        out(c.dim(`    at ${r.test.file}:${r.test.line}`));
      }
      out();
    },
    onDone(summary) {
      const files = summary.files.filter((f) => f.results.length);
      const fileFailed = files.filter((f) => f.results.some((r) => r.status === 'failed')).length;
      const fileSkipped = files.filter((f) => f.results.every((r) => r.status === 'skipped' || r.status === 'todo')).length;
      const tally = (s) => summary.results.filter((r) => r.status === s).length;
      const parts = (items, total) =>
        [...items.filter(([n]) => n > 0).map(([n, label, paint]) => paint(`${n} ${label}`)), `${total} total`].join(', ');

      out(`${c.bold('Test Suites:')} ${parts([
        [fileFailed, 'failed', (s) => c.bold(c.red(s))],
        [fileSkipped, 'skipped', (s) => c.bold(c.yellow(s))],
        [files.length - fileFailed - fileSkipped, 'passed', (s) => c.bold(c.green(s))],
      ], files.length)}`);
      out(`${c.bold('Tests:      ')} ${parts([
        [tally('failed'), 'failed', (s) => c.bold(c.red(s))],
        [tally('skipped'), 'skipped', (s) => c.bold(c.yellow(s))],
        [tally('todo'), 'todo', (s) => c.bold(c.magenta(s))],
        [tally('passed'), 'passed', (s) => c.bold(c.green(s))],
      ], summary.results.length)}`);
      out(`${c.bold('Time:       ')} ${time(summary.durationMs)}`);
      const cut = summary.uncountedChecks ?? 0;
      const costNote = cut
        ? c.yellow(` or more: ${cut} Claude check(s) were cut off (timeout or abort) before reporting what they spent`)
        : '';
      out(`${c.bold('Cost:       ')} ${money(summary.costUsd)}${costNote}`);
      const by = (s) => summary.results.filter((r) => r.source === s).length;
      const uncachedResults = summary.results.filter((r) => r.cacheNote);
      const uncached = uncachedResults.length;
      const unchecked = summary.results.filter((r) => r.warning).length;
      const compiledLine = [
        [by('replay'), 'replayed'],
        [by('compiled'), 'compiled'],
        [unchecked, 'saved without a mutation check'],
        [uncached, 'not compiled'],
        [summary.pruned?.length ?? 0, 'pruned'],
      ].filter(([n]) => n > 0).map(([n, label]) => `${n} ${label}`).join(', ');
      if (compiledLine) out(`${c.bold('Scripts:    ')} ${compiledLine}`);
      if (uncached) {
        const spent = uncachedResults.reduce((s, r) => s + r.costUsd, 0);
        out(c.yellow(c.bold(
          `\n! ${uncached} test(s) could not be compiled, so Claude checks them again on every run ` +
            `(${money(spent)} this run). The ! lines above say why.`,
        )));
      }
      if (summary.budgetStopped) {
        const left = summary.results.filter((r) => r.budgetStopped).length;
        out(c.yellow(c.bold(
          `! The run reached its budget (maxRunBudgetUsd ${money(summary.maxRunBudgetUsd ?? 0)}): ` +
            `${left} test(s) were not checked, so the run fails.`,
        )));
      }
      if (summary.bailed) out(c.dim('Bailed after the first failure.'));
      out(c.dim('Ran all Markdown test suites.'));
    },
  };
}

/** @param {import('./parse.js').TestFile[]} files @param {ReturnType<typeof colors>} [c] */
export function formatList(files, c = colors()) {
  const lines = [];
  for (const f of files) {
    lines.push(c.bold(f.file));
    let shown = [];
    for (const t of f.tests) {
      let i = 0;
      while (i < t.path.length && shown[i] === t.path[i]) i++;
      for (; i < t.path.length; i++) lines.push(`${'  '.repeat(i + 1)}${t.path[i]}`);
      shown = t.path;
      const tag = t.mode === 'run' ? '' : c.yellow(` [${t.mode}]`);
      lines.push(`${'  '.repeat(t.path.length + 1)}${c.dim('•')} ${t.name}${tag} ${c.dim(`:${t.line}`)}`);
    }
  }
  const count = files.reduce((n, f) => n + f.tests.length, 0);
  lines.push('', c.dim(`${count} test(s) in ${files.length} file(s)`));
  return lines.join('\n');
}

/** @param {import('./run.js').RunSummary} summary */
export function toJSON(summary) {
  const count = (s) => summary.results.filter((r) => r.status === s).length;
  return {
    success: summary.success,
    numTotalTests: summary.results.length,
    numPassedTests: count('passed'),
    numFailedTests: count('failed'),
    numPendingTests: count('skipped'),
    numTodoTests: count('todo'),
    durationMs: summary.durationMs,
    costUsd: summary.costUsd,
    uncountedChecks: summary.uncountedChecks ?? 0,
    budgetStopped: Boolean(summary.budgetStopped),
    testResults: summary.files.map((f) => ({
      name: f.file,
      status: f.results.some((r) => r.status === 'failed') ? 'failed' : 'passed',
      assertionResults: f.results.map((r) => ({
        title: r.test.name,
        ancestorTitles: r.test.path,
        fullName: r.test.fullName,
        line: r.test.line,
        status: r.status === 'skipped' ? 'pending' : r.status,
        durationMs: r.durationMs,
        costUsd: r.costUsd,
        attempts: r.attempts,
        ...(r.source ? { source: r.source } : {}),
        ...(r.script ? { script: r.script } : {}),
        ...(r.cacheNote ? { cacheNote: r.cacheNote } : {}),
        ...(r.warning ? { warning: r.warning } : {}),
        ...(r.uncountedAttempts ? { uncountedAttempts: r.uncountedAttempts } : {}),
        ...(r.budgetStopped ? { budgetStopped: true } : {}),
        reason: r.verdict?.reason ?? r.error,
        evidence: r.verdict?.evidence ?? [],
        ...(r.verdict?.changes ? { changes: r.verdict.changes } : {}),
      })),
    })),
  };
}

const failureText = (r) => {
  const reason = r.verdict?.reason || r.error || 'Failed';
  const evidence = r.verdict?.evidence ?? [];
  return evidence.length ? `${reason}\n\nEvidence:\n${evidence.map((e) => `- ${e}`).join('\n')}` : reason;
};

// Characters XML 1.0 cannot carry are dropped; the rest are escaped.
const xmlText = (s) =>
  String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const xml = (s) => xmlText(s).replace(/"/g, '&quot;').replace(/\r/g, '&#13;').replace(/\n/g, '&#10;');
const secs = (ms) => (ms / 1000).toFixed(3);

/**
 * JUnit XML: a testsuite per test file, a testcase per test. A failure's
 * message is the reason; its body adds the evidence. Skipped and todo tests
 * carry <skipped/>. Times are in seconds.
 * @param {import('./run.js').RunSummary} summary
 */
export function toJUnit(summary) {
  const count = (rs, st) => rs.filter((r) => r.status === st).length;
  const skipped = (rs) => count(rs, 'skipped') + count(rs, 'todo');
  const all = summary.results;
  const out = ['<?xml version="1.0" encoding="UTF-8"?>'];
  out.push(
    `<testsuites name="mdtest" tests="${all.length}" failures="${count(all, 'failed')}" ` +
      `skipped="${skipped(all)}" time="${secs(summary.durationMs)}">`,
  );
  for (const f of summary.files) {
    const rs = f.results;
    out.push(
      `  <testsuite name="${xml(f.file)}" file="${xml(f.file)}" tests="${rs.length}" failures="${count(rs, 'failed')}" ` +
        `skipped="${skipped(rs)}" time="${secs(rs.reduce((s, r) => s + r.durationMs, 0))}">`,
    );
    for (const r of rs) {
      const head = `    <testcase classname="${xml(f.file)}" name="${xml(r.test.fullName)}" file="${xml(f.file)}" line="${r.test.line}" time="${secs(r.durationMs)}"`;
      if (r.status === 'passed') out.push(`${head}/>`);
      else if (r.status === 'failed') {
        const reason = r.verdict?.reason || r.error || 'Failed';
        out.push(`${head}>`, `      <failure message="${xml(reason)}" type="AssertionError">${xmlText(failureText(r))}</failure>`, '    </testcase>');
      } else {
        out.push(`${head}>`, `      <skipped message="${r.status}"/>`, '    </testcase>');
      }
    }
    out.push('  </testsuite>');
  }
  out.push('</testsuites>', '');
  return out.join('\n');
}

// GitHub workflow commands: data escapes % \r \n; properties also : and ,.
const ghData = (s) => String(s).replace(/%/g, '%25').replace(/\r/g, '%0D').replace(/\n/g, '%0A');
const ghProp = (s) => ghData(s).replace(/:/g, '%3A').replace(/,/g, '%2C');

/**
 * `::error file=…,line=…,title=…::reason` for each failed test.
 * @param {import('./run.js').RunSummary} summary
 * @param {{ file?: (path: string) => string }} [opts] maps a test file (relative to rootDir) to a repo path
 * @returns {string[]}
 */
export function githubAnnotations(summary, opts = {}) {
  const lines = [];
  for (const f of summary.files) {
    for (const r of f.results) {
      if (r.status !== 'failed') continue;
      const file = opts.file ? opts.file(f.file) : f.file;
      lines.push(`::error file=${ghProp(file)},line=${r.test.line},title=${ghProp(r.test.fullName)}::${ghData(failureText(r))}`);
    }
  }
  return lines;
}

const dirOf = (f) => (f.includes('/') ? f.slice(0, f.lastIndexOf('/') + 1) : '');
const baseOf = (f) => f.slice(f.lastIndexOf('/') + 1);
const indent = (s, pad) => s.split('\n').map((l) => pad + l).join('\n');
