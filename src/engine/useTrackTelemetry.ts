import { useEffect, useState } from 'react';
import { SILENT_LEVEL, type TrackLevel } from './meterMath';
import { strudelEngine } from './strudelEngine';

/** A track's trigger activity (1 on a hit, fading to 0), re-rendering only the leaf that shows it. */
export function useTrackActivity(trackId: string): number {
  const [activity, setActivity] = useState(0);
  useEffect(
    () => strudelEngine.subscribeTelemetry((frame) => setActivity(Math.round((frame.trackActivity[trackId] ?? 0) * 20) / 20)),
    [trackId],
  );
  return activity;
}

/** A track's output level in dBFS, rounded to 0.1 dB. */
export function useTrackLevel(trackId: string): TrackLevel {
  const [level, setLevel] = useState(SILENT_LEVEL);
  useEffect(
    () =>
      strudelEngine.subscribeTelemetry((frame) => {
        const now = frame.trackLevels[trackId] ?? SILENT_LEVEL;
        const round = (db: number) => Math.round(db * 10) / 10;
        const next = { l: round(now.l), r: round(now.r), peak: round(now.peak) };
        setLevel((prev) => (prev.l === next.l && prev.r === next.r && prev.peak === next.peak ? prev : next));
      }),
    [trackId],
  );
  return level;
}
