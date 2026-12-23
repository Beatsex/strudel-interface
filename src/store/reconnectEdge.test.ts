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

describe('addNode', () => {
  it('plugs the first source of an empty patch into Track Out, and effects in between', () => {
    useProjectStore.getState().loadPreset('midnight-electro');
    const track = () => useProjectStore.getState().project.tracks[1];
    for (const n of track().nodes) useProjectStore.getState().deleteNode(track().id, n.id);
    useProjectStore.getState().addNode(track().id, 'notePattern');
    useProjectStore.getState().addNode(track().id, 'wobble');
    const type = (id: string) => track().nodes.find((n) => n.id === id)!.type;
    expect(track().edges.map((e) => `${type(e.source)}>${type(e.target)}`)).toEqual(['notePattern>wobble', 'wobble>trackOut']);
  });
});
