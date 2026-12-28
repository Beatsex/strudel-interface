import { create } from 'zustand';
import type { Strum } from '../compiler/strum';
import type { Humanize } from '../compiler/humanize';
import type { Roll } from '../compiler/roll';
import type { Variation } from '../compiler/variations';
import type { ClipGrid, ProjectDocument } from '../types/project';

/** A variation that is heard and shown but not kept. It stays out of the Project, so autosave and undo never see it. */
export interface VariationPreview {
  trackId: string;
  clipId: string;
  kind: Variation | Roll | 'humanize' | 'strum';
  /** Direction and width, while it is a strum. */
  strum?: Strum;
  /** The sliders, while it is a loudness change. */
  humanize?: Humanize;
  /** The Clip's own Grid the variation was made from. */
  base: ClipGrid;
  grid: ClipGrid;
}

interface VariationState {
  preview: VariationPreview | null;
  /** The notes selected in the piano roll, which a loudness change keeps to. */
  noteIds?: Set<string>;
  /** The scale the piano roll highlights, pitch classes from the root up; a rolled idea stays in it. */
  scale?: number[];
}

export const useVariationStore = create<VariationState>(() => ({ preview: null }));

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
