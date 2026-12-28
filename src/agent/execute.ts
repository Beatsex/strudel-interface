import { syncLinked } from '../compiler/linkedClips';
import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ProjectDocument } from '../types/project';
import type { Applied, OperationResult } from './core/result';
import { readProject, writeProject } from './file';
import { checkArgs, type OperationSpec } from './registry';

export interface ExecuteOptions {
  dryRun?: boolean;
  /** `project new` may replace an existing file. */
  force?: boolean;
  /** Folder relative option paths count from (default: the project file's folder). */
  cwd?: string;
  /** Add the whole project document to the output (for `project show`). */
  includeProject?: boolean;
}

export type Execution =
  /** The Operation ran; `output` is the result plus extras such as `dryRun` or `project`. */
  | { kind: 'ran'; result: OperationResult; output: Record<string, unknown> }
  /** The call itself was wrong (options, file); nothing ran. */
  | { kind: 'usage'; message: string };

/** Run one Operation against a project file: check options, read, run, write back if it changed. Shared by CLI and MCP. */
export async function executeOperation(
  spec: OperationSpec,
  path: string,
  rawArgs: Record<string, unknown>,
  opts: ExecuteOptions = {},
): Promise<Execution> {
  const checked = checkArgs(spec, rawArgs);
  if ('error' in checked) return { kind: 'usage', message: checked.error };

  let project: ProjectDocument | undefined;
  if (spec.creates) {
    if (existsSync(path) && !opts.force) return { kind: 'usage', message: `${path} exists; pass force to overwrite it` };
  } else {
    const read = readProject(path);
    if ('error' in read) return { kind: 'usage', message: read.error };
    project = read.project;
  }

  const outcome = await spec.run(project as ProjectDocument, checked.args, { path, cwd: opts.cwd ?? dirname(path) });
  const applied: Applied | null = 'project' in outcome ? outcome : null;
  let result = applied ? applied.result : (outcome as OperationResult);
  if (applied && result.ok && spec.changes && !opts.dryRun) {
    const written = writeProject(path, project ? syncLinked(project, applied.project) : applied.project);
    if (written.error) result = { ...result, ok: false, error: { message: written.error } };
  }
  const output: Record<string, unknown> = { ...result };
  if (opts.dryRun && spec.changes) output.dryRun = true;
  if (opts.includeProject && project) output.project = project;
  return { kind: 'ran', result, output };
}
