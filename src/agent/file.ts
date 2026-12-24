import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, basename, join } from 'node:path';
import { isValidProjectDocument, type ProjectDocument } from '../types/project';

/** Read and check a Project file. */
export function readProject(path: string): { project: ProjectDocument } | { error: string } {
  if (!existsSync(path)) return { error: `No such file: ${path}` };
  let parsed: unknown;
  try {
    parsed = JSON.parse(readFileSync(path, 'utf8'));
  } catch (err) {
    return { error: `${path} is not JSON: ${err instanceof Error ? err.message : String(err)}` };
  }
  return isValidProjectDocument(parsed) ? { project: parsed } : { error: `${path} is not a Strudel Interface project` };
}

/**
 * Write a Project only if it passes the same check the app applies on import, through a temporary
 * file and a rename so the file is never half written.
 */
export function writeProject(path: string, project: ProjectDocument): { error?: string } {
  const text = `${JSON.stringify(project, null, 2)}\n`;
  if (!isValidProjectDocument(JSON.parse(text))) return { error: 'The result is not a valid project; nothing was written' };
  const tmp = join(dirname(path), `.${basename(path)}.${process.pid}.tmp`);
  writeFileSync(tmp, text);
  renameSync(tmp, path);
  return {};
}
