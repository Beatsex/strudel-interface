import { useEffect, useState, type RefObject } from 'react';
import type { ClipRange, CodePiece } from '../../compiler/compileProject';
import { noteFinder, type NoteSpan } from '../../compiler/playedNotes';
import { strudelEngine } from '../../engine/strudelEngine';
import { useProjectStore } from '../../store/useProjectStore';
import { isTrackAudible } from '../../types/project';

const HIGHLIGHT = 'playing-notes';
const REDUCED_MOTION = '(prefers-reduced-motion: reduce)';

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => matchMedia(REDUCED_MOTION).matches);
  useEffect(() => {
    const query = matchMedia(REDUCED_MOTION);
    const update = () => setReduced(query.matches);
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  return reduced;
}

/** The part of the text inside `root` as a DOM range, whatever elements the text is split over. */
function textRange(root: HTMLElement, { start, end }: NoteSpan): Range {
  const range = document.createRange();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let offset = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode as Text;
    if (start >= offset && start < offset + node.length) range.setStart(node, start - offset);
    if (end > offset && end <= offset + node.length) {
      range.setEnd(node, end - offset);
      break;
    }
    offset += node.length;
  }
  return range;
}

/**
 * Lights up the notes in `code` while they sound; `clips` undefined turns it off. It paints with the CSS Custom
 * Highlight API, so nothing is rendered again while playing; a browser without it shows plain code.
 */
export function usePlayingNotes(ref: RefObject<HTMLElement | null>, code: string, clips: ClipRange[] | undefined): void {
  const reduced = useReducedMotion();
  useEffect(() => {
    if (!clips || reduced || !('highlights' in CSS)) return;
    let source: CodePiece | null = null;
    let find: ReturnType<typeof noteFinder> = () => null;
    let notes: Array<{ span: NoteSpan; begin: number; end: number }> = [];

    const unsubscribe = strudelEngine.subscribeNotes((note) => {
      if (note.source !== source) {
        source = note.source;
        find = noteFinder(source, { code, clips });
      }
      for (const at of note.locations) {
        const span = find(at);
        if (span) notes.push({ span, begin: note.begin, end: note.end });
      }
    });

    let frame = 0;
    let shown = '';
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const now = strudelEngine.audioTime();
      notes = notes.filter((n) => n.end > now);
      const { tracks } = useProjectStore.getState().project;
      const audible = new Set(tracks.filter((t) => isTrackAudible(tracks, t)).map((t) => t.id));
      const lit = new Map(
        notes.filter((n) => n.begin <= now && audible.has(n.span.trackId)).map((n) => [`${n.span.start}-${n.span.end}`, n.span]),
      );
      // Marking another Clip splits the text differently, which empties the ranges set before
      const key = lit.size ? [ref.current?.firstChild?.textContent?.length, ...lit.keys()].join() : '';
      if (key === shown || !ref.current) return;
      shown = key;
      const root = ref.current;
      CSS.highlights.set(HIGHLIGHT, new Highlight(...[...lit.values()].map((span) => textRange(root, span))));
    };
    frame = requestAnimationFrame(draw);

    return () => {
      unsubscribe();
      cancelAnimationFrame(frame);
      CSS.highlights.delete(HIGHLIGHT);
    };
  }, [ref, code, clips, reduced]);
}
