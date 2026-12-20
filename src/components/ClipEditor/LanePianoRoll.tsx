import React, { useEffect, useRef, useState } from 'react';
import {
  firstSound,
  hasStepCollision,
  isPolyLane,
  laneNeedsResync,
  laneToNotes,
  notesToLane,
  scaleNotes,
  syncChordLengths,
} from '../../compiler/lane';
import { useProjectStore } from '../../store/useProjectStore';
import type { DrumLane, MelodicNote, Track } from '../../types/project';
import { PianoRoll } from './PianoRoll';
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
 * Piano roll over one drum lane. Notes live locally so their ids survive edits that change a step.
 * The roll is always 16 steps per bar; local notes are in roll steps, the lane in grid steps.
 */
export const LanePianoRoll: React.FC<LanePianoRollProps> = ({ track, clipId, lane, stepsPerBar, bars, activeBar, activeStep, ghosts }) => {
  const factor = 16 / stepsPerBar;
  const poly = isPolyLane(lane);
  const toRoll = (l: DrumLane) => (factor === 1 ? laneToNotes(l) : scaleNotes(laneToNotes(l), factor));
  const toGrid = (n: MelodicNote[]) => (factor === 1 ? n : scaleNotes(n, 1 / factor));
  const updateClipGrid = useProjectStore((s) => s.updateClipGrid);
  const [notes, setNotes] = useState<MelodicNote[]>(() => toRoll(lane));
  const notesRef = useRef(notes);
  // External change (undo, step sequencer): adopt the store's lane
  if (laneNeedsResync(lane, toGrid(notes))) {
    const fresh = toRoll(lane);
    notesRef.current = fresh;
    setNotes(fresh);
  }

  // Collapse same-step duplicates (and snap) only once a gesture ends: mid-drag, passing over a hit must not kill the drag
  useEffect(() => {
    const onUp = () => {
      const local = notesRef.current;
      // On 8-step grids a gesture can leave a note between grid steps; snap it to what the lane plays
      const offGrid = local.some((n) => n.step % factor !== 0 || n.length % factor !== 0);
      if (!hasStepCollision(toGrid(local), poly) && !offGrid) return;
      // Read the store, not props: the release may have just written to it
      const stored = useProjectStore
        .getState()
        .project.tracks.find((t) => t.id === track.id)
        ?.clips.find((c) => c.id === clipId)
        ?.grid?.drumLanes.find((l) => l.id === lane.id);
      if (!stored) return;
      const fresh = toRoll(stored);
      notesRef.current = fresh;
      setNotes(fresh);
    };
    window.addEventListener('pointerup', onUp);
    return () => window.removeEventListener('pointerup', onUp);
  }, [track.id, clipId, lane.id, factor, poly]);

  const onChangeNotes = (fn: (notes: MelodicNote[]) => MelodicNote[]) => {
    const prev = notesRef.current;
    // A chord has one length: resizing one tone resizes them all
    const next = poly ? syncChordLengths(prev, fn(prev)) : fn(prev);
    notesRef.current = next;
    setNotes(next);
    updateClipGrid(track.id, clipId, (g) => ({
      ...g,
      drumLanes: g.drumLanes.map((l) => (l.id === lane.id ? notesToLane(l, toGrid(next)) : l)),
    }));
  };

  return (
    <PianoRoll
      key={lane.id}
      track={track}
      notes={notes}
      onChangeNotes={onChangeNotes}
      activeBar={activeBar}
      bars={bars}
      activeStep={activeStep === null ? null : activeStep * factor}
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
