import { describe, expect, it } from 'vitest';
import { useProjectStore } from './useProjectStore';

describe('reconnectEdge', () => {
  it('moves a cable to new ends, or drops it when the new ends are invalid', () => {
    const store = useProjectStore.getState();
    store.loadPreset('midnight-electro');
    const track = useProjectStore.getState().project.tracks[1];
    const [first, second] = track.edges;
    const outId = track.nodes.find((n) => n.type === 'trackOut')!.id;

    // first cable now goes straight from its source to Track Out
    useProjectStore.getState().reconnectEdge(track.id, first.id, first.source, outId);
    let edges = useProjectStore.getState().project.tracks[1].edges;
    expect(edges.some((e) => e.id === first.id)).toBe(false);
    expect(edges.some((e) => e.source === first.source && e.target === outId)).toBe(true);

    // a self-loop is invalid: the cable is removed instead
    useProjectStore.getState().reconnectEdge(track.id, second.id, second.source, second.source);
    edges = useProjectStore.getState().project.tracks[1].edges;
    expect(edges.some((e) => e.id === second.id)).toBe(false);
  });
});
