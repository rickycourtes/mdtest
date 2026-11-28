// `mdtest eject`: turns compiled tests into plain test files for node:test,
// Jest or Vitest, so a team can leave mdtest and keep its tests. Free: it
// never calls Claude.
//
//   <outDir>/<test file>.test.mjs        one file per Markdown file (.js for jest)
//   <outDir>/scripts/<test file>/*.mjs   copies of the compiled replay scripts
//
// Each ejected test runs its script with `node` from the project root and
// asserts exit code 0, as `mdtest --replay` does.

import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { collect } from './run.js';
import { lookup, resolveRunner, scriptPath } from './cache.js';

export const TARGETS = ['node', 'jest', 'vitest'];

/**
 * @typedef {{
 *   rootDir?: string, configPath?: string, patterns?: string[], to?: string,
 *   outDir?: string, force?: boolean, log?: (line: string) => void,
 * }} EjectOptions
 * @typedef {{ test: string, file: string }} EjectNote
 * @typedef {{ written: string[], ejected: EjectNote[], stale: EjectNote[], uncompiled: EjectNote[], skipped: EjectNote[] }} EjectResult
 */

/**
 * @param {EjectOptions} [options]
 * @returns {Promise<EjectResult>}
 */
export async function eject(options = {}) {
  const to = options.to ?? 'node';
  if (!TARGETS.includes(to)) throw new Error(`--to must be one of ${TARGETS.join(', ')} (got "${to}").`);
  const log = options.log ?? console.log;
  const { config, files } = await collect({ rootDir: options.rootDir, configPath: options.configPath, patterns: options.patterns });
  const rootDir = config.rootDir;
  const cacheDir = String(config.cacheDir);
  const outDir = resolve(rootDir, options.outDir ?? 'tests-ejected');
  const timeout = Number(config.timeout) || 300_000;

  /** @type {EjectResult} */
  const result = { written: [], ejected: [], stale: [], uncompiled: [], skipped: [] };
  /** @type {{ path: string, content?: string, copyFrom?: string }[]} */
  const outputs = [];

  for (const f of files) {
    const base = f.file.replace(/\.md$/i, '');
    const runner = resolveRunner(f.options?.replayRunner ?? config.replayRunner);
    const entries = [];
    for (const t of f.tests) {
      const note = { test: t.fullName, file: f.file };
      if (t.mode === 'skip' || t.mode === 'todo') {
        result.skipped.push(note);
        continue;
      }
      const rel = await lookup(rootDir, cacheDir, t, runner);
      if (!rel) {
        const onDisk = existsSync(join(rootDir, scriptPath(cacheDir, t, runner)));
        (onDisk ? result.stale : result.uncompiled).push(note);
        continue;
      }
      const copy = join(outDir, 'scripts', base, basename(rel));
      outputs.push({ path: copy, copyFrom: join(rootDir, rel) });
      entries.push({ test: t, script: copy, runner });
      result.ejected.push(note);
    }
    if (!entries.length) continue;
    const ext = to === 'jest' ? '.test.js' : '.test.mjs';
    const testPath = join(outDir, base + ext);
    outputs.push({ path: testPath, content: render({ to, file: f.file, testPath, rootDir, timeout, entries }) });
  }
  if (to === 'jest' && outputs.length) {
    // Jest loads .js as CommonJS; keep that true even in an ESM project.
    outputs.push({ path: join(outDir, 'package.json'), content: '{ "type": "commonjs" }\n' });
  }

  if (!options.force) {
    const clash = outputs.map((o) => o.path).filter((p) => existsSync(p));
    if (clash.length) {
      throw new Error(`Would overwrite:\n${clash.map((p) => `  ${relative(rootDir, p)}`).join('\n')}\nPass --force to replace them.`);
    }
  }
  for (const o of outputs) {
    await mkdir(dirname(o.path), { recursive: true });
    if (o.copyFrom) await copyFile(o.copyFrom, o.path);
    else await writeFile(o.path, /** @type {string} */ (o.content));
    result.written.push(relative(rootDir, o.path));
  }

  log(summary(result, to, relative(rootDir, outDir) || '.'));
  return result;
}

/** @param {EjectResult} r @param {string} to @param {string} outDir */
function summary(r, to, outDir) {
  const lines = [`Ejected ${r.ejected.length} test${r.ejected.length === 1 ? '' : 's'} to ${outDir} (${to}).`];
  const list = (label, items, hint) => {
    if (!items.length) return;
    lines.push('', `${label} (${items.length})${hint ? `: ${hint}` : ''}`);
    for (const n of items) lines.push(`  ${n.file} › ${n.test}`);
  };
  list('Stale', r.stale, 'its text changed since it was compiled; run mdtest, then eject again');
  list('Uncompiled', r.uncompiled, 'no replay script; run mdtest first (compile: false tests never have one)');
  if (r.skipped.length) lines.push('', `Skipped ${r.skipped.length} skip/todo test${r.skipped.length === 1 ? '' : 's'}.`);
  return lines.join('\n');
}

/**
 * @param {{ to: string, file: string, testPath: string, rootDir: string, timeout: number,
 *   entries: { test: import('./parse.js').TestCase, script: string, runner: import('./cache.js').Runner }[] }} a
 */
function render({ to, file, testPath, rootDir, timeout, entries }) {
  const here = dirname(testPath);
  const rootRel = relative(here, rootDir).split('\\').join('/') || '.';
  const q = JSON.stringify;

  // describe tree by heading path, in file order
  const root = { kids: new Map(), tests: [] };
  for (const e of entries) {
    let node = root;
    for (const h of e.test.path) {
      if (!node.kids.has(h)) node.kids.set(h, { kids: new Map(), tests: [] });
      node = node.kids.get(h);
    }
    node.tests.push(e);
  }
  const emitIt = (e, pad) => {
    const comment = e.test.body.split('\n').map((l) => `${pad}// ${l}`.trimEnd()).join('\n');
    const scriptRel = relative(here, e.script).split('\\').join('/');
    // node runs with whatever node runs the test file; other runners keep their command.
    const cmd = e.runner.name === 'node' ? '[process.execPath]' : q(e.runner.command);
    const call = `replay(${cmd}, ${q(scriptRel)})`;
    const head = to === 'jest'
      ? `${pad}it(${q(e.test.name)}, () => {\n${pad}  ${call};\n${pad}}, ${timeout});`
      : `${pad}it(${q(e.test.name)}, { timeout: ${timeout} }, () => {\n${pad}  ${call};\n${pad}});`;
    return `${pad}// ${q(e.test.name)} (${file}:${e.test.line})\n${comment ? comment + '\n' : ''}${head}`;
  };
  const emit = (node, pad) => {
    const out = node.tests.map((e) => emitIt(e, pad));
    for (const [name, kid] of node.kids) out.push(`${pad}describe(${q(name)}, () => {\n${emit(kid, pad + '  ')}\n${pad}});`);
    return out.join('\n\n');
  };

  const imports = {
    node: `import { describe, it } from 'node:test';\nimport assert from 'node:assert/strict';\nimport { spawnSync } from 'node:child_process';\nimport { dirname, resolve } from 'node:path';\nimport { fileURLToPath } from 'node:url';\n\nconst here = dirname(fileURLToPath(import.meta.url));`,
    vitest: `import { describe, it } from 'vitest';\nimport assert from 'node:assert/strict';\nimport { spawnSync } from 'node:child_process';\nimport { dirname, resolve } from 'node:path';\nimport { fileURLToPath } from 'node:url';\n\nconst here = dirname(fileURLToPath(import.meta.url));`,
    jest: `const assert = require('node:assert/strict');\nconst { spawnSync } = require('node:child_process');\nconst { resolve } = require('node:path');\n\nconst here = __dirname;`,
  }[to];

  return `// Ejected from ${file} by mdtest. Each test runs its compiled replay script
// from the project root and expects exit code 0. The scripts are
// copied under ./scripts next to this file; they don't need .mdtest/.
${imports}

const ROOT = resolve(here, ${q(rootRel)});

function replay([cmd, ...args], script) {
  const r = spawnSync(cmd, [...args, resolve(here, script)], {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, MDTEST_REPLAY: '1' },
    timeout: ${timeout},
  });
  const how = r.error ? r.error.message : r.status === null ? \`killed (\${r.signal})\` : \`exited \${r.status}\`;
  assert.equal(
    r.status,
    0,
    \`\${script} \${how}\\n--- stdout ---\\n\${r.stdout ?? ''}\\n--- stderr ---\\n\${r.stderr ?? ''}\`,
  );
}

${emit(root, '')}
`;
}
