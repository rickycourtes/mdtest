// Turns a Markdown test file into a tree of suites and tests.
//
//   Text before the first heading   context for every test in the file
//   A heading with sub-headings     a suite (describe); its text is context
//   A heading with no sub-headings  a test (it); its text is the test
//   "skip:", "only:", "todo:"       heading prefixes, like it.skip / it.only / it.todo
//   A test with no text             todo
//   <!-- comments -->               stripped; never sent to Claude

const MODES = ['skip', 'only', 'todo'];

/**
 * @typedef {'run' | 'skip' | 'only' | 'todo'} Mode
 * @typedef {{
 *   id: string, file: string, line: number, name: string, path: string[],
 *   fullName: string, body: string, context: string[], mode: Mode, setupCount?: number,
 * }} TestCase
 * setupCount: how many leading context entries come from setup files.
 * @typedef {{ file: string, options: Record<string, unknown>, tests: TestCase[] }} TestFile
 */

/**
 * @param {string} source
 * @param {string} [file]
 * @returns {TestFile}
 */
export function parse(source, file = '<inline>') {
  const { options, body, offset } = frontmatter(source.replace(/\r\n?/g, '\n'));
  const lines = stripComments(body).split('\n');

  /** @type {{ level: number, title: string, line: number, text: string[], children: any[] }} */
  const root = { level: 0, title: '', line: 0, text: [], children: [] };
  const stack = [root];
  let fence = null;

  lines.forEach((raw, i) => {
    const fenceMatch = /^\s{0,3}(`{3,}|~{3,})/.exec(raw);
    if (fenceMatch) {
      const marker = fenceMatch[1];
      if (!fence) fence = marker;
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = null;
    }
    const heading = fence || fenceMatch ? null : /^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$/.exec(raw);
    if (!heading) {
      stack[stack.length - 1].text.push(raw);
      return;
    }
    const level = heading[1].length;
    while (stack[stack.length - 1].level >= level) stack.pop();
    const node = { level, title: heading[2], line: i + 1 + offset, text: [], children: [] };
    stack[stack.length - 1].children.push(node);
    stack.push(node);
  });

  /** @type {TestCase[]} */
  const tests = [];
  const walk = (node, path, context, inherited) => {
    const { mode, title } = splitMode(node.title);
    const nodeMode = mode ?? inherited;
    const text = clean(node.text);
    if (node.children.length === 0) {
      // A file with no headings is one test, named after the file.
      if (node === root && !text) return;
      const name = node === root ? fileTitle(file) : title;
      const fullPath = [...path, name];
      tests.push({
        id: `${file}#${fullPath.join(' › ')}`,
        file,
        line: node.line,
        name,
        path,
        fullName: fullPath.join(' › '),
        body: text,
        context,
        mode: text ? nodeMode : nodeMode === 'skip' ? 'skip' : 'todo',
      });
      return;
    }
    const nextPath = node === root ? path : [...path, title];
    const nextContext = text ? [...context, text] : context;
    for (const child of node.children) walk(child, nextPath, nextContext, nodeMode);
  };
  walk(root, [], [], 'run');

  // Like jest: if any test in the file is `only`, the rest are skipped.
  if (tests.some((t) => t.mode === 'only')) {
    for (const t of tests) if (t.mode === 'run') t.mode = 'skip';
  }
  return { file, options, tests };
}

/** @param {string} title */
function splitMode(title) {
  const m = /^(skip|only|todo)\s*:\s*(.*)$/i.exec(title);
  if (!m) return { mode: null, title };
  const mode = /** @type {Mode} */ (m[1].toLowerCase());
  return { mode: MODES.includes(mode) ? mode : null, title: m[2] };
}

/** @param {string} file */
function fileTitle(file) {
  const base = file.split(/[\\/]/).pop() ?? file;
  return base.replace(/\.(test|spec)\.md$|\.md$/i, '');
}

/** @param {string[]} lines */
function clean(lines) {
  return lines.join('\n').replace(/^\s*\n/, '').trimEnd();
}

/** Remove HTML comments, keeping line count so line numbers stay right. */
function stripComments(text) {
  return text.replace(/<!--[\s\S]*?-->/g, (c) => '\n'.repeat(c.split('\n').length - 1));
}

/**
 * A small YAML subset: `key: value`, `key: [a, b]`, numbers and booleans.
 * @param {string} source
 */
function frontmatter(source) {
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(source);
  if (!m) return { options: {}, body: source, offset: 0 };
  /** @type {Record<string, unknown>} */
  const options = {};
  for (const line of m[1].split('\n')) {
    const kv = /^\s*([\w-]+)\s*:\s*(.*?)\s*$/.exec(line);
    if (kv) options[kv[1]] = scalar(kv[2]);
  }
  return { options, body: source.slice(m[0].length), offset: m[0].split('\n').length - 1 };
}

/** @param {string} v @returns {unknown} */
function scalar(v) {
  if (/^\[.*\]$/.test(v)) return v.slice(1, -1).split(',').map((s) => scalar(s.trim())).filter((s) => s !== '');
  if (/^(true|false)$/.test(v)) return v === 'true';
  if (/^-?\d+(\.\d+)?$/.test(v)) return Number(v);
  return v.replace(/^(['"])(.*)\1$/, '$2');
}
