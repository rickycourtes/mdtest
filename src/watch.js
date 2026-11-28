// --watch: re-run on file changes. Markdown tests and setup files re-run the
// affected files (compiling as needed); any other project file replays only
// the tests that are already compiled, so a code edit never costs a Claude call.
import { watch as fsWatch } from 'node:fs';
import { relative, resolve, sep } from 'node:path';
import { findTestFiles, loadConfig } from './discover.js';

const toPosix = (p) => p.split(sep).join('/');
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Decides what a batch of changed paths (relative to rootDir) should run.
 * @returns {Promise<{ tests: string[] | 'all' | null, replay: boolean }>}
 *   tests: files to run normally ('all' for a setup change), null for none.
 */
export async function plan(config, changed) {
  const testFiles = new Set(await findTestFiles(config));
  const setup = new Set(config.setupFiles.map((f) => toPosix(f)));
  const affected = [];
  let all = false;
  let other = false;
  for (const f of changed) {
    if (setup.has(f)) all = true;
    else if (testFiles.has(f)) affected.push(f);
    else other = true;
  }
  return {
    tests: all ? 'all' : affected.length ? affected : null,
    // A full re-run already covers everything else.
    replay: other && !all,
  };
}

/**
 * Watches the project and calls `runOnce` after changes settle.
 * @param {{
 *   rootDir: string, configPath?: string, config?: object, debounceMs?: number, signal?: AbortSignal,
 *   runOnce: (job: { patterns: string[] | null, replay: boolean }) => Promise<unknown>,
 *   log?: (s: string) => void,
 * }} opts Resolves when the signal aborts.
 */
export async function watch(opts) {
  const rootDir = resolve(opts.rootDir);
  const config = await loadConfig(rootDir, opts.config, opts.configPath);
  const log = opts.log ?? ((s) => console.log(s));
  const debounceMs = opts.debounceMs ?? 200;
  const ignored = (rel) => {
    const parts = rel.split('/');
    return parts.includes('node_modules') || parts.includes('.git') ||
      rel === toPosix(String(config.cacheDir)) || rel.startsWith(`${toPosix(String(config.cacheDir))}/`);
  };

  const pending = new Set();
  let timer;
  let running = false;

  const flush = async () => {
    if (running) return; // the finishing run re-schedules
    const changed = [...pending];
    pending.clear();
    if (!changed.length) return;
    running = true;
    try {
      const p = await plan(config, changed);
      if (p.tests) await opts.runOnce({ patterns: p.tests === 'all' ? null : p.tests.map((f) => `^${escapeRe(f)}$`), replay: false });
      if (p.replay) await opts.runOnce({ patterns: null, replay: true });
    } catch (err) {
      log(`mdtest: ${err?.message ?? err}`);
    }
    running = false;
    log('\nWatching for changes… (Ctrl-C to quit)');
    if (pending.size) schedule();
  };
  const schedule = () => {
    clearTimeout(timer);
    timer = setTimeout(flush, debounceMs);
  };

  const watcher = fsWatch(rootDir, { recursive: true }, (_event, name) => {
    if (!name) return;
    const rel = toPosix(relative(rootDir, resolve(rootDir, String(name))));
    if (!rel || rel.startsWith('..') || ignored(rel)) return;
    pending.add(rel);
    if (!running) schedule();
  });

  log('Watching for changes… (Ctrl-C to quit)');
  await new Promise((done) => {
    const stop = () => { clearTimeout(timer); watcher.close(); done(undefined); };
    if (opts.signal?.aborted) stop();
    else opts.signal?.addEventListener('abort', stop, { once: true });
    if (!opts.signal) process.once('SIGINT', stop);
  });
}
