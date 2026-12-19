import { describe, expect, it } from 'vitest';
import { clonePreset } from './presets';
import { FACTORY_CHAINS, chainPresetFrom, instantiateChain, modulePresetFrom, parseUserPresets } from './userPresets';

describe('user presets', () => {
  const track = clonePreset('midnight-electro').tracks[1];

  it('round-trips module and chain presets through JSON', () => {
    const list = [modulePresetFrom(track.nodes[0], 'Mod'), chainPresetFrom(track, 'Chain')];
    expect(parseUserPresets(JSON.stringify(list))).toEqual(list);
  });

  it('drops malformed or unknown entries instead of throwing', () => {
    expect(parseUserPresets('not json')).toEqual([]);
    expect(parseUserPresets('{"a":1}')).toEqual([]);
    const bad = [
      { id: 'x', kind: 'module', name: 'n', node: { type: 'nope', params: {} } },
      { id: 'y', kind: 'chain', name: 'n', nodes: [{ id: 1 }], edges: [] },
      { id: 'z', kind: 'other', name: 'n' },
    ];
    expect(parseUserPresets(JSON.stringify(bad))).toEqual([]);
  });

  it('instantiates a chain with fresh ids and remapped cables', () => {
    let i = 0;
    const { nodes, edges } = instantiateChain(track, (p) => `${p}${++i}`);
    const ids = new Set(nodes.map((n) => n.id));
    expect(nodes).toHaveLength(track.nodes.length);
    expect(nodes.some((n) => track.nodes.some((o) => o.id === n.id))).toBe(false);
    expect(edges).toHaveLength(track.edges.length);
    for (const e of edges) expect(ids.has(e.source) && ids.has(e.target)).toBe(true);
    expect(nodes.map((n) => n.params)).toEqual(track.nodes.map((n) => n.params));
  });

  it('exposes every demo track as a factory chain', () => {
    expect(FACTORY_CHAINS.length).toBeGreaterThan(5);
    expect(new Set(FACTORY_CHAINS.map((c) => c.id)).size).toBe(FACTORY_CHAINS.length);
  });
});
