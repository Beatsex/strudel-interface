import { NODE_TEMPLATES, type PatchEdge, type PatchNode } from '../types/project';

/** Edges after wiring source → target, or null if that cable is invalid or already there. Single-input modules lose their old input. */
export function withConnection(
  nodes: PatchNode[],
  edges: PatchEdge[],
  source: string,
  target: string,
  makeId: (prefix: string) => string,
): PatchEdge[] | null {
  if (source === target) return null;
  const targetNode = nodes.find((n) => n.id === target);
  if (!targetNode || !nodes.some((n) => n.id === source)) return null;
  if (edges.some((e) => e.source === source && e.target === target)) return null;
  // Nothing feeds an LFO, and its cable joins the one that carries the sound instead of taking its place
  if (isModulator(targetNode)) return null;
  const modulates = isModulator(nodes.find((n) => n.id === source)!);
  const kept = modulates || takesSeveralInputs(targetNode) ? edges : edges.filter((e) => e.target !== target || !carriesSound(nodes, e));
  return [...kept, { id: makeId('e'), source, target }];
}

/** LFO and Mod Envelope: their cables move a knob and carry no sound. */
export const isModulator = (node: Pick<PatchNode, 'type'>): boolean => NODE_TEMPLATES[node.type].category === 'mod';

export const carriesSound = (nodes: PatchNode[], edge: PatchEdge): boolean => !nodes.some((n) => n.id === edge.source && isModulator(n));

/** Whether a cable from an LFO or Mod Envelope reaches this module, so its code depends on every value. */
export const isModulated = (nodes: PatchNode[], edges: PatchEdge[], id: string): boolean => edges.some((e) => e.target === id && !carriesSound(nodes, e));

export const takesSeveralInputs = (node: PatchNode): boolean =>
  Boolean(NODE_TEMPLATES[node.type].multiInput) || node.type === 'trackOut';
