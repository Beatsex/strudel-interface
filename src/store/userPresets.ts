import type { PatchEdge, PatchNode, Track, TrackMixer } from '../types/project';
import { NODE_TEMPLATES } from '../types/project';
import { PRESET_PROJECTS } from './presets';

/** A single module: its type, label and knob settings (position is chosen on insert). */
export interface ModulePreset {
  id: string;
  kind: 'module';
  name: string;
  node: Pick<PatchNode, 'type' | 'label' | 'params' | 'bypassed'>;
}

/** A whole track chain: every module and cable of a track, plus its mixer strip. */
export interface ChainPreset {
  id: string;
  kind: 'chain';
  name: string;
  color?: string;
  mixer?: TrackMixer;
  nodes: PatchNode[];
  edges: PatchEdge[];
}

export type UserPreset = ModulePreset | ChainPreset;

const STORAGE_KEY = 'patchcycle.userPresets.v1';

const isNode = (n: unknown): n is PatchNode =>
  !!n &&
  typeof n === 'object' &&
  typeof (n as PatchNode).id === 'string' &&
  (n as PatchNode).type in NODE_TEMPLATES &&
  typeof (n as PatchNode).params === 'object' &&
  typeof (n as PatchNode).position?.x === 'number';

const isEdge = (e: unknown): e is PatchEdge =>
  !!e && typeof e === 'object' && typeof (e as PatchEdge).source === 'string' && typeof (e as PatchEdge).target === 'string';

/** Drops anything malformed: localStorage is user-editable and may hold presets from older builds. */
export function parseUserPresets(raw: string | null): UserPreset[] {
  if (!raw) return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.filter((p): p is UserPreset => {
    if (!p || typeof p !== 'object' || typeof p.id !== 'string' || typeof p.name !== 'string') return false;
    if (p.kind === 'module') return p.node && p.node.type in NODE_TEMPLATES && typeof p.node.params === 'object';
    if (p.kind === 'chain') return Array.isArray(p.nodes) && p.nodes.every(isNode) && Array.isArray(p.edges) && p.edges.every(isEdge);
    return false;
  });
}

export function loadUserPresets(): UserPreset[] {
  try {
    return parseUserPresets(localStorage.getItem(STORAGE_KEY));
  } catch {
    return [];
  }
}

/** Returns false when storage is full or blocked, so the UI can say the save failed. */
export function saveUserPresets(list: UserPreset[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

const presetId = () => `up_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;

export function modulePresetFrom(node: PatchNode, name: string): ModulePreset {
  const { type, label, params, bypassed } = structuredClone(node);
  return { id: presetId(), kind: 'module', name, node: { type, label, params, bypassed } };
}

export function chainPresetFrom(track: Track, name: string): ChainPreset {
  const { nodes, edges, mixer, color } = structuredClone(track);
  return { id: presetId(), kind: 'chain', name, color, mixer, nodes, edges };
}

/** Copies a chain with fresh node/edge ids so it can live beside the original. */
export function instantiateChain(
  chain: Pick<ChainPreset, 'nodes' | 'edges'>,
  makeId: (prefix: string) => string,
): { nodes: PatchNode[]; edges: PatchEdge[] } {
  const idMap = new Map(chain.nodes.map((n) => [n.id, makeId('n')]));
  const nodes = structuredClone(chain.nodes).map((n) => ({ ...n, id: idMap.get(n.id)! }));
  const edges = chain.edges
    .filter((e) => idMap.has(e.source) && idMap.has(e.target))
    .map((e) => ({ id: makeId('e'), source: idMap.get(e.source)!, target: idMap.get(e.target)!, ...(e.param ? { param: e.param } : {}) }));
  return { nodes, edges };
}

/** Read-only chains taken from every track of the built-in demo projects. */
export const FACTORY_CHAINS: ChainPreset[] = PRESET_PROJECTS.flatMap((p) =>
  p.tracks.map((t) => ({ ...chainPresetFrom(t, t.name), id: `factory_${p.id}_${t.id}` })),
);
