import { LANE_SYNTHS, type ClipGrid, type DrumLane, type MelodicNote } from '../types/project';
import { isTunedLane, stepLength, stepPitch } from './lane';

/** Mini-notation token for a lane sound; `hh|oh` becomes a random choice `[hh|oh]`. */
function laneToken(sound: string): string {
  const alts = sound
    .split('|')
    .map((a) => a.trim())
    .filter(Boolean);
  if (alts.length === 0) return '';
  return alts.length > 1 ? `[${alts.join('|')}]` : alts[0];
}

/** Collapse runs of identical hits into replication (`hh!3`), leaving rests, chance hits and random choices (one pick each) alone. */
function compressRuns(cells: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < cells.length) {
    let j = i + 1;
    while (j < cells.length && cells[j] === cells[i]) j++;
    const run = j - i;
    const canReplicate = cells[i] !== '~' && !/[?|]/.test(cells[i]);
    if (run > 1 && canReplicate) {
      out.push(`${cells[i]}!${run}`);
    } else {
      for (let k = 0; k < run; k++) out.push(cells[i]);
    }
    i = j;
  }
  return out;
}

function compileDrumLaneBar(lane: DrumLane, barIndex: number, stepsPerBar: number): string | null {
  const token = laneToken(lane.sound);
  if (!token || lane.muted) return null;

  const startStep = barIndex * stepsPerBar;
  const activeSet = new Set(lane.steps);
  let hasHit = false;
  const cells: string[] = [];

  for (let i = 0; i < stepsPerBar; i++) {
    const abs = startStep + i;
    if (activeSet.has(abs)) {
      hasHit = true;
      const chance = lane.chance?.[abs];
      // `?p` drops the event with probability p, so a play chance c becomes `?(1-c)`
      if (chance !== undefined && chance < 0.999) {
        const drop = Math.round((1 - Math.max(0, chance)) * 100) / 100;
        cells.push(`${token}?${drop}`);
      } else {
        cells.push(token);
      }
    } else {
      cells.push('~');
    }
  }

  return hasHit ? compressRuns(cells).join(' ') : null;
}

function compileDrumBar(lanes: DrumLane[], barIndex: number, stepsPerBar: number): string {
  const layers: string[] = [];
  for (const lane of lanes) {
    const barExpr = compileDrumLaneBar(lane, barIndex, stepsPerBar);
    if (barExpr) layers.push(barExpr);
  }
  return layers.join(', ');
}

function formatRest(len: number): string {
  return len === 1 ? '~' : `~@${len}`;
}

function formatNoteToken(pitch: string, len: number): string {
  return len === 1 ? pitch : `${pitch}@${len}`;
}

function compileMelodicBar(notes: MelodicNote[], barIndex: number, stepsPerBar: number): string {
  const barStart = barIndex * stepsPerBar;
  const barEnd = barStart + stepsPerBar;

  const barNotes = notes
    .filter((n) => n.step >= barStart && n.step < barEnd && n.pitch.trim().length > 0)
    .map((n) => {
      const localStep = n.step - barStart;
      const clampedLen = Math.max(1, Math.min(stepsPerBar - localStep, Math.round(n.length)));
      return { pitch: n.pitch.trim(), step: localStep, length: clampedLen };
    })
    .sort((a, b) => a.step - b.step || a.pitch.localeCompare(b.pitch));

  if (barNotes.length === 0) return '';

  // Notes sharing onset and length form one chord token (`[c3,e3,g3]@4`) instead of one layer each
  const chordMap = new Map<string, { pitch: string; step: number; length: number }>();
  for (const note of barNotes) {
    const key = `${note.step}:${note.length}`;
    const chord = chordMap.get(key);
    if (chord) chord.pitch = `${chord.pitch},${note.pitch}`;
    else chordMap.set(key, { ...note });
  }
  const chords = [...chordMap.values()];
  for (const c of chords) if (c.pitch.includes(',')) c.pitch = `[${c.pitch}]`;

  // Greedy packing into non-overlapping voice layers so simultaneous notes of mixed lengths sustain accurately
  const layers: Array<Array<{ pitch: string; step: number; length: number }>> = [];
  const layerEndStep: number[] = [];

  for (const note of chords) {
    let placed = false;
    for (let i = 0; i < layers.length; i++) {
      if (layerEndStep[i] <= note.step) {
        layers[i].push(note);
        layerEndStep[i] = note.step + note.length;
        placed = true;
        break;
      }
    }
    if (!placed) {
      layers.push([note]);
      layerEndStep.push(note.step + note.length);
    }
  }

  return layers
    .map((layer) => {
      const tokens: string[] = [];
      let cursor = 0;
      for (const note of layer) {
        if (note.step > cursor) {
          tokens.push(formatRest(note.step - cursor));
        }
        tokens.push(formatNoteToken(note.pitch, note.length));
        cursor = note.step + note.length;
      }
      if (cursor < stepsPerBar) {
        tokens.push(formatRest(stepsPerBar - cursor));
      }
      return tokens.join(' ');
    })
    .join(', ');
}

/**
 * Compile a ClipGrid one-way into Strudel mini-notation (ADR-0001).
 * 1-bar Grids emit a direct pattern; 2/4-bar Grids wrap bar patterns in `<[bar1] [bar2] ...>`.
 * Returns an empty string when every bar in the active length is empty.
 */
export function compileGridToMini(grid: ClipGrid): string {
  const stepsPerBar = grid.kind === 'melodic' ? 16 : grid.stepsPerBar === 8 ? 8 : 16;
  const barCount = grid.bars === 4 ? 4 : grid.bars === 2 ? 2 : 1;

  const barExprs: string[] = [];
  for (let b = 0; b < barCount; b++) {
    const expr =
      grid.kind === 'drums'
        ? compileDrumBar(grid.drumLanes, b, stepsPerBar)
        : compileMelodicBar(grid.notes, b, stepsPerBar);
    barExprs.push(expr);
  }

  if (barExprs.every((e) => e.length === 0)) {
    return '';
  }

  if (barCount === 1) {
    return barExprs[0];
  }

  const wrappedBars = barExprs.map((expr) => (expr ? `[${expr}]` : '~'));
  return `<${wrappedBars.join(' ')}>`;
}

export interface GridLayer {
  mini: string;
  velocity: number;
  note?: string;
  clip?: boolean;
  /** Synth sounds: a drum bank must not prefix their names (`RolandTR909_sbd` does not exist). */
  noBank?: boolean;
  /** Random seed; without one, equal positions in different layers and tracks make the same random choice. */
  seed?: number;
}

/** Every sound of the lane is made by superdough itself instead of a sample. */
function isSynthLane(lane: DrumLane): boolean {
  const sounds = lane.sound.split('|').map((s) => s.trim()).filter(Boolean);
  return sounds.length > 0 && sounds.every((s) => s === 'sbd' || (LANE_SYNTHS as readonly string[]).includes(s));
}

/** One bar of a tuned lane as parallel sound/note token lists of identical shape. */
function tunedBar(lane: DrumLane, token: string, barIndex: number, stepsPerBar: number) {
  const start = barIndex * stepsPerBar;
  const hits = lane.steps.filter((s) => s >= start && s < start + stepsPerBar).sort((a, b) => a - b);
  const mini: string[] = [];
  const note: string[] = [];
  let cursor = start;
  for (let h = 0; h < hits.length; h++) {
    const step = hits[h];
    if (step < cursor) continue; // duplicate step
    for (; cursor < step; cursor++) {
      mini.push('~');
      note.push('~');
    }
    const next = hits[h + 1] ?? start + stepsPerBar;
    const len = Math.max(1, Math.min(next - step, start + stepsPerBar - step, Math.round(stepLength(lane, step))));
    const chance = lane.chance?.[step];
    const drop = chance !== undefined && chance < 0.999 ? `?${Math.round((1 - Math.max(0, chance)) * 100) / 100}` : '';
    const at = len === 1 ? '' : `@${len}`;
    mini.push(`${token}${drop}${at}`);
    const pitch = stepPitch(lane, step);
    note.push(`${pitch.includes(',') ? `[${pitch}]` : pitch}${at}`);
    cursor = step + len;
  }
  for (; cursor < start + stepsPerBar; cursor++) {
    mini.push('~');
    note.push('~');
  }
  return { hit: hits.length > 0, mini: mini.join(' '), note: note.join(' ') };
}

function compileTunedLane(grid: ClipGrid, lane: DrumLane): GridLayer | null {
  const token = laneToken(lane.sound);
  if (!token || lane.muted || grid.kind !== 'drums') return null;
  const stepsPerBar = grid.stepsPerBar === 8 ? 8 : 16;
  const barCount = grid.bars === 4 ? 4 : grid.bars === 2 ? 2 : 1;
  const bars = Array.from({ length: barCount }, (_, b) => tunedBar(lane, token, b, stepsPerBar));
  if (!bars.some((b) => b.hit)) return null;
  const wrap = (pick: (b: (typeof bars)[number]) => string) =>
    barCount === 1 ? pick(bars[0]) : `<${bars.map((b) => (b.hit ? `[${pick(b)}]` : '~')).join(' ')}>`;
  return {
    mini: wrap((b) => b.mini),
    note: wrap((b) => b.note),
    velocity: Math.round(Math.max(0, Math.min(1, lane.gain ?? 1)) * 100) / 100,
    clip: Object.values(lane.length ?? {}).some((l) => l !== 1),
  };
}

/**
 * The grid split into layers that each share one velocity, so lane volumes and note velocities
 * reach Strudel as `.velocity()` (the mixer's trailing `.gain()` would overwrite a gain).
 * Tuned drum lanes (per-step pitch/length) get their own `s().note()` layer after the grouped ones.
 * `banked` puts synth lanes in layers without the track's drum bank; `seedBase` numbers the layers that use chance.
 */
export function compileGridLayers(grid: ClipGrid, opts: { banked?: boolean; seedBase?: number } = {}): GridLayer[] {
  const groups = new Map<string, { velocity: number; noBank: boolean; grid: ClipGrid }>();
  const group = (v: number | undefined, noBank = false) => {
    const velocity = Math.round(Math.max(0, Math.min(1, v ?? 1)) * 100) / 100;
    const key = `${velocity}:${noBank}`;
    if (!groups.has(key)) groups.set(key, { velocity, noBank, grid: { ...grid, drumLanes: [], notes: [] } });
    return groups.get(key)!.grid;
  };
  const noBank = (lane: DrumLane) => Boolean(opts.banked) && isSynthLane(lane);
  const tuned: DrumLane[] = [];
  if (grid.kind === 'drums') {
    for (const lane of grid.drumLanes) {
      if (isTunedLane(lane)) tuned.push(lane);
      else group(lane.gain, noBank(lane)).drumLanes.push(lane);
    }
  } else for (const note of grid.notes) group(note.velocity).notes.push(note);
  const plain: GridLayer[] = [...groups.values()]
    .map((g) => ({ mini: compileGridToMini(g.grid), velocity: g.velocity, ...(g.noBank ? { noBank: true } : {}) }))
    .filter((l) => l.mini);
  const tunedLayers = tuned.flatMap((lane) => {
    const layer = compileTunedLane(grid, lane);
    return layer ? [noBank(lane) ? { ...layer, noBank: true } : layer] : [];
  });
  return [...plain, ...tunedLayers].map((l, i) => (/[?|]/.test(l.mini) ? { ...l, seed: (opts.seedBase ?? 0) + i + 1 } : l));
}
