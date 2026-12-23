import { resolve } from 'node:path';
import type { OperationResult } from './core/result';
import { executeOperation } from './execute';
import { OPERATIONS, type OperationSpec } from './registry';

export interface CliIo {
  out: (text: string) => void;
  err: (text: string) => void;
  cwd: string;
}

const GLOBAL_FLAGS = ['dry-run', 'text', 'json', 'force', 'help'] as const;

/** `--key value`, `--key=value` and bare `--flag`; everything else is positional. */
function parseArgv(argv: string[]): { positional: string[]; flags: Record<string, string | true> } {
  const positional: string[] = [];
  const flags: Record<string, string | true> = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--') continue;
    if (!a.startsWith('--')) {
      positional.push(a);
      continue;
    }
    const [key, inline] = a.slice(2).split(/=(.*)/s, 2);
    if (inline !== undefined) flags[key] = inline;
    else if (i + 1 < argv.length && !argv[i + 1].startsWith('--')) flags[key] = argv[++i];
    else flags[key] = true;
  }
  return { positional, flags };
}

function usage(spec: OperationSpec): string {
  const params = spec.params.map((p) => {
    const value = p.type === 'boolean' ? '' : p.oneOf ? ` <${p.oneOf.join('|')}>` : p.type === 'values' ? ' <name=value,…>' : ` <${p.type}>`;
    return `    --${p.name}${value}${p.required ? '' : ' (optional)'}  ${p.description}`;
  });
  return [`  ${spec.name} <file>  ${spec.description}`, ...params].join('\n');
}

export const HELP = [
  'Usage: npm run agent -- <operation> <file> [--options]',
  '',
  'Every operation prints a JSON result {ok, summary, code, warnings, error}. Options for all:',
  '  --dry-run  show the result without writing the file',
  '  --text     print readable text instead of JSON',
  '  --json     (project show) include the whole project document',
  '  --force    (project new) overwrite an existing file',
  '',
  'Operations:',
  ...OPERATIONS.map(usage),
].join('\n');

function print(io: CliIo, result: OperationResult, text: boolean, output: Record<string, unknown>): void {
  if (!text) {
    io.out(JSON.stringify(output, null, 2));
    return;
  }
  const lines = [result.ok ? result.summary : `Error: ${result.summary}`];
  for (const c of result.error?.candidates ?? []) lines.push(`  - ${c.name} (${c.id})`);
  for (const w of result.warnings) lines.push(`Warning: ${w}`);
  if (result.code) lines.push('', result.code);
  io.out(lines.join('\n'));
}

/** Run one CLI invocation; returns the exit code (0 ok, 1 operation failed, 2 usage error). */
export async function runCli(argv: string[], io: CliIo): Promise<number> {
  const { positional, flags } = parseArgv(argv);
  const text = flags.text === true;
  if (!positional.length || positional[0] === 'help') {
    io.out(HELP);
    return positional.length ? 0 : 2;
  }
  // Most operations are two words (`lane set-step`), a few one (`render`)
  const spec = OPERATIONS.find((o) => o.name === positional.slice(0, 2).join(' ')) ?? OPERATIONS.find((o) => o.name === positional[0]);
  if (!spec) {
    io.err(`Unknown operation "${positional.slice(0, 2).join(' ')}". Run "npm run agent -- help".`);
    return 2;
  }
  const words = spec.name.split(' ').length;
  if (flags.help) {
    io.out(usage(spec));
    return 0;
  }
  const file = positional[words];
  if (!file || positional.length > words + 1) {
    io.err(`Usage:\n${usage(spec)}`);
    return 2;
  }
  const path = resolve(io.cwd, file);
  const opFlags: Record<string, unknown> = { ...flags };
  for (const g of GLOBAL_FLAGS) delete opFlags[g];
  const run = await executeOperation(spec, path, opFlags, {
    cwd: io.cwd,
    dryRun: flags['dry-run'] === true,
    force: flags.force === true,
    includeProject: flags.json === true,
  });
  if (run.kind === 'usage') {
    io.err(`${run.message.replace('pass force', 'pass --force')}\n\nUsage:\n${usage(spec)}`);
    return 2;
  }
  print(io, run.result, text, run.output);
  return run.result.ok ? 0 : 1;
}
