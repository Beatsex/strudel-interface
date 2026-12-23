import React from 'react';
import { firstSound, laneUsesBank, updateLane } from '../../compiler/lane';
import { rollSteps } from '../../compiler/laneSession';
import type { Resolution } from '../../compiler/resolution';
import { useProjectStore } from '../../store/useProjectStore';
import type { DrumLane, Track } from '../../types/project';
import { PianoRoll } from './PianoRoll';
import { useLaneNotes } from './useLaneNotes';
import type { GhostNote } from './rollMath';

interface LanePianoRollProps {
  track: Track;
  clipId: string;
  lane: DrumLane;
  resolution: Resolution;
  bars: number;
  activeBar: number;
  activeStep: number | null;
  ghosts?: GhostNote[];
}

/**
 * Piano roll over one drum lane. The lane edit session keeps the notes (in roll steps)
 * and their ids; this component only wires it to the store and the roll.
 */
export const LanePianoRoll: React.FC<LanePianoRollProps> = ({ track, clipId, lane, resolution, bars, activeBar, activeStep, ghosts }) => {
  const updateClipGrid = useProjectStore((s) => s.updateClipGrid);
  const { notes, onChangeNotes, poly, toRollStep } = useLaneNotes(lane, resolution, (next) =>
    updateClipGrid(track.id, clipId, (g) => updateLane(g, next.id, () => next)),
  );

  const steps = rollSteps(resolution);

  return (
    <PianoRoll
      key={`${lane.id}:${steps}`}
      steps={steps}
      snappable={false}
      track={track}
      notes={notes}
      onChangeNotes={onChangeNotes}
      activeBar={activeBar}
      bars={bars}
      activeStep={toRollStep(activeStep)}
      // Ghosts come in 16ths; the uneven last step of a dotted bar has no place for them
      ghosts={resolution.dotted ? undefined : ghosts?.map((g) => ({ ...g, step: (g.step * steps) / 16, length: (g.length * steps) / 16 }))}
      showVelocity={false}
      allowChords={poly}
      auditionSound={{
        // A random-choice lane ("hh|oh") previews its first alternative
        token: firstSound(lane.sound),
        bank: laneUsesBank(lane)
          ? (track.nodes.find((n) => n.id === lane.source) ?? track.nodes.find((n) => n.type === 'drumPattern'))?.params.bank
          : undefined,
      }}
      defaultOctave={1}
    />
  );
};
