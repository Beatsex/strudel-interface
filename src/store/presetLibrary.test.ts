import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from './presets';

/** Bars until a `<a b c d>` pattern repeats. */
function cycleOf(pattern: string): number {
  const inner = /^<(.*)>$/.exec(pattern)?.[1];
  if (!inner) return 1;
  let depth = 0;
  return inner.split(' ').filter((t) => {
    const top = depth === 0;
    depth += (t.match(/\[/g)?.length ?? 0) - (t.match(/\]/g)?.length ?? 0);
    return top;
  }).length;
}

describe('factory presets', () => {
  // A clip restarts its pattern, so one that starts mid-cycle plays its melody over the wrong chords
  it('start every melody and chord clip where its bar cycle starts, and loop it whole', () => {
    for (const p of PRESET_PROJECTS)
      for (const t of p.tracks)
        for (const c of t.clips) {
          const src = t.nodes.find((n) => n.type === 'notePattern' || n.type === 'chordPattern');
          if (!src || c.mode === 'code') continue;
          const bars = cycleOf(c.mode === 'pattern' ? c.patternOverride : (src.params.pattern ?? src.params.progression ?? ''));
          expect([c.startBar % bars, c.lengthBars % bars], `${p.name} / ${t.name} / ${c.name}`).toEqual([0, 0]);
        }
  });

  it('duck a track that exists, never the kick itself', () => {
    for (const p of PRESET_PROJECTS)
      for (const t of p.tracks)
        for (const n of t.nodes.filter((n) => n.type === 'duck')) {
          expect(n.params.duckTarget, `${p.name} / ${t.name}`).not.toBe(t.orbit);
          expect(p.tracks.map((o) => o.orbit)).toContain(n.params.duckTarget);
        }
  });
});
