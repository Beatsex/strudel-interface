import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import type { ProjectDocument } from '../types/project';
import { readProject, writeProject } from './file';
import { checkArgs, OPERATIONS, type OperationSpec } from './registry';
import type { Applied, OperationResult } from './core/result';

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
    const value = p.type === 'boolean' ? '' : p.oneOf ? ` <${p.oneOf.join('|')}>` : ` <${p.type}>`;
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

function print(io: CliIo, result: OperationResult, text: boolean, extra: Record<string, unknown> = {}): void {
  if (!text) {
    io.out(JSON.stringify({ ...result, ...extra }, null, 2));
    return;
  }
  const lines = [result.ok ? result.summary : `Error: ${result.summary}`];
  for (const c of result.error?.candidates ?? []) lines.push(`  - ${c.name} (${c.id})`);
  for (const w of result.warnings) lines.push(`Warning: ${w}`);
  if (result.code) lines.push('', result.code);
  io.out(lines.join('\n'));
}

/** Run one CLI invocation; returns the exit code (0 ok, 1 operation failed, 2 usage error). */
export function runCli(argv: string[], io: CliIo): number {
  const { positional, flags } = parseArgv(argv);
  const text = flags.text === true;
  if (!positional.length || positional[0] === 'help') {
    io.out(HELP);
    return positional.length ? 0 : 2;
  }
  const name = positional.slice(0, 2).join(' ');
  const spec = OPERATIONS.find((o) => o.name === name);
  if (!spec) {
    io.err(`Unknown operation "${name}". Run "npm run agent -- help".`);
    return 2;
  }
  if (flags.help) {
    io.out(usage(spec));
    return 0;
  }
  const file = positional[2];
  if (!file || positional.length > 3) {
    io.err(`Usage:\n${usage(spec)}`);
    return 2;
  }
  const path = resolve(io.cwd, file);
  const opFlags: Record<string, unknown> = { ...flags };
  for (const g of GLOBAL_FLAGS) delete opFlags[g];
  const checked = checkArgs(spec, opFlags);
  if ('error' in checked) {
    io.err(`${checked.error}\n\nUsage:\n${usage(spec)}`);
    return 2;
  }

  let project: ProjectDocument | undefined;
  if (spec.creates) {
    if (existsSync(path) && flags.force !== true) {
      io.err(`${file} exists; pass --force to overwrite it`);
      return 2;
    }
  } else {
    const read = readProject(path);
    if ('error' in read) {
      io.err(read.error);
      return 2;
    }
    project = read.project;
  }

  const outcome = spec.run(project as ProjectDocument, checked.args);
  const applied: Applied | null = 'project' in outcome ? outcome : null;
  const result = applied ? applied.result : (outcome as OperationResult);
  if (applied && result.ok && spec.changes && flags['dry-run'] !== true) {
    const written = writeProject(path, applied.project);
    if (written.error) {
      print(io, { ...result, ok: false, error: { message: written.error } }, text);
      return 1;
    }
  }
  const extra: Record<string, unknown> = {};
  if (flags['dry-run'] === true && spec.changes) extra.dryRun = true;
  if (flags.json === true && project) extra.project = project;
  print(io, result, text, extra);
  return result.ok ? 0 : 1;
}
