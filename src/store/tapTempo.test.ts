import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearHistory, undo, useHistoryStore } from './history';
import { tapTempo } from './tapTempo';
import { useProjectStore } from './useProjectStore';

const s = () => useProjectStore.getState();

describe('tap tempo', () => {
  beforeEach(() => {
    vi.useRealTimers();
    s().setBpm(120);
    clearHistory();
  });

  it('follows the taps, starts over after a pause, stays in range and undoes a run in one go', () => {
    tapTempo(0);
    expect(s().project.bpm).toBe(120);
    // 600 ms apart is 100 BPM, then faster; the steps are further apart than undo merges on its own
    vi.useFakeTimers({ now: Date.now() });
    for (const at of [600, 1200, 1700, 2200]) {
      vi.advanceTimersByTime(1000);
      tapTempo(at);
    }
    expect(s().project.bpm).toBe(109);
    undo();
    expect(s().project.bpm).toBe(120);
    expect(useHistoryStore.getState().canUndo).toBe(false);

    tapTempo(10_000);
    expect(s().project.bpm).toBe(120);
    tapTempo(10_100);
    expect(s().project.bpm).toBe(240);
  });

  it('keeps an edit made between two taps as its own undo step', () => {
    tapTempo(20_000);
    tapTempo(20_600);
    s().setTimeSignature('3/4');
    tapTempo(21_100);
    undo();
    expect(s().project.bpm).toBe(100);
    expect(s().project.beatsPerCycle).toBe(3);
  });
});
