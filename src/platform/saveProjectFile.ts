import type { ProjectDocument } from '../types/project';
import { saveFile, type SaveResult } from './saveFile';

/** Writes the project as `<name>.patchcycle.json` via the native Save dialog (desktop) or a download (browser). */
export function saveProjectFile(project: ProjectDocument): Promise<SaveResult> {
  const blob = new Blob([JSON.stringify(project, null, 2)], { type: 'application/json' });
  const fileName = `${project.name.toLowerCase().replace(/[^a-z0-9]+/g, '-') || 'project'}.patchcycle.json`;
  return saveFile(blob, fileName, [{ name: 'PatchCycle project', extensions: ['json'] }]);
}
