// Code coverage for replay scripts, from V8's built-in coverage: the replay
// subprocesses (and anything they spawn) run with NODE_V8_COVERAGE set, and
// the JSON files V8 writes when each process exits are merged here.
//
// V8 reports byte ranges with execution counts. Lines are approximated from
// them using the source text on disk: a line is a code line when it has
// something other than whitespace or a comment, and it is covered when some
// replay ran any of its code. There is no branch or statement data.

import { mkdtemp, readFile, readdir, realpath, rm, mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, relative, sep, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';

const SOURCE = /\.(?:[cm]?[jt]sx?)$/;
const TEST_FILE = /\.(?:test|spec)\.[cm]?[jt]sx?$|(?:^|\/)__tests__\//;

/** @returns {Promise<string>} a fresh temp folder for V8 to write into */
export const makeRawDir = () => mkdtemp(join(tmpdir(), 'mdtest-cov-'));

/** @param {string} dir */
export const removeRawDir = (dir) => rm(dir, { recursive: true, force: true });

/**
 * @typedef {{ name: string, line: number, count: number }} FnCov
 * @typedef {{ path: string, lines: Map<number, number>, functions: FnCov[] }} FileCov
 * @typedef {{ files: FileCov[], directory: string, reporters: string[] }} CoverageReport
 */

/**
 * Merges every V8 coverage file in rawDir into per-file data for the project's
 * own source files: under rootDir, not in node_modules, cacheDir, the
 * coverage folder, or a test file.
 * @param {string} rawDir
 * @param {{ rootDir: string, cacheDir: string, coverageDirectory: string }} opts
 * @returns {Promise<FileCov[]>} sorted by path, paths relative to rootDir with "/"
 */
export async function collectCoverage(rawDir, { rootDir, cacheDir, coverageDirectory }) {
  const root = await realpath(rootDir).catch(() => rootDir);
  const skip = [cacheDir, coverageDirectory].map((d) => normalize(relative(root, isAbsolute(d) ? d : join(root, d))));
  const ignored = (rel) =>
    rel.startsWith('../') || rel === '..' || /(?:^|\/)node_modules\//.test(rel) || TEST_FILE.test(rel) ||
    skip.some((d) => d && (rel === d || rel.startsWith(`${d}/`)));

  /** @type {Map<string, FileCov>} */
  const merged = new Map();
  const names = (await readdir(rawDir).catch(() => [])).filter((n) => n.endsWith('.json'));
  const sources = new Map();
  for (const name of names) {
    let scripts;
    try {
      scripts = JSON.parse(await readFile(join(rawDir, name), 'utf8')).result ?? [];
    } catch {
      continue; // a process killed mid-write
    }
    for (const script of scripts) {
      if (!script.url?.startsWith('file:')) continue;
      let abs;
      try {
        abs = fileURLToPath(script.url);
      } catch {
        continue;
      }
      const rel = normalize(relative(root, abs));
      if (!SOURCE.test(rel) || ignored(rel)) continue;
      if (!sources.has(abs)) sources.set(abs, await readFile(abs, 'utf8').catch(() => undefined));
      const text = sources.get(abs);
      if (text === undefined) continue;
      const one = fileCoverage(text, script.functions ?? []);
      let into = merged.get(rel);
      if (!into) merged.set(rel, (into = { path: rel, lines: new Map(), functions: [] }));
      for (const [line, n] of one.lines) into.lines.set(line, (into.lines.get(line) ?? 0) + n);
      for (const f of one.functions) {
        const same = into.functions.find((g) => g.line === f.line && g.name === f.name);
        if (same) same.count += f.count;
        else into.functions.push({ ...f });
      }
    }
  }
  for (const f of merged.values()) f.functions.sort((a, b) => a.line - b.line);
  return [...merged.values()].sort((a, b) => (a.path < b.path ? -1 : 1));
}

const normalize = (p) => p.split(sep).join('/');

/**
 * One process's coverage of one file.
 * @param {string} text the file's source
 * @param {{ functionName: string, ranges: { startOffset: number, endOffset: number, count: number }[] }[]} functions
 */
export function fileCoverage(text, functions) {
  // Per character, the count of the innermost range around it. Offsets are
  // UTF-16 units, as are JS string indexes.
  const counts = new Int32Array(text.length);
  const ranges = functions.flatMap((f) => f.ranges);
  ranges.sort((a, b) => a.startOffset - b.startOffset || b.endOffset - a.endOffset);
  for (const r of ranges) counts.fill(r.count, Math.min(r.startOffset, text.length), Math.min(r.endOffset, text.length));

  const lineStarts = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStarts.push(i + 1);
  const lineOf = (offset) => {
    let lo = 0;
    let hi = lineStarts.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (lineStarts[mid] <= offset) lo = mid;
      else hi = mid - 1;
    }
    return lo + 1;
  };

  /** @type {Map<number, number>} */
  const lines = new Map();
  let inBlock = false;
  for (let n = 0; n < lineStarts.length; n++) {
    const start = lineStarts[n];
    const end = n + 1 < lineStarts.length ? lineStarts[n + 1] : text.length;
    const raw = text.slice(start, end);
    const trimmed = raw.trim();
    // Comment-only and blank lines are not code. Rough, but no parser needed.
    let comment = false;
    if (inBlock) {
      comment = true;
      if (trimmed.includes('*/')) inBlock = false;
    } else if (trimmed.startsWith('/*')) {
      comment = true;
      if (!trimmed.includes('*/')) inBlock = true;
    } else if (trimmed.startsWith('//') || trimmed.startsWith('#!')) comment = true;
    if (!trimmed || comment) continue;
    let max = 0;
    for (let i = start; i < end; i++) if (counts[i] > max && !/\s/.test(text[i])) max = counts[i];
    lines.set(n + 1, max);
  }

  const fns = [];
  for (const f of functions) {
    const r = f.ranges[0];
    if (!r) continue;
    if (!f.functionName && r.startOffset === 0) continue; // the module itself
    fns.push({ name: f.functionName || '(anonymous)', line: lineOf(r.startOffset), count: r.count });
  }
  return { lines, functions: fns };
}

const pct = (covered, total) => (total === 0 ? 100 : Math.round((covered / total) * 10000) / 100);

/** @param {FileCov} f */
function counts(f) {
  const lineTotal = f.lines.size;
  const lineCovered = [...f.lines.values()].filter((n) => n > 0).length;
  return {
    lines: { total: lineTotal, covered: lineCovered },
    functions: { total: f.functions.length, covered: f.functions.filter((x) => x.count > 0).length },
  };
}

/**
 * Istanbul's coverage-summary.json shape. Statements are the line counts and
 * branches are "Unknown" (V8 block data is not mapped to Istanbul branches).
 * @param {FileCov[]} files
 * @param {string} rootDir
 */
export function toSummary(files, rootDir) {
  const entry = (c) => {
    const part = ({ total, covered }) => ({ total, covered, skipped: 0, pct: pct(covered, total) });
    return {
      lines: part(c.lines),
      statements: part(c.lines),
      functions: part(c.functions),
      branches: { total: 0, covered: 0, skipped: 0, pct: 'Unknown' },
    };
  };
  const sum = { lines: { total: 0, covered: 0 }, functions: { total: 0, covered: 0 } };
  const out = {};
  for (const f of files) {
    const c = counts(f);
    for (const k of ['lines', 'functions']) {
      sum[k].total += c[k].total;
      sum[k].covered += c[k].covered;
    }
    out[join(rootDir, f.path)] = entry(c);
  }
  return { total: entry(sum), ...out };
}

/** @param {FileCov[]} files @param {string} rootDir */
export function toLcov(files, rootDir) {
  const out = [];
  for (const f of files) {
    out.push('TN:', `SF:${join(rootDir, f.path)}`);
    for (const fn of f.functions) out.push(`FN:${fn.line},${fn.name}`);
    for (const fn of f.functions) out.push(`FNDA:${fn.count},${fn.name}`);
    const c = counts(f);
    out.push(`FNF:${c.functions.total}`, `FNH:${c.functions.covered}`);
    for (const [line, n] of f.lines) out.push(`DA:${line},${n}`);
    out.push(`LF:${c.lines.total}`, `LH:${c.lines.covered}`, 'end_of_record');
  }
  return `${out.join('\n')}\n`;
}

/** Collapses [1,2,3,7] into "1-3, 7". */
function spans(nums) {
  const out = [];
  for (let i = 0; i < nums.length; ) {
    let j = i;
    while (nums[j + 1] === nums[j] + 1) j++;
    out.push(j > i ? `${nums[i]}-${nums[j]}` : String(nums[i]));
    i = j + 1;
  }
  return out.join(', ');
}

/**
 * A Jest-like text table.
 * @param {FileCov[]} files
 */
export function formatTable(files) {
  const rows = files.map((f) => {
    const c = counts(f);
    const uncovered = [...f.lines].filter(([, n]) => n === 0).map(([l]) => l);
    return [f.path, pct(c.functions.covered, c.functions.total), pct(c.lines.covered, c.lines.total), spans(uncovered)];
  });
  const all = files.reduce(
    (s, f) => {
      const c = counts(f);
      s.ft += c.functions.total; s.fc += c.functions.covered; s.lt += c.lines.total; s.lc += c.lines.covered;
      return s;
    },
    { ft: 0, fc: 0, lt: 0, lc: 0 },
  );
  rows.unshift(['All files', pct(all.fc, all.ft), pct(all.lc, all.lt), '']);
  const width = Math.max(9, ...rows.map((r) => String(r[0]).length));
  const line = (a, b, c, d) => `${String(a).padEnd(width)} | ${String(b).padStart(7)} | ${String(c).padStart(7)} | ${d}`;
  const rule = `${'-'.repeat(width)}-|---------|---------|-------------------`;
  return [
    'Coverage of replayed scripts (V8, lines approximate)',
    rule,
    line('File', '% Funcs', '% Lines', 'Uncovered Line #s'),
    rule,
    ...rows.map((r, i) => line(r[0], r[1], r[2], r[3]) + (i === 0 ? `\n${rule}` : '')),
    rule,
  ].join('\n');
}

/**
 * Writes the reporters' files into the coverage folder. "text" is printed by
 * the caller, so it writes nothing.
 * @param {CoverageReport} report
 * @param {string} rootDir
 * @returns {Promise<string[]>} the files written, relative to rootDir
 */
export async function writeReports(report, rootDir) {
  const dir = isAbsolute(report.directory) ? report.directory : join(rootDir, report.directory);
  await mkdir(dir, { recursive: true });
  const written = [];
  const put = async (name, text) => {
    await writeFile(join(dir, name), text);
    written.push(normalize(relative(rootDir, join(dir, name))));
  };
  if (report.reporters.includes('json-summary')) {
    await put('coverage-summary.json', `${JSON.stringify(toSummary(report.files, rootDir), null, 2)}\n`);
  }
  if (report.reporters.includes('lcov')) await put('lcov.info', toLcov(report.files, rootDir));
  return written;
}
