import React from 'react';
import { firstSound, updateLane } from '../../compiler/lane';
import { useProjectStore } from '../../store/useProjectStore';
import type { DrumLane, Track } from '../../types/project';
import { PianoRoll } from './PianoRoll';
import { useLaneNotes } from './useLaneNotes';
import type { GhostNote } from './rollMath';

interface LanePianoRollProps {
  track: Track;
  clipId: string;
  lane: DrumLane;
  stepsPerBar: 8 | 16;
  bars: number;
  activeBar: number;
  activeStep: number | null;
  ghosts?: GhostNote[];
}

/**
 * Piano roll over one drum lane. The lane edit session keeps the notes (in 16 roll steps per bar)
 * and their ids; this component only wires it to the store and the roll.
 */
export const LanePianoRoll: React.FC<LanePianoRollProps> = ({ track, clipId, lane, stepsPerBar, bars, activeBar, activeStep, ghosts }) => {
  const updateClipGrid = useProjectStore((s) => s.updateClipGrid);
  const { notes, onChangeNotes, poly, toRollStep } = useLaneNotes(lane, stepsPerBar, (next) =>
    updateClipGrid(track.id, clipId, (g) => updateLane(g, next.id, () => next)),
  );

  return (
    <PianoRoll
      key={lane.id}
      track={track}
      notes={notes}
      onChangeNotes={onChangeNotes}
      activeBar={activeBar}
      bars={bars}
      activeStep={toRollStep(activeStep)}
      ghosts={ghosts}
      showVelocity={false}
      allowChords={poly}
      auditionSound={{
        // A random-choice lane ("hh|oh") previews its first alternative
        token: firstSound(lane.sound),
        bank: track.nodes.find((n) => n.type === 'drumPattern')?.params.bank,
      }}
      defaultOctave={1}
    />
  );
};
