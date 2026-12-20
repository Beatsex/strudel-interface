import { isValidProjectDocument, type ProjectDocument } from '../types/project';
import { openFiles } from './openFile';

export type OpenProjectResult = { doc: ProjectDocument } | { error: string } | null;

/** Picks and validates a `.patchcycle.json`. Resolves null when the dialog is cancelled. */
export async function openProjectFile(): Promise<OpenProjectResult> {
  const [file] = await openFiles({
    accept: '.json,application/json',
    filters: [{ name: 'PatchCycle project', extensions: ['json'] }],
  });
  if (!file) return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(await file.text());
  } catch {
    return { error: 'Could not parse JSON file' };
  }
  return isValidProjectDocument(parsed) ? { doc: parsed } : { error: 'Invalid PatchCycle JSON file' };
}
