import React, { useRef, useState } from 'react';
import { laneNeedsResync, laneToNotes, notesToLane } from '../../compiler/laneNotes';
import { useProjectStore } from '../../store/useProjectStore';
import type { DrumLane, MelodicNote, Track } from '../../types/project';
import { PianoRoll } from './PianoRoll';

interface LanePianoRollProps {
  track: Track;
  clipId: string;
  lane: DrumLane;
  activeBar: number;
  activeStep: number | null;
}

/** Piano roll over one drum lane. Notes live locally so their ids survive edits that change a step. */
export const LanePianoRoll: React.FC<LanePianoRollProps> = ({ track, clipId, lane, activeBar, activeStep }) => {
  const updateClipGrid = useProjectStore((s) => s.updateClipGrid);
  const [notes, setNotes] = useState<MelodicNote[]>(() => laneToNotes(lane));
  const notesRef = useRef(notes);
  // External change (undo, step sequencer): adopt the store's lane
  if (laneNeedsResync(lane, notes)) {
    const fresh = laneToNotes(lane);
    notesRef.current = fresh;
    setNotes(fresh);
  }

  const onChangeNotes = (fn: (notes: MelodicNote[]) => MelodicNote[]) => {
    const next = fn(notesRef.current);
    notesRef.current = next;
    setNotes(next);
    updateClipGrid(track.id, clipId, (g) => ({
      ...g,
      drumLanes: g.drumLanes.map((l) => (l.id === lane.id ? notesToLane(l, next) : l)),
    }));
  };

  return (
    <PianoRoll
      key={lane.id}
      track={track}
      notes={notes}
      onChangeNotes={onChangeNotes}
      activeBar={activeBar}
      activeStep={activeStep}
      showVelocity={false}
      defaultOctave={1}
    />
  );
};
