// The assertion engine: hands one Markdown test to Claude (through the Claude
// Agent SDK, so it can read files, search and run commands in the project)
// and gets back a structured verdict.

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

/**
 * @typedef {{ pass: boolean, reason: string, evidence: string[], changes?: string[] }} Verdict
 * @typedef {{
 *   verdict?: Verdict, error?: string, costUsd: number, turns: number, durationMs: number,
 * }} VerifyResult
 * @typedef {{
 *   cwd: string, model?: string, effort?: string, tools: string[], maxTurns: number,
 *   maxBudgetUsd?: number, fix?: boolean, signal?: AbortSignal,
 *   onEvent?: (e: { kind: 'tool' | 'text', text: string }) => void,
 * }} VerifyOptions
 * @typedef {(test: import('./parse.js').TestCase, options: VerifyOptions) => Promise<VerifyResult>} Verifier
 */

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
export async function verifyWithClaude(test, options) {
  const { query } = await import('@anthropic-ai/claude-agent-sdk');
  const started = Date.now();
  const tools = options.fix ? [...new Set([...options.tools, 'Edit', 'Write'])] : options.tools;
  const abortController = new AbortController();
  const onAbort = () => abortController.abort();
  options.signal?.addEventListener('abort', onAbort, { once: true });

  /** @type {VerifyResult} */
  const out = { costUsd: 0, turns: 0, durationMs: 0 };
  try {
    const stream = query({
      prompt: buildPrompt(test, options.fix),
      options: {
        cwd: options.cwd,
        model: options.model,
        effort: /** @type {any} */ (options.effort),
        systemPrompt: options.fix ? FIX_SYSTEM : VERIFY_SYSTEM,
        tools,
        allowedTools: tools,
        disallowedTools: options.fix ? [] : ['Edit', 'Write', 'NotebookEdit'],
        permissionMode: 'dontAsk',
        settingSources: ['project'],
        persistSession: false,
        maxTurns: options.maxTurns,
        maxBudgetUsd: options.maxBudgetUsd,
        outputFormat: { type: 'json_schema', schema: VERDICT_SCHEMA },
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
  };
}

/** @param {{ name: string, input: any }} block */
function describeTool(block) {
  const i = block.input ?? {};
  const arg = i.command ?? i.file_path ?? i.pattern ?? i.path ?? '';
  return `${block.name}${arg ? ` ${String(arg).split('\n')[0].slice(0, 100)}` : ''}`;
}
