// `mdtest lint`: free checks for tests too vague for Claude to judge the
// same way twice. Nothing here calls Claude.

/**
 * @typedef {{ file: string, line: number, name: string, why: string }} LintWarning
 */

/** Phrases that say a test passes without saying what passing looks like. */
const VAGUE = [
  /\bworks?\s+(?:correctly|properly|fine|well|as\s+(?:expected|intended))\b/i,
  /\b(?:behaves|functions|runs)\s+(?:correctly|properly|as\s+expected)\b/i,
  /\bhandles?\s+(?:all\s+)?(?:errors?|edge\s+cases|failures?|exceptions)\b/i,
  /\bas\s+(?:expected|intended)\b/i,
  /\bproperly\b/i,
  /\bgracefully\b/i,
  /\bappropriate(?:ly)?\b/i,
  /\bshould\s+work\b/i,
  /\bno\s+(?:issues|problems)\b/i,
];

/** A code span, fence, quoted text, number, path or file name, or a CLI flag. */
const CONCRETE = [
  /`[^`\n]+`/,
  /^\s{0,3}(?:```|~~~)/m,
  /"[^"\n]+"|“[^”\n]+”|'[^'\n\s][^'\n]*'/,
  /\d/,
  /(?:^|[\s(])(?:\.{0,2}\/)?[\w.-]+\/[\w./-]+/,
  /\b[\w-]+\.[a-z][a-z0-9]{0,4}\b/i,
  /(?:^|\s)--?[a-z][\w-]*/i,
];

/**
 * @param {import('./parse.js').TestFile[]} files
 * @param {(file: string) => string | undefined} [sourceOf] each file's text,
 *   to tell a `todo:` heading from a test left empty by mistake
 * @returns {LintWarning[]}
 */
export function lint(files, sourceOf = () => undefined) {
  /** @type {LintWarning[]} */
  const warnings = [];
  for (const f of files) {
    const lines = sourceOf(f.file)?.replace(/\r\n?/g, '\n').split('\n');
    for (const t of f.tests) {
      const warn = (why) => warnings.push({ file: t.file, line: t.line, name: t.fullName, why });
      if (!t.body) {
        const heading = lines?.[t.line - 1] ?? '';
        if (!/^\s{0,3}#{1,6}\s+todo\s*:/i.test(heading)) warn('empty test; mark it `todo:` if it is unwritten');
        continue;
      }
      if (!CONCRETE.some((re) => re.test(t.body))) {
        warn('no concrete value, code span, command, file path or number to check against');
      }
      const prose = t.body.replace(/^\s{0,3}(```|~~~)[\s\S]*?^\s{0,3}\1[^\n]*$/gm, '').replace(/`[^`\n]*`/g, '');
      const found = [...new Set(VAGUE.map((re) => re.exec(prose)?.[0].toLowerCase()).filter(Boolean))];
      // "works as expected" also matches "as expected": report the longer one.
      for (const p of found) if (!found.some((o) => o !== p && o.includes(p))) warn(`vague phrase "${p}"; say what the result is`);
    }
  }
  return warnings;
}

/** @param {LintWarning[]} warnings */
export function formatLint(warnings) {
  if (!warnings.length) return 'No lint warnings.';
  const loc = warnings.map((w) => `${w.file}:${w.line}`);
  const locW = Math.max(...loc.map((l) => l.length));
  const nameW = Math.max(...warnings.map((w) => w.name.length));
  const rows = warnings.map((w, i) => `${loc[i].padEnd(locW)}  ${w.name.padEnd(nameW)}  — ${w.why}`);
  const tests = new Set(warnings.map((w) => `${w.file}#${w.name}`)).size;
  return `${rows.join('\n')}\n\n${warnings.length} warning${warnings.length === 1 ? '' : 's'} in ${tests} test${tests === 1 ? '' : 's'}`;
}
