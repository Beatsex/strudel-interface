import { isValidProjectDocument, type ProjectDocument } from '../types/project';

export const SNAPSHOT_SLOTS = ['A', 'B'] as const;
export type SnapshotSlot = (typeof SNAPSHOT_SLOTS)[number];
/** Two versions of the open Project to compare. */
export type Snapshots = Partial<Record<SnapshotSlot, ProjectDocument>>;
/** A Project as this browser stores it; files and share links leave the snapshots out. */
export type StoredProject = ProjectDocument & { snapshots?: Snapshots };

// Name, id and samples belong to the Project, not to a version of it. So does the loop: both versions play in the same one.
const content = (doc: ProjectDocument) =>
  JSON.stringify({ ...doc, id: undefined, name: undefined, customSamples: undefined, loopStart: undefined, loopEnd: undefined, loopEnabled: undefined });

/** Whether the Project is, apart from its name, samples and loop, what the snapshot holds. */
export const isVersion = (project: ProjectDocument, snapshot: ProjectDocument | undefined): boolean =>
  snapshot !== undefined && (project === snapshot || content(project) === content(snapshot));

/** Snapshots read from storage, without damaged ones. */
export const readSnapshots = (stored: Snapshots | undefined): Snapshots =>
  Object.fromEntries(SNAPSHOT_SLOTS.flatMap((slot) => (isValidProjectDocument(stored?.[slot]) ? [[slot, stored[slot]]] : [])));
