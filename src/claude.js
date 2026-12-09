// The assertion engine: hands one Markdown test to Claude (through the Claude
// Agent SDK, so it can read files, search and run commands in the project)
// and gets back a structured verdict.

import { RUNNERS } from './cache.js';

const VERDICT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['pass', 'reason', 'evidence'],
  properties: {
    pass: { type: 'boolean', description: 'true only if every expectation in the test holds' },
    reason: { type: 'string', description: 'One or two sentences: why it passed or failed' },
    evidence: {
      type: 'array',
      items: { type: 'string' },
      description: 'file:line references or commands run with their key output',
    },
    changes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Fix mode only: the files changed and what changed in each',
    },
  },
};

const VERIFY_SYSTEM = `You are the assertion engine of a test runner. Each test is written in Markdown, in plain language, instead of code. Your job is to decide whether one test passes against the project in your working directory.

- Check the real project. Read and search its files, and run its commands (scripts, builds, its own test suites, a quick node -e) when running something is the surest way to know.
- Do not create, change or delete any file in the project. If you need a scratch file, put it in the system temp directory.
- Judge exactly what the test states, no more and no less. It passes only when every expectation in it holds. If any expectation fails, or cannot be checked, it fails.
- Context sections apply to the test as background and setup; the test section holds the expectations.
- Be quick: stop investigating once the answer is certain.
- The reason is one or two plain sentences. Evidence is file:line references, or a command and the part of its output that decided it.`;

const FIX_SYSTEM = `You are a developer working test-first. Each test is written in Markdown, in plain language, instead of code. Your job is to make one test pass by changing the project in your working directory, then confirm that it passes.

- First check whether it already passes. If it does, change nothing.
- Make the smallest change in the project's own code that makes the test true, in the style the code already uses.
- Never edit, rename or delete Markdown test files (*.test.md, *.spec.md, __tests__/). The test is the specification.
- After changing code, verify the result: read it back, and run the project's commands when that is the surest check.
- pass is true only if the test holds after your changes. List each file you changed in changes.
- The reason is one or two plain sentences. Evidence is file:line references, or a command and the part of its output that decided it.`;

const COMPILE_SCHEMA = {
  ...VERDICT_SCHEMA,
  required: [...VERDICT_SCHEMA.required, 'script'],
  properties: {
    ...VERDICT_SCHEMA.properties,
    script: {
      type: 'string',
      description: 'The replay script: the full source of a standalone program in the language the replay rules name',
    },
    mutation: {
      type: 'object',
      additionalProperties: false,
      required: ['file', 'search', 'replace'],
      description: 'Only when pass is true: a small edit to the code under test that breaks what the test checks, so the script must fail',
      properties: {
        file: { type: 'string', description: 'Path of a project source file, relative to the project root' },
        search: { type: 'string', description: 'Exact text in that file, found once' },
        replace: { type: 'string', description: 'What to put in its place' },
      },
    },
  },
};

// The contract for a replay script. mdtest saves it, keyed by a hash of the
// test's text, and runs it instead of Claude until that text changes. The
// language bullets depend on the replayRunner; the rest is shared.

/** @param {import('./cache.js').Runner} runner @returns {{ what: string, lang: string[], temp: string }} */
function runnerRules(runner) {
  if (runner.name === 'python') {
    return {
      what: 'a standalone Python 3 program',
      lang: [
        'One Python 3 script. Import only the standard library (plain assert statements or unittest) and packages already installed in the project\'s environment. Resolve project paths from os.getcwd(), never from __file__: the script is stored in another folder.',
        'Exit 0 when every expectation holds. When one fails, raise AssertionError (assert with a message, or unittest assertions) with a message that names the expectation and shows the actual value. Exit non-zero if anything cannot be checked.',
      ],
      temp: 'keep scratch files under tempfile.mkdtemp(), and stop every child process in a finally block, on failure too',
    };
  }
  if (runner.name === 'shell') {
    return {
      what: 'a standalone POSIX sh script',
      lang: [
        'One POSIX sh script (no bash-only syntax). Start it with set -eu; mdtest runs it with sh -eu too. Use only commands the project and a standard Unix system already have. Resolve project paths from the working directory, never from $0: the script is stored in another folder.',
        'Exit 0 when every expectation holds. When one fails, print a line to stderr that names the expectation and shows the actual value, then exit non-zero (for example: echo "expected 3 items, got $n" >&2; exit 1). Exit non-zero if anything cannot be checked.',
      ],
      temp: 'keep scratch files in a folder of its own from mktemp -d, and stop every background process in a trap on EXIT, on failure too',
    };
  }
  if (runner.name === 'custom') {
    return {
      what: `a standalone ${runner.ext} script`,
      lang: [
        `One script in the language that \`${runner.display}\` runs (files end in ${runner.ext}). Use only that language's standard library and packages the project already has installed. Resolve project paths from the working directory, never from the script's own location: the script is stored in another folder.`,
        'Exit 0 when every expectation holds. When one fails, fail loudly (an assertion error or a message on stderr) with a message that names the expectation and shows the actual value, and exit non-zero. Exit non-zero if anything cannot be checked.',
      ],
      temp: 'keep scratch files in a temp folder of its own, and stop every child process on failure too',
    };
  }
  return {
    what: 'a standalone Node program',
    lang: [
      'One ES module, Node 20 or later. Import only node: built-ins and packages the project already has installed. Resolve project paths from process.cwd(), never from import.meta.url: the script is stored in another folder.',
      'Exit 0 when every expectation holds. When one fails, throw (node:assert/strict is best) with a message that names the expectation and shows the actual value. Exit non-zero if anything cannot be checked.',
    ],
    temp: 'keep scratch files under os.tmpdir() in a folder of its own, and stop every child process in a finally block, on failure too',
  };
}

/** @param {import('./cache.js').Runner} runner */
export function compileRules(runner = RUNNERS.node) {
  const { what, lang, temp } = runnerRules(runner);
  return [
    `You also write the test's replay script: ${what} that checks the same expectations with no AI, so later runs are deterministic, fast and free. mdtest saves it and runs it as \`${runner.display} <script>\` with the working directory set to the project root, until the test's text changes.`,
    '',
    ...[
      ...lang,
      'Check behaviour through the project\'s real interfaces: run its commands, import its modules, call its servers. Read source text only when the test is about source text.',
      'Assert exactly what the test states, as strictly as it states it, and nothing it doesn\'t, so a refactor the test doesn\'t mention never breaks the script.',
      `Self-contained and parallel-safe: start and stop everything it needs (servers, databases, temp folders) itself. Scripts run several at a time, so take free ports (listen on port 0, or probe) instead of fixed ones, ${temp}. Finish well inside the test timeout.`,
      'Never change project files, never reach the network beyond localhost, never call Claude.',
      `Before you return it, write it to a scratch file ending in ${runner.ext} in the system temp directory and run it from the project root with \`${runner.display} <file>\`. Its exit code must agree with your verdict: exit 0 when the test passes, non-zero when it fails. Fix the script until it does.`,
      'When the test passes, also return a mutation: one small edit to the code under test (not to tests, config, fixtures or dependencies) that breaks an expectation the test states, as a file path relative to the project root, exact text found once in that file, and its replacement. mdtest applies it in a temporary copy of the project and keeps the script only if it fails there, so a script that cannot fail is never saved. Check it yourself: apply it in a copy under the system temp directory, never in the project, and confirm the script fails.',
    ].map((b) => `- ${b}`),
  ].join('\n');
}

/**
 * @typedef {{ file: string, search: string, replace: string }} Mutation
 * @typedef {{
 *   pass: boolean, reason: string, evidence: string[], changes?: string[], script?: string, mutation?: Mutation,
 * }} Verdict
 * @typedef {{
 *   verdict?: Verdict, error?: string, costUsd: number, turns: number, durationMs: number,
 *   costKnown?: boolean,
 * }} VerifyResult
 * costKnown is false when the session ended without reporting what it spent
 * (the SDK usually reports even after a timeout; a crash or a killed process
 * doesn't): costUsd is then 0 though money may have been spent.
 * @typedef {{
 *   cwd: string, model?: string, effort?: string, tools: string[], maxTurns: number,
 *   maxBudgetUsd?: number, fix?: boolean, signal?: AbortSignal, runner?: import('./cache.js').Runner,
 *   sandbox?: boolean | Record<string, any>,
 *   onEvent?: (e: { kind: 'tool' | 'text', text: string }) => void,
 * }} VerifyOptions
 * @typedef {(test: import('./parse.js').TestCase, options: VerifyOptions) => Promise<VerifyResult>} Verifier
 */

/** Credentials sandboxed commands never see (the CLI process keeps them to call the API). */
const SANDBOX_DENIED_ENV = ['ANTHROPIC_API_KEY', 'ANTHROPIC_AUTH_TOKEN', 'CLAUDE_CODE_OAUTH_TOKEN'];

/**
 * The Claude Agent SDK sandbox settings for the `sandbox` config option, or
 * undefined when it is off. `true` gives mdtest's defaults: every Bash command
 * sandboxed with no way out, no network beyond localhost, and the Anthropic
 * credentials unset inside it. An object is merged over those defaults
 * (network and filesystem key by key; credentials.envVars are added).
 * @param {boolean | Record<string, any> | undefined} value
 */
export function sandboxSettings(value) {
  if (!value) return undefined;
  const user = typeof value === 'object' ? value : {};
  return {
    enabled: true,
    // Error out instead of quietly running commands unsandboxed.
    failIfUnavailable: true,
    autoAllowBashIfSandboxed: true,
    // Ignore Bash's dangerouslyDisableSandbox: every command runs sandboxed.
    allowUnsandboxedCommands: false,
    ...user,
    network: {
      allowedDomains: [],
      strictAllowlist: true,
      allowLocalBinding: true,
      ...user.network,
    },
    credentials: {
      ...user.credentials,
      envVars: [
        ...SANDBOX_DENIED_ENV.map((name) => ({ name, mode: 'deny' })),
        ...(user.credentials?.envVars ?? []),
      ],
    },
  };
}

/**
 * Builds the user prompt for one test.
 * @param {import('./parse.js').TestCase} test
 * @param {boolean} [fix]
 */
export function buildPrompt(test, fix = false) {
  const parts = [`Test file: ${test.file}:${test.line}`, `Test: ${test.fullName}`];
  if (test.context.length) {
    parts.push(`<context>\n${test.context.join('\n\n')}\n</context>`);
  }
  parts.push(`<test>\n${test.body}\n</test>`);
  parts.push(fix ? 'Make this test pass, then report the verdict.' : 'Does this test pass? Report the verdict.');
  return parts.join('\n\n');
}

/** @type {Verifier} */
export function verifyWithClaude(test, options) {
  return ask(buildPrompt(test, options.fix), options.fix ? FIX_SYSTEM : VERIFY_SYSTEM, VERDICT_SCHEMA, options);
}

/**
 * Checks a test like verifyWithClaude, and also writes the replay script:
 * a standalone program (in the language of options.runner, Node by default)
 * that checks the same thing with no Claude. The script comes back on the
 * verdict as `script`.
 * @type {Verifier}
 */
export function compileWithClaude(test, options) {
  const prompt = `${buildPrompt(test)}\n\nAlso write the replay script for this test, run it, and return it as script.`;
  return ask(prompt, `${VERIFY_SYSTEM}\n\n${compileRules(options.runner)}`, COMPILE_SCHEMA, options);
}

/**
 * @param {string} prompt
 * @param {string} systemPrompt
 * @param {object} schema
 * @param {VerifyOptions} options
 * @returns {Promise<VerifyResult>}
 */
async function ask(prompt, systemPrompt, schema, options) {
  const { query } = await import('@anthropic-ai/claude-agent-sdk');
  const started = Date.now();
  const sandbox = sandboxSettings(options.sandbox);
  // The sandbox confines Bash only; in-process web tools would still reach the network.
  const webTools = sandbox ? ['WebFetch', 'WebSearch'] : [];
  const tools = (options.fix ? [...new Set([...options.tools, 'Edit', 'Write'])] : options.tools).filter(
    (t) => !webTools.includes(t),
  );
  const abortController = new AbortController();
  const onAbort = () => abortController.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });

  /** @type {VerifyResult} */
  const out = { costUsd: 0, turns: 0, durationMs: 0, costKnown: false };
  try {
    const stream = query({
      prompt,
      options: {
        cwd: options.cwd,
        model: options.model,
        effort: /** @type {any} */ (options.effort),
        systemPrompt,
        tools,
        allowedTools: tools,
        disallowedTools: [...(options.fix ? [] : ['Edit', 'Write', 'NotebookEdit']), ...webTools],
        ...(sandbox ? { sandbox } : {}),
        permissionMode: 'dontAsk',
        settingSources: ['project'],
        persistSession: false,
        maxTurns: options.maxTurns,
        maxBudgetUsd: options.maxBudgetUsd,
        outputFormat: { type: 'json_schema', schema },
        abortController,
      },
    });
    for await (const message of stream) {
      if (message.type === 'assistant' && options.onEvent) {
        for (const block of message.message.content) {
          if (block.type === 'tool_use') options.onEvent({ kind: 'tool', text: describeTool(block) });
          else if (block.type === 'text' && block.text.trim()) options.onEvent({ kind: 'text', text: block.text.trim() });
        }
      }
      if (message.type === 'result') {
        out.costUsd = message.total_cost_usd ?? 0;
        out.costKnown = typeof message.total_cost_usd === 'number';
        out.turns = message.num_turns ?? 0;
        if (message.subtype === 'success' && !message.is_error) {
          out.verdict = toVerdict(message.structured_output ?? message.result);
          if (!out.verdict) out.error = `Claude did not return a verdict: ${String(message.result).slice(0, 500)}`;
        } else {
          const errors = 'errors' in message && message.errors?.length ? `: ${message.errors.join('; ')}` : '';
          out.error = `Claude stopped (${message.subtype})${errors}`;
        }
      }
    }
    if (!out.verdict && !out.error) out.error = 'Claude ended without a result';
  } catch (err) {
    out.error = options.signal?.aborted ? 'Aborted' : err instanceof Error ? err.message : String(err);
  } finally {
    if (out.error && /not logged in|authentication|api key/i.test(out.error)) {
      out.error += '\nSet ANTHROPIC_API_KEY, or sign in once with the Claude Code CLI (`claude`, then /login).';
    }
    options.signal?.removeEventListener('abort', onAbort);
    out.durationMs = Date.now() - started;
  }
  return out;
}

/** @param {unknown} value @returns {Verdict | undefined} */
function toVerdict(value) {
  let v = value;
  if (typeof v === 'string') {
    const json = /\{[\s\S]*\}/.exec(v);
    if (!json) return undefined;
    try {
      v = JSON.parse(json[0]);
    } catch {
      return undefined;
    }
  }
  if (!v || typeof v !== 'object' || typeof (/** @type {any} */ (v).pass) !== 'boolean') return undefined;
  const o = /** @type {any} */ (v);
  return {
    pass: o.pass,
    reason: String(o.reason ?? ''),
    evidence: Array.isArray(o.evidence) ? o.evidence.map(String) : [],
    ...(Array.isArray(o.changes) ? { changes: o.changes.map(String) } : {}),
    ...(typeof o.script === 'string' && o.script.trim() ? { script: o.script } : {}),
    ...(toMutation(o.mutation) ?? {}),
  };
}

/** @param {any} m @returns {{ mutation: Mutation } | undefined} */
function toMutation(m) {
  if (!m || typeof m !== 'object' || typeof m.file !== 'string' || typeof m.search !== 'string' || !m.search) return undefined;
  return { mutation: { file: m.file, search: m.search, replace: String(m.replace ?? '') } };
}

/** @param {{ name: string, input: any }} block */
function describeTool(block) {
  const i = block.input ?? {};
  const arg = i.command ?? i.file_path ?? i.pattern ?? i.path ?? '';
  return `${block.name}${arg ? ` ${String(arg).split('\n')[0].slice(0, 100)}` : ''}`;
}
