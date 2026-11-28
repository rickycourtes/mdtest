// Compiled tests. The first run of a test has Claude check it and write a
// replay script; later runs execute that script with plain Node until the
// test's text (its name, body or context) changes.
//
//   <cacheDir>/<test file>/<test name>.mjs   one script per test
//
// Each script starts with a header naming its test and the hash of the text it
// was compiled from. Commit the folder: a fresh clone or CI then replays every
// test with no Claude credential.

import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, readdir, rename, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

/** Bump when the replay contract changes, so every script recompiles. */
export const COMPILE_VERSION = 2;

const HEADER = /^\/\/ mdtest-test: (.*)\n\/\/ mdtest-hash: ([0-9a-f]{64})\n/;
const OUTPUT_LIMIT = 16_000;

/**
 * The hash a compiled script is keyed by.
 * @param {import('./parse.js').TestCase} test
 */
export function specHash(test) {
  const text = JSON.stringify({ v: COMPILE_VERSION, name: test.fullName, context: test.context, body: test.body });
  return createHash('sha256').update(text).digest('hex');
}

/**
 * Where a test's script lives, relative to rootDir.
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase} test
 */
export function scriptPath(cacheDir, test) {
  const slug = test.fullName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 80) || 'test';
  const tag = createHash('sha256').update(test.id).digest('hex').slice(0, 6);
  return join(cacheDir, test.file.replace(/\.md$/i, ''), `${slug}-${tag}.mjs`);
}

/**
 * The script compiled from this exact test text, or undefined.
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase} test
 * @returns {Promise<string | undefined>} its path relative to rootDir
 */
export async function lookup(rootDir, cacheDir, test) {
  const rel = scriptPath(cacheDir, test);
  const source = await readFile(join(rootDir, rel), 'utf8').catch(() => '');
  const m = HEADER.exec(source);
  return m && m[2] === specHash(test) ? rel : undefined;
}

/**
 * Writes a test's script (atomically, so a parallel run never reads half).
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase} test
 * @param {string} script
 * @returns {Promise<string>} its path relative to rootDir
 */
export async function store(rootDir, cacheDir, test, script) {
  const rel = scriptPath(cacheDir, test);
  const abs = join(rootDir, rel);
  await mkdir(dirname(abs), { recursive: true });
  const name = test.id.replace(/\n/g, ' ');
  const body = `// mdtest-test: ${name}\n// mdtest-hash: ${specHash(test)}\n// Compiled by mdtest from ${test.file}:${test.line}. Edit the test, not this file.\n\n${script.trimEnd()}\n`;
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
 */
export async function stage(rootDir, cacheDir, test, script) {
  const rel = `${scriptPath(cacheDir, test)}.${process.pid}.trial.mjs`;
  await mkdir(dirname(join(rootDir, rel)), { recursive: true });
  await writeFile(join(rootDir, rel), script);
  return rel;
}

/**
 * Copies the project to a temp folder and applies a mutation there, so a
 * script can be run against broken code without touching the project. The
 * copy leaves out .git and cacheDir, and links node_modules folders instead
 * of copying them. Throws if the mutation can't be applied. The caller
 * deletes the folder.
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {import('./claude.js').Mutation} mutation
 * @returns {Promise<string>} the temp project's absolute path
 */
export async function mutantCopy(rootDir, cacheDir, mutation) {
  const root = resolve(rootDir);
  const cacheAbs = resolve(root, cacheDir);
  const rel = relative(root, resolve(root, mutation.file));
  const parts = rel.split(sep);
  if (!rel || rel.startsWith('..') || isAbsolute(rel)) throw new Error(`${mutation.file} is outside the project`);
  if (parts.includes('node_modules') || parts.includes('.git') || resolve(root, rel).startsWith(cacheAbs + sep)) {
    throw new Error(`${mutation.file} is not project code`);
  }
  const source = await readFile(join(root, rel), 'utf8').catch(() => undefined);
  if (source === undefined) throw new Error(`${mutation.file} not found`);
  const at = source.indexOf(mutation.search);
  if (at < 0) throw new Error(`its search text is not in ${mutation.file}`);
  const mutated = source.slice(0, at) + mutation.replace + source.slice(at + mutation.search.length);
  if (mutated === source) throw new Error(`it does not change ${mutation.file}`);

  const dir = await mkdtemp(join(tmpdir(), 'mdtest-mutant-'));
  try {
    /** @type {string[]} */
    const links = [];
    await cp(root, dir, {
      recursive: true,
      verbatimSymlinks: true,
      filter: (src) => {
        if (src === root) return true;
        const name = basename(src);
        if (name === '.git' || resolve(src) === cacheAbs) return false;
        if (name === 'node_modules') links.push(relative(root, src));
        return name !== 'node_modules';
      },
    });
    for (const l of links) {
      await mkdir(dirname(join(dir, l)), { recursive: true });
      await symlink(join(root, l), join(dir, l), 'junction');
    }
    await writeFile(join(dir, rel), mutated);
    return dir;
  } catch (err) {
    await rm(dir, { recursive: true, force: true });
    throw err;
  }
}

/**
 * Deletes scripts whose test no longer exists. Only call after collecting
 * every test file, or it deletes the scripts of the files left out.
 * @param {string} rootDir
 * @param {string} cacheDir
 * @param {import('./parse.js').TestCase[]} tests
 * @returns {Promise<string[]>} the paths removed, relative to rootDir
 */
export async function prune(rootDir, cacheDir, tests) {
  const keep = new Set(tests.map((t) => scriptPath(cacheDir, t)));
  const entries = await readdir(join(rootDir, cacheDir), { recursive: true, withFileTypes: true }).catch(() => []);
  const removed = [];
  for (const e of entries) {
    if (!e.isFile() || !e.name.endsWith('.mjs')) continue;
    const rel = relative(rootDir, join(e.parentPath ?? /** @type {any} */ (e).path, e.name));
    if (keep.has(rel)) continue;
    await rm(join(rootDir, rel), { force: true });
    removed.push(rel);
  }
  return removed;
}

/** Credentials Claude runs on. Replay scripts never call Claude, so they never get these. */
export const CLAUDE_CREDENTIAL_ENV = /^(ANTHROPIC_|CLAUDE_CODE_OAUTH_TOKEN$)/;

/**
 * A copy of env without Anthropic credentials or settings (ANTHROPIC_*,
 * CLAUDE_CODE_OAUTH_TOKEN), for processes that run repository code.
 * @param {NodeJS.ProcessEnv} env
 */
export function scrubEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([k]) => !CLAUDE_CREDENTIAL_ENV.test(k)));
}

/**
 * @typedef {{ pass: boolean, code: number | null, signal: string | null, output: string, durationMs: number, timedOut: boolean }} Replay
 */

/**
 * Runs a script with `node` from rootDir. Its whole process group is killed
 * when it ends, times out or is aborted, so servers it forgot to stop die too.
 * @param {string} rootDir
 * @param {string} rel script path relative to rootDir
 * @param {{ timeout: number, signal?: AbortSignal, env?: Record<string, string> }} options
 * @returns {Promise<Replay>}
 */
export function replay(rootDir, rel, { timeout, signal, env }) {
  const started = Date.now();
  return new Promise((resolve) => {
    const group = process.platform !== 'win32';
    const child = spawn(process.execPath, [rel], {
      cwd: rootDir,
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: group,
      env: { ...scrubEnv(process.env), ...env, MDTEST_REPLAY: '1' },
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
