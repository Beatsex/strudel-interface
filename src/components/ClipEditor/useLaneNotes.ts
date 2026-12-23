import { useCallback, useEffect, useReducer, useRef } from 'react';
import { createLaneSession, type LaneSession } from '../../compiler/laneSession';
import type { Resolution } from '../../compiler/resolution';
import type { DrumLane, MelodicNote } from '../../types/project';

/**
 * React adapter over a lane edit session: pass the store's lane on every render and a write callback.
 * The session adopts the lane during render (idempotent, so StrictMode's double render is harmless)
 * and settles its notes when any pointer gesture ends.
 */
export function useLaneNotes(lane: DrumLane, resolution: Resolution, onChangeLane: (lane: DrumLane) => void) {
  const sessionRef = useRef<LaneSession | null>(null);
  if (!sessionRef.current) sessionRef.current = createLaneSession(lane, resolution);
  const session = sessionRef.current;
  session.adopt(lane, resolution);

  const [, rerender] = useReducer((n: number) => n + 1, 0);
  const write = useRef(onChangeLane);
  write.current = onChangeLane;

  useEffect(() => {
    const onUp = () => {
      if (session.settle()) rerender();
    };
    window.addEventListener('pointerup', onUp);
    return () => window.removeEventListener('pointerup', onUp);
  }, [session]);

  const onChangeNotes = useCallback(
    (fn: (notes: MelodicNote[]) => MelodicNote[]) => {
      write.current(session.edit(fn));
      rerender();
    },
    [session],
  );

  return { notes: session.notes, onChangeNotes, poly: session.poly, toRollStep: session.toRollStep };
}
