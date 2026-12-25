import React from 'react';
import { noteMidi } from '../../compiler/clipPreview';
import { tr } from '../../i18n';
import type { ClipGrid, DrumLane } from '../../types/project';

// Plain names for the sounds a new Grid has; other sounds keep their own name
const SOUND_NAMES: Record<string, string> = {
  sbd: 'Kick',
  bd: 'Kick',
  sd: 'Snare',
  cp: 'Clap',
  hh: 'Hi-hat',
  oh: 'Open hat',
};

const laneName = (lane: DrumLane) => (SOUND_NAMES[lane.sound] ? tr(SOUND_NAMES[lane.sound]) : lane.sound);

/** True if there is anything to draw: a hit for a drum Grid, a note for a melodic one. */
export const hasPreview = (grid: ClipGrid) =>
  grid.kind === 'drums' ? grid.drumLanes.some((l) => l.steps.length > 0) : grid.notes.length > 0;

/** The first bar with something in it: `<~ c4>` is silent in bar 1. */
export function previewBar(grid: ClipGrid): number {
  const stepsPerBar = grid.kind === 'melodic' ? 16 : grid.stepsPerBar;
  const steps = grid.kind === 'melodic' ? grid.notes.map((n) => n.step) : grid.drumLanes.flatMap((l) => l.steps);
  return steps.length ? Math.floor(Math.min(...steps) / stepsPerBar) : 0;
}

/** Read-only picture of one bar of the Grid a Clip would turn into. */
export const ClipPreview: React.FC<{ grid: ClipGrid; color: string }> = ({ grid, color }) => {
  const stepsPerBar = grid.kind === 'melodic' ? 16 : grid.stepsPerBar;
  const bar = previewBar(grid);
  const first = bar * stepsPerBar;
  const notes = grid.notes
    .filter((n) => n.step >= first && n.step < first + stepsPerBar)
    .flatMap((n) => {
      const midi = noteMidi(n.pitch);
      return midi === null ? [] : [{ ...n, step: n.step - first, midi }];
    });
  const top = Math.max(...notes.map((n) => n.midi));
  const rows = top - Math.min(...notes.map((n) => n.midi)) + 1;

  return (
    <div data-clip-preview className="w-full max-w-3xl flex flex-col gap-1">
      <div className="text-[11px] text-zinc-400 text-left">{tr('Bar {0} of {1}', bar + 1, grid.bars)}</div>
      {grid.kind === 'drums' ? (
        grid.drumLanes
          .filter((l) => l.steps.length > 0)
          .map((lane) => (
            <div key={lane.id} className="flex items-center gap-2 h-6">
              <div className="w-24 shrink-0 truncate text-right text-[10px] font-medium text-zinc-400">{laneName(lane)}</div>
              <div className={`flex-1 min-w-0 h-full flex ${stepsPerBar > 32 ? 'gap-px' : 'gap-0.5'}`}>
                {Array.from({ length: stepsPerBar }, (_, step) => (
                  <div
                    key={step}
                    data-on={lane.steps.includes(first + step) || undefined}
                    className={`flex-1 rounded-sm ${lane.steps.includes(first + step) ? 'opacity-75' : 'bg-white/5'}`}
                    style={lane.steps.includes(first + step) ? { backgroundColor: color } : undefined}
                  />
                ))}
              </div>
            </div>
          ))
      ) : (
        <div className="relative h-32 rounded-sm bg-white/5">
          {notes.map((note) => (
            <div
              key={note.id}
              data-on
              className="absolute rounded-sm opacity-75 min-h-1"
              style={{
                left: `${(note.step / 16) * 100}%`,
                width: `calc(${(Math.min(note.length, 16 - note.step) / 16) * 100}% - 1px)`,
                top: `${((top - note.midi) / rows) * 100}%`,
                height: `${100 / rows}%`,
                backgroundColor: color,
              }}
            />
          ))}
        </div>
      )}
    </div>
  );
};
