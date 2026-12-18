import { useEffect, useState } from 'react';
import { strudelEngine } from './strudelEngine';

/**
 * Subscribe a single leaf UI indicator (e.g. a node LED or Track Out peak meter)
 * to a track's live level & trigger activity without triggering parent React Flow re-renders.
 */
export function useTrackTelemetry(trackId: string): { level: number; activity: number } {
  const [state, setState] = useState({ level: 0, activity: 0 });

  useEffect(() => {
    let lastLevel = -1;
    let lastActivity = -1;
    return strudelEngine.subscribeTelemetry((frame) => {
      const nextLevel = Math.round((frame.trackLevels[trackId] ?? 0) * 100) / 100;
      const nextActivity = Math.round((frame.trackActivity[trackId] ?? 0) * 20) / 20;
      if (nextLevel !== lastLevel || nextActivity !== lastActivity) {
        lastLevel = nextLevel;
        lastActivity = nextActivity;
        setState({ level: nextLevel, activity: nextActivity });
      }
    });
  }, [trackId]);

  return state;
}
