// `mdtest init`: sets a project up with a tests folder, a config file and an
// npm script.

import { existsSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { CONFIG_FILES } from './discover.js';

const PKG = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));

const SETUP = `<!--
Context for every test in this project. Claude reads this before each test,
so say where things live and how to run them. Keep it short; this file is
never run as a test itself.
-->

# About this project

{{about}}
`;

const EXAMPLE_NODE = `# Project

Each heading with no sub-headings is one test. Write what should be true,
in plain language. Claude checks it against the code.

## has a package manifest

There is a \`package.json\` at the project root, and its \`name\` field is
\`{{name}}\`.

## todo: describe your first real behaviour
`;

const EXAMPLE_GENERIC = `# Project

Each heading with no sub-headings is one test. Write what should be true,
in plain language. Claude checks it against the code.

## todo: describe your first real behaviour
`;

/**
 * @param {{ rootDir: string, testDir?: string, force?: boolean, log?: (s: string) => void }} opts
 * @returns {Promise<string[]>} the paths it wrote, relative to rootDir
 */
export async function init({ rootDir, testDir = 'tests', force = false, log = console.log }) {
  const written = [];
  const write = async (rel, content) => {
    const abs = join(rootDir, rel);
    if (existsSync(abs) && !force) {
      log(`  skip   ${rel} (exists)`);
      return;
    }
    await mkdir(join(abs, '..'), { recursive: true });
    await writeFile(abs, content);
    written.push(rel);
    log(`  create ${rel}`);
  };

  const pkgPath = join(rootDir, 'package.json');
  const pkg = existsSync(pkgPath) ? JSON.parse(await readFile(pkgPath, 'utf8')) : null;

  const existingConfig = CONFIG_FILES.find((f) => existsSync(join(rootDir, f)));
  if (existingConfig && !force) log(`  skip   ${existingConfig} (exists)`);
  else {
    const config = {
      $schema: `./node_modules/${PKG.name}/schema.json`,
      testDir,
      setupFiles: [`${testDir}/setup.md`],
      concurrency: 4,
      timeout: 300000,
    };
    await write('mdtest.config.json', `${JSON.stringify(config, null, 2)}\n`);
  }

  const about = pkg?.description
    ? `${pkg.description}`
    : 'Describe the project in a sentence or two: what it is and where its code lives.';
  await write(`${testDir}/setup.md`, SETUP.replace('{{about}}', about));
  await write(
    `${testDir}/example.md`,
    pkg?.name ? EXAMPLE_NODE.replace('{{name}}', pkg.name) : EXAMPLE_GENERIC,
  );

  if (pkg) {
    pkg.scripts ??= {};
    // npm init's placeholder test script counts as no test script.
    const placeholder = /no test specified/.test(String(pkg.scripts.test ?? ''));
    const name = pkg.scripts.test && !placeholder ? 'test:md' : 'test';
    if (Object.values(pkg.scripts).some((s) => /\bmdtest\b/.test(String(s)))) {
      log('  skip   package.json script (already runs mdtest)');
    } else {
      pkg.scripts[name] = 'mdtest';
      const raw = await readFile(pkgPath, 'utf8');
      const indent = /^(\s+)"/m.exec(raw)?.[1] ?? '  ';
      await writeFile(pkgPath, `${JSON.stringify(pkg, null, indent)}\n`);
      written.push('package.json');
      log(`  update package.json (scripts.${name} = "mdtest")`);
    }
  }

  log('');
  log('Next:');
  log(`  1. Describe your project in ${testDir}/setup.md`);
  log(`  2. Write tests as Markdown files in ${testDir}/`);
  log('  3. npx mdtest --list   (free: shows the tests it found)');
  log('  4. npx mdtest          (needs ANTHROPIC_API_KEY or a Claude Code login)');
  return written;
}
