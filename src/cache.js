// Compiled tests. The first run of a test has Claude check it and write a
// replay script; later runs execute that script (with Node by default, or the
// replayRunner's interpreter) until the test's text (its name, body or
// context) changes.
//
//   <cacheDir>/<test file>/<test name>.mjs   one script per test (.py, .sh, …)
//
// Each script starts with a header comment naming its test and the hash of the
// text it was compiled from. Commit the folder: a fresh clone or CI then replays every
// test with no Claude credential.

import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { mkdir, readFile, readdir, rename, rm, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';

/** Bump when the replay contract changes, so every script recompiles. */
export const COMPILE_VERSION = 1;

const HEADER = /^(\S+) mdtest-test: (.*)\n\1 mdtest-hash: ([0-9a-f]{64})\n/;
const OUTPUT_LIMIT = 16_000;

/**
 * How replay scripts are written and run: the language Claude writes them in,
 * their file extension, the line-comment marker for the header, and the
 * command that runs them (the script path is appended).
 * @typedef {{ name: string, ext: string, comment: string, command: string[], display: string }} Runner
 */

/** @type {Record<string, Runner>} */
export const RUNNERS = {
  node: { name: 'node', ext: '.mjs', comment: '//', command: [process.execPath], display: 'node' },
  python: { name: 'python', ext: '.py', comment: '#', command: ['python3'], display: 'python3' },
  shell: { name: 'shell', ext: '.sh', comment: '#', command: ['sh', '-eu'], display: 'sh -eu' },
};

/**
 * Turns a replayRunner value ("node", "python", "shell", or
 * `{ ext, command, comment? }`) into a Runner. Throws on a bad value.
 * @param {unknown} value
 * @returns {Runner}
 */
export function resolveRunner(value) {
  if (value === undefined || value === null) return RUNNERS.node;
  if (typeof value === 'string') {
    const r = RUNNERS[value];
    if (!r) throw new Error(`Unknown replayRunner "${value}". Use "node", "python", "shell" or { "ext": ".rb", "command": ["ruby"] }.`);
    return r;
  }
  const o = /** @type {any} */ (value);
  if (typeof o !== 'object' || Array.isArray(o)) throw new Error('replayRunner must be "node", "python", "shell" or an object.');
  const extra = Object.keys(o).filter((k) => !['ext', 'command', 'comment'].includes(k));
  if (extra.length) throw new Error(`Unknown replayRunner key${extra.length > 1 ? 's' : ''}: ${extra.join(', ')}`);
  if (typeof o.ext !== 'string' || !/^\.[\w-]+$/.test(o.ext)) throw new Error('replayRunner.ext must be a file extension such as ".rb".');
  if (!Array.isArray(o.command) || !o.command.length || !o.command.every((c) => typeof c === 'string' && c)) {
    throw new Error('replayRunner.command must be a non-empty array of strings, such as ["ruby"].');
  }
  const comment = o.comment ?? '#';
  if (typeof comment !== 'string' || !/^\S+$/.test(comment)) throw new Error('replayRunner.comment must be a line-comment marker such as "#" or "//".');
  return { name: 'custom', ext: o.ext, comment, command: [...o.command], display: o.command.join(' ') };
}

/**
 * The hash a compiled script is keyed by. Node scripts keep the hash they had
 * before runners existed; any other runner is part of the hash, so switching
 * runners recompiles.
 * @param {import('./parse.js').TestCase} test
 * @param {Runner} [runner]
 */
export function specHash(test, runner = RUNNERS.node) {
  const spec = { v: COMPILE_VERSION, name: test.fullName, context: test.context, body: test.body };
  if (runner.name !== 'node') Object.assign(spec, { runner: { ext: runner.ext, comment: runner.comment, command: runner.command } });
  return createHash('sha256').update(JSON.stringify(spec)).digest('hex');
}

/**
 * Where a test's script lives, relative to rootDir.
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase} test
 * @param {Runner} [runner]
 */
export function scriptPath(cacheDir, test, runner = RUNNERS.node) {
  const slug = test.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'test';
  const tag = createHash('sha256').update(test.id).digest('hex').slice(0, 6);
  return join(cacheDir, test.file.replace(/\.md$/i, ''), `${slug}-${tag}${runner.ext}`);
}

/**
 * The script compiled from this exact test text, or undefined.
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase} test
 * @param {Runner} [runner]
 * @returns {Promise<string | undefined>} its path relative to rootDir
 */
export async function lookup(rootDir, cacheDir, test, runner = RUNNERS.node) {
  const rel = scriptPath(cacheDir, test, runner);
  const source = await readFile(join(rootDir, rel), 'utf8').catch(() => '');
  const m = HEADER.exec(source);
  return m && m[1] === runner.comment && m[3] === specHash(test, runner) ? rel : undefined;
}

/**
 * Writes a test's script (atomically, so a parallel run never reads half).
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase} test
 * @param {string} script
 * @param {Runner} [runner]
 * @returns {Promise<string>} its path relative to rootDir
 */
export async function store(rootDir, cacheDir, test, script, runner = RUNNERS.node) {
  const rel = scriptPath(cacheDir, test, runner);
  const abs = join(rootDir, rel);
  await mkdir(dirname(abs), { recursive: true });
  const name = test.id.replace(/\n/g, ' ');
  const c = runner.comment;
  const body = `${c} mdtest-test: ${name}\n${c} mdtest-hash: ${specHash(test, runner)}\n${c} Compiled by mdtest from ${test.file}:${test.line}. Edit the test, not this file.\n\n${script.trimEnd()}\n`;
  const tmp = `${abs}.${process.pid}.tmp`;
  await writeFile(tmp, body);
  await rename(tmp, abs);
  return rel;
}

/**
 * Writes a script to a scratch path next to its final one, for a trial run.
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase} test
 * @param {string} script
 * @param {Runner} [runner]
 */
export async function stage(rootDir, cacheDir, test, script, runner = RUNNERS.node) {
  const rel = `${scriptPath(cacheDir, test, runner)}.${process.pid}.trial${runner.ext}`;
  await mkdir(dirname(join(rootDir, rel)), { recursive: true });
  await writeFile(join(rootDir, rel), script);
  return rel;
}

/**
 * Deletes scripts whose test no longer exists. Only call after collecting
 * every test file, or it deletes the scripts of the files left out.
 * Scripts of any built-in runner's extension, or of a runner the tests use,
 * count, so switching a test's runner deletes its old script.
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase[]} tests
 * @param {(test: import('./parse.js').TestCase) => Runner} [runnerOf]
 * @returns {Promise<string[]>} the paths removed, relative to rootDir
 */
export async function prune(rootDir, cacheDir, tests, runnerOf = () => RUNNERS.node) {
  const runners = tests.map(runnerOf);
  const keep = new Set(tests.map((t, i) => scriptPath(cacheDir, t, runners[i])));
  const exts = new Set([...Object.values(RUNNERS), ...runners].map((r) => r.ext));
  const entries = await readdir(join(rootDir, cacheDir), { recursive: true, withFileTypes: true }).catch(() => []);
  const removed = [];
  for (const e of entries) {
    if (!e.isFile() || ![...exts].some((x) => e.name.endsWith(x))) continue;
    const rel = relative(rootDir, join(e.parentPath ?? /** @type {any} */ (e).path, e.name));
    if (keep.has(rel)) continue;
    await rm(join(rootDir, rel), { force: true });
    removed.push(rel);
  }
  return removed;
}

/**
 * @typedef {{ pass: boolean, code: number | null, signal: string | null, output: string, durationMs: number, timedOut: boolean }} Replay
 */

/**
 * Runs a script with its runner's command (`node` by default) from rootDir.
 * Its whole process group is killed when it ends, times out or is aborted, so
 * servers it forgot to stop die too.
 * @param {string} rootDir
 * @param {string} rel script path relative to rootDir
 * @param {{ timeout: number, signal?: AbortSignal, runner?: Runner }} options
 * @returns {Promise<Replay>}
 */
export function replay(rootDir, rel, { timeout, signal, runner = RUNNERS.node }) {
  const started = Date.now();
  return new Promise((resolve) => {
    const group = process.platform !== 'win32';
    const [cmd, ...args] = runner.command;
    const child = spawn(cmd, [...args, rel], {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: group,
      env: { ...process.env, MDTEST_REPLAY: '1' },
    });
    let output = '';
    const keep = (chunk) => {
      output += chunk;
      if (output.length > OUTPUT_LIMIT * 2) output = output.slice(-OUTPUT_LIMIT);
    };
    child.stdout.on('data', keep);
    child.stderr.on('data', keep);

    let timedOut = false;
    const kill = (sig) => {
      try {
        if (group && child.pid) process.kill(-child.pid, sig);
        else child.kill(sig);
      } catch {}
    };
    const timer = setTimeout(() => {
      timedOut = true;
      kill('SIGKILL');
    }, timeout);
    const onAbort = () => kill('SIGKILL');
    signal?.addEventListener('abort', onAbort, { once: true });

    child.on('error', (err) => keep(`\n${err.message}`));
    child.on('close', (code, sig) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
      kill('SIGKILL'); // leftovers in the group
      resolve({
        pass: code === 0 && !timedOut,
        code,
        signal: sig,
        output: output.slice(-OUTPUT_LIMIT).trimEnd(),
        durationMs: Date.now() - started,
        timedOut,
      });
    });
  });
}

/**
 * One or two lines that say why a replay failed: the error message a thrown
 * assert prints, else the output's last lines.
 * @param {Replay} r
 */
export function replayReason(r) {
  if (r.timedOut) return 'Replay script timed out.';
  const lines = r.output.split('\n').map((l) => l.trim()).filter(Boolean);
  const thrown = lines.findIndex((l) => /^\w*Error\b/.test(l));
  let pick;
  if (thrown >= 0) {
    // The message and its diff, up to the first stack frame.
    const end = lines.findIndex((l, i) => i > thrown && /^at /.test(l));
    pick = lines.slice(thrown, end < 0 ? thrown + 6 : Math.min(end, thrown + 6));
  } else pick = lines.filter((l) => !/^at /.test(l)).slice(-6);
  return pick.length ? pick.join('\n') : `Replay script ${exitText(r)} with no output.`;
}

/** @param {Replay} r */
export function exitText(r) {
  if (r.timedOut) return 'timed out';
  return r.code === null ? `was killed (${r.signal})` : `exited ${r.code}`;
}
