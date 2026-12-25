import { isValidProjectDocument, type ProjectDocument } from '../types/project';
import { PRESET_PROJECTS } from './presets';

/** Code the app ships with its presets; a Project that only has this brings nothing of its own. */
const SHIPPED = new Set(
  PRESET_PROJECTS.flatMap((p) => p.tracks.flatMap((t) => [...t.nodes.flatMap((n) => [n.params.code, n.params.chain]), ...t.clips.map((c) => c.rawCode)])),
);

/**
 * Whether the Project brings JavaScript of its own, which runs when it plays or its Hydra sketch is shown:
 * code Modules, code Clips or a sketch, in the Project or in one of its stored versions.
 */
export function carriesCode(doc: ProjectDocument & { snapshots?: Record<string, ProjectDocument | undefined> }): boolean {
  // Read defensively: the validator checks only the outer shape of a received file
  const own = (value: unknown) => typeof value === 'string' && value.trim() !== '' && !SHIPPED.has(value);
  return (
    own(doc.hydraCode) ||
    doc.tracks.some((t) => t.nodes.some((n) => own(n?.params?.code) || own(n?.params?.chain)) || t.clips.some((c) => own(c?.rawCode))) ||
    Object.values(doc.snapshots ?? {}).some((v) => isValidProjectDocument(v) && carriesCode(v))
  );
}
