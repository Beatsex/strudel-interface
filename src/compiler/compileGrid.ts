import type { ClipGrid, DrumLane, MelodicNote } from '../types/project';
import { isTunedLane, laneUsesBank, stepLength, stepPitch, stepRoll, stepVelocity } from './lane';
import { gridResolution, NOTE_UNITS, stepWeight, type Resolution } from './resolution';

/** Mini-notation token for a lane sound; `hh|oh` becomes a random choice `[hh|oh]`. */
function laneToken(sound: string): string {
  const alts = sound
    .split('|')
    .map((a) => a.trim())
    .filter(Boolean);
  if (alts.length === 0) return '';
  return alts.length > 1 ? `[${alts.join('|')}]` : alts[0];
}

/** The token of one step: a roll plays it several times inside the step. */
function hitToken(lane: DrumLane, token: string, step: number): string {
  const roll = stepRoll(lane, step);
  return roll > 1 ? `[${token}*${roll}]` : token;
}

/** Collapse runs of identical hits into replication (`hh!3`), leaving rests and chance hits alone. */
function compressRuns(cells: string[]): string[] {
  const out: string[] = [];
  let i = 0;
  while (i < cells.length) {
    let j = i + 1;
    while (j < cells.length && cells[j] === cells[i]) j++;
    const run = j - i;
    const canReplicate = !cells[i].startsWith('~') && !/[?@]/.test(cells[i]);
    if (run > 1 && canReplicate) {
      out.push(`${cells[i]}!${run}`);
    } else {
      for (let k = 0; k < run; k++) out.push(cells[i]);
    }
    i = j;
  }
  return out;
}

/** `@n` for a token that lasts `steps` steps from a step of the bar; nothing for a single plain step. */
function lengthSuffix(res: Resolution, step: number, steps: number): string {
  let weight = 0;
  for (let i = 0; i < steps; i++) weight += stepWeight(res, step + i);
  return weight === 1 ? '' : `@${weight}`;
}

/** A run of empty steps: spelled out on coarse grids, where it reads like the pads, one long rest on fine ones. */
function rests(res: Resolution, step: number, steps: number): string[] {
  if (steps < 1) return [];
  if (res.stepsPerBar > 16 || res.dotted) return [`~${lengthSuffix(res, step, steps)}`];
  return Array.from({ length: steps }, () => '~');
}

function compileDrumLaneBar(lane: DrumLane, barIndex: number, res: Resolution): string | null {
  const token = laneToken(lane.sound);
  if (!token || lane.muted) return null;

  const { stepsPerBar } = res;
  const startStep = barIndex * stepsPerBar;
  const activeSet = new Set(lane.steps);
  let hasHit = false;
  const cells: string[] = [];
  let empty = 0;

  for (let i = 0; i < stepsPerBar; i++) {
    const abs = startStep + i;
    if (activeSet.has(abs)) {
      hasHit = true;
      cells.push(...rests(res, i - empty, empty));
      empty = 0;
      const at = lengthSuffix(res, i, 1);
      const hit = hitToken(lane, token, abs);
      const chance = lane.chance?.[abs];
      // `?p` drops the event with probability p, so a play chance c becomes `?(1-c)`
      if (chance !== undefined && chance < 0.999) {
        const drop = Math.round((1 - Math.max(0, chance)) * 100) / 100;
        cells.push(`${hit}?${drop}${at}`);
      } else {
        cells.push(`${hit}${at}`);
      }
    } else {
      empty++;
    }
  }
  cells.push(...rests(res, stepsPerBar - empty, empty));

  return hasHit ? compressRuns(cells).join(' ') : null;
}

function compileDrumBar(lanes: DrumLane[], barIndex: number, res: Resolution): string {
  const layers: string[] = [];
  for (const lane of lanes) {
    const barExpr = compileDrumLaneBar(lane, barIndex, res);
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

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);

function compileMelodicBar(notes: MelodicNote[], barIndex: number, steps: number): string {
  // Count in the coarsest unit every note of the bar starts and ends on; plain 16ths stay 16ths
  const fine = steps * NOTE_UNITS;
  const spans = notes
    .map((n) => {
      const length = Math.max(1, Math.round(n.length * NOTE_UNITS));
      // A strummed note starts late and ends where it did; a Project file can hold anything here
      const late = Number.isFinite(n.offset) ? Math.max(0, Math.min(length - 1, Math.round(n.offset! * NOTE_UNITS))) : 0;
      return { pitch: n.pitch, step: Math.round(n.step * NOTE_UNITS) + late - barIndex * fine, length: length - late };
    })
    .filter((n) => n.step >= 0 && n.step < fine && n.pitch.trim().length > 0);
  const shared = spans.reduce((u, n) => gcd(gcd(u, n.step), Math.min(n.length, fine - n.step)), fine);
  const unit = shared % NOTE_UNITS === 0 ? NOTE_UNITS : shared;
  const stepsPerBar = fine / unit;

  const barNotes = spans
    .map((n) => {
      const localStep = n.step / unit;
      const clampedLen = Math.min(stepsPerBar - localStep, n.length / unit);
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
  const res = gridResolution(grid);
  const barCount = grid.bars === 4 ? 4 : grid.bars === 2 ? 2 : 1;

  const barExprs: string[] = [];
  for (let b = 0; b < barCount; b++) {
    const expr =
      grid.kind === 'drums'
        ? compileDrumBar(grid.drumLanes, b, res)
        : compileMelodicBar(grid.notes, b, res.stepsPerBar);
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

export type GridLayer = {
  mini: string;
  velocity: number;
  /** Loudness per step as mini-notation, in place of `velocity`. */
  velocities?: string;
  note?: string;
  clip?: boolean;
  /** The track's drum bank does not apply to these sounds. */
  noBank?: boolean;
  /** Calls for the lanes' own sample start, end and cut group. */
  sample?: string;
};

/** Only finite numbers reach the code: a Project file can come from anyone. */
function laneSample(lane: DrumLane): string {
  const call = (name: string, v: number | undefined) => (typeof v === 'number' && Number.isFinite(v) ? `.${name}(${Math.round(v * 1e5) / 1e5})` : '');
  return call('begin', lane.begin) + call('end', lane.end) + call('cut', lane.cut);
}

/** One bar of a lane with per-step pitch, length or loudness, as parallel token lists of identical shape. */
function tunedBar(lane: DrumLane, token: string, barIndex: number, res: Resolution) {
  const { stepsPerBar } = res;
  const start = barIndex * stepsPerBar;
  const hits = lane.steps.filter((s) => s >= start && s < start + stepsPerBar).sort((a, b) => a - b);
  const mini: string[] = [];
  const note: string[] = [];
  const velocity: string[] = [];
  const gain = Math.max(0, Math.min(1, lane.gain ?? 1));
  let cursor = start;
  for (let h = 0; h < hits.length; h++) {
    const step = hits[h];
    if (step < cursor) continue; // duplicate step
    const gap = rests(res, cursor - start, step - cursor);
    mini.push(...gap);
    note.push(...gap);
    velocity.push(...gap);
    const next = hits[h + 1] ?? start + stepsPerBar;
    const len = Math.max(1, Math.min(next - step, start + stepsPerBar - step, Math.round(stepLength(lane, step))));
    const chance = lane.chance?.[step];
    const drop = chance !== undefined && chance < 0.999 ? `?${Math.round((1 - Math.max(0, chance)) * 100) / 100}` : '';
    const at = lengthSuffix(res, step - start, len);
    mini.push(`${hitToken(lane, token, step)}${drop}${at}`);
    velocity.push(`${Math.round(gain * stepVelocity(lane, step) * 100) / 100}${at}`);
    const pitch = stepPitch(lane, step);
    note.push(`${pitch.includes(',') ? `[${pitch}]` : pitch}${at}`);
    cursor = step + len;
  }
  const tail = rests(res, cursor - start, start + stepsPerBar - cursor);
  mini.push(...tail);
  note.push(...tail);
  velocity.push(...tail);
  return { hit: hits.length > 0, mini: mini.join(' '), note: note.join(' '), velocity: velocity.join(' ') };
}

const hasStepVelocity = (lane: DrumLane) => lane.steps.some((s) => stepVelocity(lane, s) < 1);

function compileTunedLane(grid: ClipGrid, lane: DrumLane): GridLayer | null {
  const token = laneToken(lane.sound);
  if (!token || lane.muted || grid.kind !== 'drums') return null;
  const res = gridResolution(grid);
  const barCount = grid.bars === 4 ? 4 : grid.bars === 2 ? 2 : 1;
  const bars = Array.from({ length: barCount }, (_, b) => tunedBar(lane, token, b, res));
  if (!bars.some((b) => b.hit)) return null;
  const wrap = (pick: (b: (typeof bars)[number]) => string) =>
    barCount === 1 ? pick(bars[0]) : `<${bars.map((b) => (b.hit ? `[${pick(b)}]` : '~')).join(' ')}>`;
  return {
    mini: wrap((b) => b.mini),
    ...(isTunedLane(lane) ? { note: wrap((b) => b.note) } : {}),
    // With step loudness the lane's volume is part of each step's value
    ...(hasStepVelocity(lane) ? { velocity: 1, velocities: wrap((b) => b.velocity) } : { velocity: Math.round(Math.max(0, Math.min(1, lane.gain ?? 1)) * 100) / 100 }),
    clip: Object.values(lane.length ?? {}).some((l) => l !== 1),
    ...(laneUsesBank(lane) ? {} : { noBank: true }),
    ...(laneSample(lane) ? { sample: laneSample(lane) } : {}),
  };
}

/**
 * The grid split into layers that each share one velocity and either all use the drum bank or not, so lane volumes and note velocities
 * reach Strudel as `.velocity()` (the mixer's trailing `.gain()` would overwrite a gain).
 * Tuned drum lanes (per-step pitch/length) get their own `s().note()` layer after the grouped ones.
 */
export function compileGridLayers(grid: ClipGrid): GridLayer[] {
  const groups = new Map<string, { velocity: number; noBank: boolean; sample: string; grid: ClipGrid }>();
  const group = (v: number | undefined, noBank = false, sample = '') => {
    const velocity = Math.round(Math.max(0, Math.min(1, v ?? 1)) * 100) / 100;
    const key = `${velocity}:${noBank}:${sample}`;
    if (!groups.has(key)) groups.set(key, { velocity, noBank, sample, grid: { ...grid, drumLanes: [], notes: [] } });
    return groups.get(key)!.grid;
  };
  const tuned: DrumLane[] = [];
  if (grid.kind === 'drums') {
    for (const lane of grid.drumLanes) {
      if (isTunedLane(lane) || hasStepVelocity(lane)) tuned.push(lane);
      else group(lane.gain, !laneUsesBank(lane), laneSample(lane)).drumLanes.push(lane);
    }
  } else for (const note of grid.notes) group(note.velocity).notes.push(note);
  const plain: GridLayer[] = [...groups.values()]
    .map(({ velocity, noBank, sample, grid: g }) => ({ mini: compileGridToMini(g), velocity, ...(noBank ? { noBank } : {}), ...(sample ? { sample } : {}) }))
    .filter((l) => l.mini);
  const tunedLayers = tuned.map((l) => compileTunedLane(grid, l)).filter((l): l is GridLayer => !!l);
  return [...plain, ...tunedLayers];
}
