import type { ClipRange, CodePiece } from './compileProject';

export interface NoteSpan {
  trackId: string;
  start: number;
  end: number;
}

/** Strings the transpiler reads as mini-notation; comments and '...' are matched to skip the quotes inside them. */
const STRINGS = /\/\/.*|\/\*[\s\S]*?\*\/|'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g;

const patternsIn = (code: string, clip: ClipRange) =>
  [...code.slice(clip.start, clip.end).matchAll(STRINGS)]
    .filter((m) => m[0][0] === '"' || m[0][0] === '`')
    .map((m) => ({ text: m[0], start: clip.start + m.index }));

/**
 * Strudel reports where in the code that plays a note was written. That code differs from the clean code in its
 * knobs and mixer hooks, some of them quoted, but each Clip has the same patterns in the same order in both.
 */
export function noteFinder(played: CodePiece, clean: CodePiece): (at: { start: number; end: number }) => NoteSpan | null {
  const patterns = played.clips.flatMap((clip) => {
    const shown = clean.clips.find((c) => c.trackId === clip.trackId && c.clipId === clip.clipId);
    if (!shown) return [];
    const candidates = patternsIn(clean.code, shown);
    let next = 0;
    return patternsIn(played.code, clip).flatMap((p) => {
      const i = candidates.findIndex((c, at) => at >= next && c.text === p.text);
      // Edited since it started playing: better no light than a wrong one
      if (i < 0) return [];
      next = i + 1;
      return [{ trackId: clip.trackId, start: p.start, end: p.start + p.text.length, shift: candidates[i].start - p.start }];
    });
  });
  return ({ start, end }) => {
    const hit = patterns.find((p) => start >= p.start && end <= p.end);
    return hit ? { trackId: hit.trackId, start: start + hit.shift, end: end + hit.shift } : null;
  };
}
