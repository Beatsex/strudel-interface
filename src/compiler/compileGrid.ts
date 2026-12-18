import type { ClipGrid, DrumLane, MelodicNote } from '../types/project';

function compileDrumLaneBar(lane: DrumLane, barIndex: number, stepsPerBar: number): string | null {
  const token = lane.sound.trim();
  if (!token) return null;

  const startStep = barIndex * stepsPerBar;
  const activeSet = new Set(lane.steps);
  let hasHit = false;
  const cells: string[] = [];

  for (let i = 0; i < stepsPerBar; i++) {
    if (activeSet.has(startStep + i)) {
      hasHit = true;
      cells.push(token);
    } else {
      cells.push('~');
    }
  }

  return hasHit ? cells.join(' ') : null;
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

  // Greedy packing into non-overlapping voice layers so simultaneous notes of mixed lengths sustain accurately
  const layers: Array<Array<{ pitch: string; step: number; length: number }>> = [];
  const layerEndStep: number[] = [];

  for (const note of barNotes) {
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
