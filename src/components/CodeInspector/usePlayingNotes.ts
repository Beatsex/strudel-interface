import { useEffect, useRef, useState, type RefObject } from 'react';
import type { ClipRange, CodePiece } from '../../compiler/compileProject';
import { noteFinder, type NoteSpan } from '../../compiler/playedNotes';
import { strudelEngine, type PlayedNote } from '../../engine/strudelEngine';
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
  // Outlives an edit, so that a long note stays lit when the code around it changes
  const notes = useRef<PlayedNote[]>([]);
  useEffect(() => {
    if (!clips || reduced || !('highlights' in CSS)) {
      notes.current = [];
      return;
    }
    const finders = new Map<CodePiece, ReturnType<typeof noteFinder>>();
    const find = (source: CodePiece) => {
      const known = finders.get(source) ?? noteFinder(source, { code, clips });
      finders.set(source, known);
      return known;
    };

    const unsubscribe = strudelEngine.subscribeNotes((note) => notes.current.push(note));

    let frame = 0;
    let shown = '';
    const draw = () => {
      frame = requestAnimationFrame(draw);
      const now = strudelEngine.audioTime();
      notes.current = notes.current.filter((n) => n.end > now);
      const { tracks } = useProjectStore.getState().project;
      const audible = new Set(tracks.filter((t) => isTrackAudible(tracks, t)).map((t) => t.id));
      const lit = new Map<string, NoteSpan>(
        notes.current
          .filter((n) => n.begin <= now)
          .flatMap((n) => n.locations.map(find(n.source)))
          .flatMap((span) => (span && audible.has(span.trackId) ? [[`${span.start}-${span.end}`, span]] : [])),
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
