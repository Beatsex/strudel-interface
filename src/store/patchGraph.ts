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
  const kept = takesSeveralInputs(targetNode) ? edges : edges.filter((e) => e.target !== target);
  return [...kept, { id: makeId('e'), source, target }];
}

export const takesSeveralInputs = (node: PatchNode): boolean =>
  Boolean(NODE_TEMPLATES[node.type].multiInput) || node.type === 'trackOut';
