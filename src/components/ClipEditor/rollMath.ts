import type { Track, TimelineClip } from '../../types/project';

const STEPS = 16;

export interface GhostNote {
  id: string;
  pitch: string;
  /** Step inside the visible bar, 0..15. */
  step: number;
  length: number;
  color: string;
}

/**
 * Notes of the other tracks' melodic grid clips that sound while the bar the roll is showing plays,
 * so a line can be written against the harmony around it. Grid clips loop over their own bar count:
 * a 1-bar riff in a 4-bar clip plays on all four timeline bars, so it collects from each of them.
 */
export function ghostNotesFor(
  tracks: Track[],
  activeTrackId: string,
  activeClip: TimelineClip,
  activeBar: number,
): GhostNote[] {
  const loop = activeClip.grid?.bars ?? 1;
  const out: GhostNote[] = [];
  const seen = new Set<string>();
  for (let k = activeBar; k < activeClip.lengthBars; k += loop) {
    const absBar = activeClip.startBar + k;
    for (const t of tracks) {
      if (t.id === activeTrackId) continue;
      for (const c of t.clips) {
        const g = c.grid;
        if (c.mode !== 'grid' || !g || g.kind !== 'melodic') continue;
        if (absBar < c.startBar || absBar >= c.startBar + c.lengthBars) continue;
        const first = g.bars === 1 ? 0 : ((absBar - c.startBar) % g.bars) * STEPS;
        for (const n of g.notes) {
          if (n.step < first || n.step >= first + STEPS) continue;
          const step = n.step - first;
          const key = `${c.id}:${n.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          out.push({ id: key, pitch: n.pitch, step, length: Math.max(1, Math.min(STEPS - step, n.length)), color: t.color });
        }
      }
    }
  }
  return out;
}

/**
 * Velocities for every step between two pointer samples, so a fast drag across the velocity
 * strip draws a straight ramp instead of skipping steps. Includes both end steps.
 */
export function rampVelocities(fromStep: number, fromVel: number, toStep: number, toVel: number): Map<number, number> {
  const out = new Map<number, number>();
  const span = Math.abs(toStep - fromStep);
  const dir = toStep >= fromStep ? 1 : -1;
  for (let i = 0; i <= span; i++) {
    const t = span === 0 ? 1 : i / span;
    out.set(fromStep + dir * i, Math.round((fromVel + (toVel - fromVel) * t) * 100) / 100);
  }
  return out;
}
