import { readdir, readFile, stat } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

export const CONFIG_FILES = ['mdtest.config.js', 'mdtest.config.mjs', 'mdtest.config.json'];

export const DEFAULTS = {
  /** Folder that holds the Markdown tests. Every .md file in it is a test file. */
  testDir: 'tests',
  /** Globs (relative to rootDir) that find test files. <testDir> is replaced. */
  testMatch: ['<testDir>/**/*.md', '**/*.test.md', '**/*.spec.md'],
  /** Regexes tested against "/" + the relative path. Matches are not test files. */
  testPathIgnorePatterns: ['/node_modules/', '/\\.git/', '/README\\.md$'],
  /** Markdown files added as context to every test, and never run as tests. */
  setupFiles: ['<testDir>/setup.md'],
  model: undefined,
  effort: undefined,
  concurrency: 4,
  timeout: 300_000,
  maxTurns: 40,
  maxBudgetUsd: undefined,
  /** Spending cap for a whole run; once reached, no new Claude check starts. */
  maxRunBudgetUsd: undefined,
  tools: ['Read', 'Grep', 'Glob', 'Bash'],
  retries: 0,
  /** Verdicts asked for per Claude check; all must agree. */
  votes: 1,
  /** Compile each test into a replay script on its first run, and replay it after. */
  compile: true,
  /**
   * Keep a compiled script only if it fails against a breaking edit Claude
   * names. "warn" saves it anyway, with a warning, when the check can't show
   * that (tests of servers or services outside the project folder).
   */
  mutationCheck: /** @type {boolean | 'warn'} */ (true),
  /** Folder, relative to rootDir, that holds the replay scripts. Commit it. */
  cacheDir: '.mdtest',
  /**
   * Run Claude's Bash commands in the Claude Agent SDK sandbox (no network,
   * no Anthropic credentials in their env). true, or SDK sandbox settings to
   * merge over mdtest's. See README "Security".
   */
  sandbox: /** @type {boolean | Record<string, any>} */ (false),
  /** Collect V8 coverage of the code that replay scripts run. */
  coverage: false,
  /** Folder, relative to rootDir, for coverage reports. */
  coverageDirectory: 'coverage',
  /** Any of "text" (printed), "json-summary" (coverage-summary.json), "lcov" (lcov.info). */
  coverageReporters: ['text', 'json-summary'],
  /** What replay scripts are written in: "node", "python", "shell" or { ext, command, comment? }. */
  replayRunner: /** @type {string | { ext: string, command: string[], comment?: string }} */ ('node'),
};

/**
 * @typedef {typeof DEFAULTS & { rootDir: string, configFile?: string, explicitSetupFiles: boolean }} Config
 */

/**
 * Loads the config. Looks for, in order: the --config path, mdtest.config.js,
 * mdtest.config.mjs, mdtest.config.json, then the "mdtest" key of package.json.
 * rootDir defaults to the folder that holds the config file.
 * @param {string} cwd
 * @param {Partial<Config>} [overrides]
 * @param {string} [configPath]
 * @returns {Promise<Config>}
 */
export async function loadConfig(cwd, overrides = {}, configPath) {
  let file;
  if (configPath) {
    file = resolve(cwd, configPath);
    if (!existsSync(file)) throw new Error(`Config file not found: ${configPath}`);
  } else {
    file = CONFIG_FILES.map((f) => join(cwd, f)).find(existsSync);
  }

  /** @type {Record<string, any>} */
  let fromFile = {};
  if (file) fromFile = await readConfigFile(file);
  else if (existsSync(join(cwd, 'package.json'))) {
    fromFile = { ...JSON.parse(await readFile(join(cwd, 'package.json'), 'utf8')).mdtest };
  }
  delete fromFile.$schema;
  const unknown = Object.keys(fromFile).filter((k) => !(k in DEFAULTS) && k !== 'rootDir');
  if (unknown.length) {
    throw new Error(
      `Unknown option${unknown.length > 1 ? 's' : ''} in ${file ? relative(cwd, file) : 'package.json "mdtest"'}: ${unknown.join(', ')}\n` +
        `Valid options: ${[...Object.keys(DEFAULTS), 'rootDir'].join(', ')}`,
    );
  }

  const base = file ? dirname(file) : cwd;
  const defined = Object.fromEntries(Object.entries(overrides).filter(([, v]) => v !== undefined));
  const merged = { ...DEFAULTS, ...fromFile, ...defined };
  const rootDir = resolve(base, merged.rootDir ?? '.');
  const testDir = String(merged.testDir).replace(/\/+$/, '') || '.';
  const expand = (s) => s.replaceAll('<rootDir>/', '').replaceAll('<testDir>', testDir).replace(/^\.\//, '');
  return {
    ...merged,
    rootDir,
    testDir,
    testMatch: merged.testMatch.map(expand),
    setupFiles: merged.setupFiles.map(expand),
    explicitSetupFiles: 'setupFiles' in fromFile || 'setupFiles' in defined,
    ...(file ? { configFile: file } : {}),
  };
}

/** @param {string} file */
async function readConfigFile(file) {
  if (file.endsWith('.json')) {
    try {
      return JSON.parse(await readFile(file, 'utf8'));
    } catch (err) {
      throw new Error(`Could not parse ${file}: ${err instanceof Error ? err.message : err}`);
    }
  }
  const mod = await import(pathToFileURL(file).href);
  const value = mod.default ?? mod;
  return { ...(typeof value === 'function' ? await value() : value) };
}

/**
 * Reads the setup files: Markdown context shared by every test.
 * A missing default setup file is fine; a missing configured one is an error.
 * @param {Config} config
 * @returns {Promise<{ file: string, text: string }[]>}
 */
export async function readSetupFiles(config) {
  const out = [];
  for (const f of config.setupFiles) {
    const abs = isAbsolute(f) ? f : join(config.rootDir, f);
    if (!existsSync(abs)) {
      if (config.explicitSetupFiles) throw new Error(`Setup file not found: ${f}`);
      continue;
    }
    const text = (await readFile(abs, 'utf8')).replace(/<!--[\s\S]*?-->/g, '').trim();
    if (text) out.push({ file: toPosix(relative(config.rootDir, abs)), text });
  }
  return out;
}

/**
 * Finds test files under rootDir. Positional patterns filter paths like jest:
 * each is a regex tested against the relative path, or an exact file path.
 * @param {Config} config
 * @param {string[]} [patterns]
 * @returns {Promise<string[]>} paths relative to rootDir, sorted
 */
export async function findTestFiles(config, patterns = []) {
  const root = config.rootDir;
  const matchers = config.testMatch.map(globToRegExp);
  const ignores = config.testPathIgnorePatterns.map((p) => new RegExp(p));
  const setup = new Set(config.setupFiles.map((f) => toPosix(isAbsolute(f) ? relative(root, f) : f)));
  const explicit = [];
  const filters = [];
  for (const p of patterns) {
    const hit = [resolve(process.cwd(), p), resolve(root, p)].find((a) => existsSync(a));
    if (hit && (await stat(hit)).isFile()) explicit.push(toPosix(relative(root, hit)));
    else filters.push(new RegExp(p));
  }
  if (explicit.length && !filters.length) return [...new Set(explicit)].sort();

  const found = [];
  const walk = async (dir) => {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const abs = join(dir, entry.name);
      const rel = toPosix(relative(root, abs));
      if (ignores.some((r) => r.test(`/${rel}${entry.isDirectory() ? '/' : ''}`))) continue;
      if (entry.isDirectory()) await walk(abs);
      else if (entry.isFile() && !setup.has(rel) && matchers.some((m) => m.test(rel))) found.push(rel);
    }
  };
  await walk(root);
  const filtered = filters.length ? found.filter((f) => filters.some((r) => r.test(f))) : found;
  return [...new Set([...filtered, ...explicit])].sort();
}

/** @param {string} glob */
export function globToRegExp(glob) {
  let re = '';
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === '*' && glob[i + 1] === '*') {
      if (glob[i + 2] === '/') {
        re += '(?:.*/)?';
        i += 2;
      } else {
        re += '.*';
        i += 1;
      }
    } else if (c === '*') re += '[^/]*';
    else if (c === '?') re += '[^/]';
    else re += c.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${re}$`);
}

/** @param {string} p */
const toPosix = (p) => p.split(sep).join('/');
