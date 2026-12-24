import { create } from 'zustand';
import type { Variation } from '../compiler/variations';
import type { ClipGrid, ProjectDocument } from '../types/project';

/** A variation that is heard and shown but not kept. It stays out of the Project, so autosave and undo never see it. */
export interface VariationPreview {
  trackId: string;
  clipId: string;
  kind: Variation;
  /** The Clip's own Grid the variation was made from. */
  base: ClipGrid;
  grid: ClipGrid;
}

export const useVariationStore = create<{ preview: VariationPreview | null }>(() => ({ preview: null }));

/** The Project as it sounds: with the variation in place, unless its Clip's Grid is no longer the one it was made from. */
export function withVariation(project: ProjectDocument, preview: VariationPreview | null): ProjectDocument {
  const varied = preview && project.tracks.some((t) => t.id === preview.trackId && t.clips.some((c) => c.id === preview.clipId && c.grid === preview.base));
  if (!varied) return project;
  return {
    ...project,
    tracks: project.tracks.map((t) =>
      t.id === preview.trackId ? { ...t, clips: t.clips.map((c) => (c.id === preview.clipId ? { ...c, grid: preview.grid } : c)) } : t,
    ),
  };
}
