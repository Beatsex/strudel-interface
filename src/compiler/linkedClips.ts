import type { ProjectDocument, TimelineClip } from '../types/project';

// What linked Clips have in common; where a Clip sits, how long it is, its name and its fades stay its own
const SHARED = ['mode', 'grid', 'patternOverride', 'rawCode', 'regions'] as const;

const clipsOf = (p: ProjectDocument) => p.tracks.flatMap((t) => t.clips);

/** How many Clips each link holds. A link with one Clip left is no link. */
export function linkCounts(project: ProjectDocument): Map<string, number> {
  const counts = new Map<string, number>();
  for (const c of clipsOf(project)) if (c.linkId) counts.set(c.linkId, (counts.get(c.linkId) ?? 0) + 1);
  return counts;
}

/**
 * Every Clip holds its own full content, so a Project plays the same without this. After a change from `prev` to
 * `next`, the content of a linked Clip that was edited goes to the Clips that share its `linkId`.
 */
export function syncLinked(prev: ProjectDocument, next: ProjectDocument): ProjectDocument {
  if (prev === next) return next;
  const before = new Map(clipsOf(prev).map((c) => [c.id, c]));
  const edited = new Map<string, TimelineClip>();
  for (const c of clipsOf(next)) {
    const old = before.get(c.id);
    if (c.linkId && old && !edited.has(c.linkId) && SHARED.some((k) => old[k] !== c[k])) edited.set(c.linkId, c);
  }
  if (!edited.size) return next;
  let changed = false;
  const tracks = next.tracks.map((t) => {
    let own = false;
    const clips = t.clips.map((c) => {
      const source = c.linkId ? edited.get(c.linkId) : undefined;
      if (!source || SHARED.every((k) => source[k] === c[k])) return c;
      own = changed = true;
      return { ...c, ...Object.fromEntries(SHARED.map((k) => [k, source[k]])) } as TimelineClip;
    });
    return own ? { ...t, clips } : t;
  });
  return changed ? { ...next, tracks } : next;
}
