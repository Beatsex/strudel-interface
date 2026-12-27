import { describe, expect, it, vi } from 'vitest';

vi.mock('../engine/strudelEngine', () => ({
  strudelEngine: { position: () => 0, seek: vi.fn(), setLoopLength: vi.fn(), hotSwap: vi.fn(async () => {}) },
}));

import { strudelEngine } from '../engine/strudelEngine';
import { clearHistory, redo, undo, useHistoryStore } from './history';
import { jumpToSection } from './sections';
import { useProjectStore } from './useProjectStore';

vi.stubGlobal('window', new EventTarget());

describe('jumping to a Section outside the loop', () => {
  it('switches the loop off without an undo step, and keeps Redo', async () => {
    const store = useProjectStore.getState();
    store.loadPreset('midnight-electro');
    clearHistory();
    store.setBpm(100);
    undo();
    await jumpToSection({ id: 's', name: 'Chorus', startBar: 12 });
    expect(useProjectStore.getState().project.loopEnabled).toBe(false);
    expect(useHistoryStore.getState()).toEqual({ canUndo: false, canRedo: true });
    expect(strudelEngine.seek).toHaveBeenLastCalledWith(12);
    redo();
    expect(useProjectStore.getState().project.bpm).toBe(100);
  });
});
