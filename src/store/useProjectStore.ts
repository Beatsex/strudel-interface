import { create } from 'zustand';
import { liveParams } from '../engine/liveParams';
import {
  createDefaultGrid,
  detectTrackGridKind,
  NODE_TEMPLATES,
  TRACK_COLORS,
  type ClipGrid,
  type CustomSampleSource,
  type NodeParamValues,
  type PatchEdge,
  type PatchNode,
  type PatchNodeType,
  type ProjectDocument,
  type TimelineClip,
  type TrackOutput,
  type Track,
  type TrackMixer,
} from '../types/project';
import { extractClipSourcePattern, isLosslessGrid, seedGridFromPattern } from '../compiler/seedGrid';
import { clonePreset, emptyProject } from './presets';
import { instantiateChain, type ChainPreset } from './userPresets';

let uidCounter = 1;
function makeId(prefix: string): string {
  uidCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${uidCounter}`;
}

interface ProjectStoreState {
  project: ProjectDocument;
  selectedTrackId: string;
  selectedClipId: string | null;
  showCodeInspector: boolean;
  showMixer: boolean;
  bottomTab: 'patch' | 'clip' | 'live';
  /** Incremented ONLY on structural changes (edges, node add/remove, text/clip/grid edits) that require Strudel re-eval. */
  structureVersion: number;

  // Project / transport
  loadPreset: (presetId: string) => void;
  newEmptyProject: () => void;
  importProject: (doc: ProjectDocument) => void;
  setBpm: (bpm: number) => void;
  setLoopRange: (start: number, end: number) => void;
  toggleLoop: () => void;
  addCustomSample: (sample: Omit<Extract<CustomSampleSource, { kind: 'url' }>, 'id'> | Omit<Extract<CustomSampleSource, { kind: 'file' }>, 'id'>) => void;
  removeCustomSample: (sampleId: string) => void;

  // UI selection & panels
  selectTrack: (trackId: string) => void;
  selectClip: (trackId: string, clipId: string | null) => void;
  openClipEditor: (trackId: string, clipId: string) => void;
  toggleCodeInspector: () => void;
  toggleMixer: () => void;
  setBottomTab: (tab: 'patch' | 'clip' | 'live') => void;

  // Track CRUD & Mixer (mixer changes do NOT bump structureVersion — zero-reeval via ref()!)
  addTrack: (kind?: 'synth' | 'drums' | 'code') => void;
  deleteTrack: (trackId: string) => void;
  renameTrack: (trackId: string, name: string) => void;
  updateTrackMixer: (trackId: string, patch: Partial<TrackMixer>) => void;
  updateTrackOutput: (trackId: string, patch: Partial<TrackOutput>) => void;
  updateProjectOptions: (
    patch: Partial<Pick<ProjectDocument, 'multiChannelOrbits' | 'hydraCode' | 'exportVisuals'>>,
  ) => void;

  // Clip CRUD
  addClip: (trackId: string, startBar: number, lengthBars?: number) => void;
  updateClip: (trackId: string, clipId: string, patch: Partial<TimelineClip>) => void;
  updateClipGrid: (trackId: string, clipId: string, updater: (grid: ClipGrid) => ClipGrid) => void;
  deleteClip: (trackId: string, clipId: string) => void;
  duplicateClip: (trackId: string, clipId: string) => void;

  // Per-track Node Graph CRUD
  /** `preset` restores a saved module's label/params instead of the template defaults. */
  addNode: (
    trackId: string,
    type: PatchNodeType,
    position?: { x: number; y: number },
    preset?: Pick<PatchNode, 'label' | 'params' | 'bypassed'>,
  ) => void;
  deleteNode: (trackId: string, nodeId: string) => void;
  moveNode: (trackId: string, nodeId: string, position: { x: number; y: number }) => void;
  toggleNodeBypass: (trackId: string, nodeId: string) => void;
  updateNodeParam: (
    trackId: string,
    nodeId: string,
    patch: Partial<NodeParamValues>,
    isStructural: boolean,
  ) => void;
  connectNodes: (trackId: string, source: string, target: string) => void;
  deleteEdge: (trackId: string, edgeId: string) => void;
  /** Move an existing cable to new ends in one undo step; drops it if the new ends are invalid. */
  reconnectEdge: (trackId: string, edgeId: string, source: string, target: string) => void;

  // Preset browser
  addTrackFromChain: (chain: ChainPreset) => void;
}

const initialProject = clonePreset('midnight-electro');
liveParams.syncFromProject(initialProject);

/** Edges after wiring source → target, or null if that cable is invalid or already there. Single-input modules lose their old input. */
function withConnection(nodes: PatchNode[], edges: PatchEdge[], source: string, target: string): PatchEdge[] | null {
  if (source === target) return null;
  const targetNode = nodes.find((n) => n.id === target);
  if (!targetNode || !nodes.some((n) => n.id === source)) return null;
  if (edges.some((e) => e.source === source && e.target === target)) return null;
  const allowMulti = NODE_TEMPLATES[targetNode.type].multiInput || targetNode.type === 'trackOut';
  const kept = allowMulti ? edges : edges.filter((e) => e.target !== target);
  return [...kept, { id: makeId('e'), source, target }];
}

function openProject(state: ProjectStoreState, next: ProjectDocument) {
  liveParams.syncFromProject(next);
  return {
    project: next,
    selectedTrackId: next.tracks[0]?.id ?? '',
    selectedClipId: null,
    structureVersion: state.structureVersion + 1,
  };
}

export const useProjectStore = create<ProjectStoreState>((set) => ({
  project: initialProject,
  selectedTrackId: initialProject.tracks[0]?.id ?? '',
  selectedClipId: null,
  showCodeInspector: true,
  showMixer: true,
  bottomTab: 'patch',
  structureVersion: 1,

  loadPreset: (presetId) => set((state) => openProject(state, clonePreset(presetId))),
  newEmptyProject: () => set((state) => openProject(state, emptyProject())),

  importProject: (doc) =>
    set((state) => {
      // Strip stale local blob: entries from imported JSON; remote/manifest URLs remain valid
      const safeSamples = (doc.customSamples ?? []).filter(
        (s) => s && typeof s === 'object' && s.kind === 'url' && typeof s.url === 'string',
      );
      const nextDoc: ProjectDocument = { ...doc, customSamples: safeSamples };
      liveParams.syncFromProject(nextDoc);
      return {
        project: nextDoc,
        selectedTrackId: nextDoc.tracks[0]?.id ?? '',
        selectedClipId: null,
        structureVersion: state.structureVersion + 1,
      };
    }),

  addCustomSample: (sample) =>
    set((state) => {
      const existing = state.project.customSamples ?? [];
      if (sample.kind === 'url' && existing.some((s) => s.kind === 'url' && s.url === sample.url)) {
        return state;
      }
      const nextEntry = { ...sample, id: makeId('smp') } as CustomSampleSource;
      return {
        project: {
          ...state.project,
          customSamples: [...existing, nextEntry],
        },
        structureVersion: state.structureVersion + 1,
      };
    }),

  removeCustomSample: (sampleId) =>
    set((state) => {
      const existing = state.project.customSamples ?? [];
      const removed = existing.find((s) => s.id === sampleId);
      if (removed?.kind === 'file') {
        URL.revokeObjectURL(removed.blobUrl);
      }
      return {
        project: {
          ...state.project,
          customSamples: existing.filter((s) => s.id !== sampleId),
        },
        structureVersion: state.structureVersion + 1,
      };
    }),

  setBpm: (bpm) =>
    set((state) => ({
      project: { ...state.project, bpm: Math.max(30, Math.min(240, Math.round(bpm))) },
    })),

  setLoopRange: (start, end) =>
    set((state) => {
      const safeStart = Math.max(0, Math.min(state.project.totalBars - 1, Math.round(start)));
      const safeEnd = Math.max(safeStart + 1, Math.min(state.project.totalBars, Math.round(end)));
      return {
        project: { ...state.project, loopStart: safeStart, loopEnd: safeEnd },
        structureVersion: state.structureVersion + 1,
      };
    }),

  toggleLoop: () =>
    set((state) => ({
      project: { ...state.project, loopEnabled: !state.project.loopEnabled },
      structureVersion: state.structureVersion + 1,
    })),

  selectTrack: (trackId) => set({ selectedTrackId: trackId }),

  selectClip: (trackId, clipId) =>
    set({ selectedTrackId: trackId, selectedClipId: clipId }),

  openClipEditor: (trackId, clipId) =>
    set((state) => {
      const open = { selectedTrackId: trackId, selectedClipId: clipId, bottomTab: 'clip' as const };
      const track = state.project.tracks.find((t) => t.id === trackId);
      const clip = track?.clips.find((c) => c.id === clipId);
      if (!track || !clip || clip.mode === 'grid' || clip.mode === 'code') return open;
      const kind = detectTrackGridKind(track);
      const src = extractClipSourcePattern(track, clip, kind);
      if (!src) return open;
      const grid = seedGridFromPattern(src, kind);
      if (!isLosslessGrid(src, kind, grid, clip.lengthBars)) return open;
      return {
        ...open,
        project: {
          ...state.project,
          tracks: state.project.tracks.map((t) =>
            t.id === trackId
              ? { ...t, clips: t.clips.map((c) => (c.id === clipId ? { ...c, mode: 'grid' as const, grid } : c)) }
              : t,
          ),
        },
        structureVersion: state.structureVersion + 1,
      };
    }),

  toggleCodeInspector: () =>
    set((state) => ({ showCodeInspector: !state.showCodeInspector })),

  toggleMixer: () => set((state) => ({ showMixer: !state.showMixer })),

  setBottomTab: (tab) => set({ bottomTab: tab }),

  addTrack: (kind = 'synth') =>
    set((state) => {
      const nextIndex = state.project.tracks.length;
      const color = TRACK_COLORS[nextIndex % TRACK_COLORS.length];
      const maxOrbit = state.project.tracks.reduce((acc, t) => Math.max(acc, t.orbit), 0);
      const trackId = makeId('trk');
      const srcId = makeId('n_src');
      const fxId = makeId('n_fx');
      const outId = makeId('n_out');

      let nodes: PatchNode[];
      let edges: PatchEdge[];
      let name: string;

      if (kind === 'drums') {
        name = `Drums ${nextIndex + 1}`;
        nodes = [
          {
            id: srcId,
            type: 'drumPattern',
            label: 'Drum Pattern',
            position: { x: 60, y: 110 },
            params: { pattern: 'bd [~ bd] sd hh', bank: 'RolandTR808' },
          },
          {
            id: outId,
            type: 'trackOut',
            label: 'Track Out',
            position: { x: 420, y: 130 },
            params: {},
          },
        ];
        edges = [{ id: makeId('e'), source: srcId, target: outId }];
      } else if (kind === 'code') {
        name = `Code ${nextIndex + 1}`;
        nodes = [
          {
            id: srcId,
            type: 'rawCode',
            label: 'Raw Strudel',
            position: { x: 60, y: 100 },
            params: { code: 'note("c4 eb4 g4 bb4").s("triangle").fast(2)' },
          },
          {
            id: outId,
            type: 'trackOut',
            label: 'Track Out',
            position: { x: 460, y: 130 },
            params: {},
          },
        ];
        edges = [{ id: makeId('e'), source: srcId, target: outId }];
      } else {
        name = `Synth ${nextIndex + 1}`;
        nodes = [
          {
            id: srcId,
            type: 'notePattern',
            label: 'Note Pattern',
            position: { x: 50, y: 110 },
            params: { pattern: 'c3 eb3 g3 bb3', synth: 'sawtooth' },
          },
          {
            id: fxId,
            type: 'filter',
            label: 'Lowpass',
            position: { x: 340, y: 100 },
            params: { filterType: 'lpf', cutoff: 1400, resonance: 2.5, envDepth: 0 },
          },
          {
            id: outId,
            type: 'trackOut',
            label: 'Track Out',
            position: { x: 630, y: 130 },
            params: {},
          },
        ];
        edges = [
          { id: makeId('e'), source: srcId, target: fxId },
          { id: makeId('e'), source: fxId, target: outId },
        ];
      }

      const newTrack: Track = {
        id: trackId,
        name,
        color,
        orbit: maxOrbit + 1,
        mixer: { gain: 0.75, pan: 0.5, muted: false, solo: false },
        nodes,
        edges,
        clips: [
          {
            id: makeId('clip'),
            name: 'Clip 1',
            startBar: state.project.loopStart,
            lengthBars: Math.min(4, state.project.loopEnd - state.project.loopStart),
            mode: 'track',
            patternOverride: '',
            rawCode: '',
          },
        ],
      };

      const nextProject: ProjectDocument = {
        ...state.project,
        tracks: [...state.project.tracks, newTrack],
      };
      liveParams.syncFromProject(nextProject);

      return {
        project: nextProject,
        selectedTrackId: trackId,
        selectedClipId: newTrack.clips[0].id,
        structureVersion: state.structureVersion + 1,
      };
    }),

  deleteTrack: (trackId) =>
    set((state) => {
      if (state.project.tracks.length <= 1) return state;
      const tracks = state.project.tracks.filter((t) => t.id !== trackId);
      const nextProject = { ...state.project, tracks };
      liveParams.syncFromProject(nextProject);
      return {
        project: nextProject,
        selectedTrackId:
          state.selectedTrackId === trackId ? tracks[0]?.id ?? '' : state.selectedTrackId,
        selectedClipId: state.selectedTrackId === trackId ? null : state.selectedClipId,
        structureVersion: state.structureVersion + 1,
      };
    }),

  renameTrack: (trackId, name) =>
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((t) => (t.id === trackId ? { ...t, name } : t)),
      },
    })),

  updateTrackOutput: (trackId, patch) =>
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId ? { ...t, output: { target: 'audio', ...t.output, ...patch } } : t,
        ),
      },
      structureVersion: state.structureVersion + 1,
    })),

  updateProjectOptions: (patch) =>
    set((state) => ({
      project: { ...state.project, ...patch },
      structureVersion: state.structureVersion + 1,
    })),

  updateTrackMixer: (trackId, patch) =>
    set((state) => {
      const nextProject: ProjectDocument = {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId ? { ...t, mixer: { ...t.mixer, ...patch } } : t,
        ),
      };
      // Zero-reeval live update!
      liveParams.syncFromProject(nextProject);
      return { project: nextProject };
    }),

  addClip: (trackId, startBar, lengthBars = 2) =>
    set((state) => {
      const clampedStart = Math.max(0, Math.min(state.project.totalBars - 1, Math.floor(startBar)));
      const clampedLen = Math.max(1, Math.min(state.project.totalBars - clampedStart, lengthBars));
      const newClip: TimelineClip = {
        id: makeId('clip'),
        name: `Clip @${clampedStart + 1}`,
        startBar: clampedStart,
        lengthBars: clampedLen,
        mode: 'track',
        patternOverride: '',
        rawCode: '',
      };

      return {
        project: {
          ...state.project,
          tracks: state.project.tracks.map((t) =>
            t.id === trackId ? { ...t, clips: [...t.clips, newClip] } : t,
          ),
        },
        selectedTrackId: trackId,
        selectedClipId: newClip.id,
        structureVersion: state.structureVersion + 1,
      };
    }),

  updateClip: (trackId, clipId, patch) =>
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                clips: t.clips.map((c) => {
                  if (c.id !== clipId) return c;
                  const startBar = Math.max(
                    0,
                    Math.min(state.project.totalBars - 1, patch.startBar ?? c.startBar),
                  );
                  const lengthBars = Math.max(
                    1,
                    Math.min(state.project.totalBars - startBar, patch.lengthBars ?? c.lengthBars),
                  );
                  const nextMode = patch.mode ?? c.mode;
                  const nextGrid =
                    patch.grid ??
                    c.grid ??
                    (nextMode === 'grid' ? createDefaultGrid(detectTrackGridKind(t)) : undefined);
                  return { ...c, ...patch, mode: nextMode, grid: nextGrid, startBar, lengthBars };
                }),
              }
            : t,
        ),
      },
      structureVersion: state.structureVersion + 1,
    })),

  updateClipGrid: (trackId, clipId, updater) =>
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                clips: t.clips.map((c) => {
                  if (c.id !== clipId) return c;
                  const current = c.grid ?? createDefaultGrid(detectTrackGridKind(t));
                  return { ...c, mode: 'grid', grid: updater(current) };
                }),
              }
            : t,
        ),
      },
      structureVersion: state.structureVersion + 1,
    })),

  deleteClip: (trackId, clipId) =>
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId ? { ...t, clips: t.clips.filter((c) => c.id !== clipId) } : t,
        ),
      },
      selectedClipId: state.selectedClipId === clipId ? null : state.selectedClipId,
      structureVersion: state.structureVersion + 1,
    })),

  duplicateClip: (trackId, clipId) =>
    set((state) => {
      const track = state.project.tracks.find((t) => t.id === trackId);
      const clip = track?.clips.find((c) => c.id === clipId);
      if (!track || !clip) return state;

      const nextStart = Math.min(state.project.totalBars - 1, clip.startBar + clip.lengthBars);
      const copy: TimelineClip = {
        ...clip,
        id: makeId('clip'),
        name: `${clip.name} Copy`,
        startBar: nextStart,
        lengthBars: Math.min(clip.lengthBars, state.project.totalBars - nextStart),
      };

      return {
        project: {
          ...state.project,
          tracks: state.project.tracks.map((t) =>
            t.id === trackId ? { ...t, clips: [...t.clips, copy] } : t,
          ),
        },
        selectedClipId: copy.id,
        structureVersion: state.structureVersion + 1,
      };
    }),

  addNode: (trackId, type, position, preset) =>
    set((state) => {
      const tpl = NODE_TEMPLATES[type];
      const track = state.project.tracks.find((t) => t.id === trackId);
      if (!track) return state;

      // Prevent adding duplicate trackOut
      if (type === 'trackOut' && track.nodes.some((n) => n.type === 'trackOut')) {
        return state;
      }

      let nextNodes = [...track.nodes];
      let nextEdges = [...track.edges];
      let computedPos = position;

      // Smart auto-insert: if adding a transform/FX node and Track Out has a single incoming edge, splice it in!
      if (tpl.hasInput && tpl.hasOutput && !tpl.multiInput) {
        const outNode = nextNodes.find((n) => n.type === 'trackOut');
        if (outNode) {
          const incomingToOut = nextEdges.filter((e) => e.target === outNode.id);
          if (incomingToOut.length === 1) {
            const existing = incomingToOut[0];
            const srcNode = nextNodes.find((n) => n.id === existing.source);
            const spliceX = srcNode ? srcNode.position.x + 260 : outNode.position.x - 260;
            const spliceY = srcNode ? srcNode.position.y : outNode.position.y;
            if (!computedPos) {
              computedPos = { x: spliceX, y: spliceY };
            }
            const neededOutX = Math.max(outNode.position.x, computedPos.x + 260);
            nextNodes = nextNodes.map((n) =>
              n.id === outNode.id
                ? { ...n, position: { ...n.position, x: neededOutX } }
                : n,
            );
            nextEdges = nextEdges.filter((e) => e.id !== existing.id);
            const newNodeId = makeId('n');
            const newNode: PatchNode = {
              id: newNodeId,
              type,
              label: preset?.label ?? tpl.label,
              position: computedPos,
              params: preset ? structuredClone(preset.params) : { ...tpl.defaultParams },
              bypassed: preset?.bypassed,
            };
            nextNodes.push(newNode);
            nextEdges.push(
              { id: makeId('e'), source: existing.source, target: newNodeId },
              { id: makeId('e'), source: newNodeId, target: outNode.id },
            );

            const nextProject: ProjectDocument = {
              ...state.project,
              tracks: state.project.tracks.map((t) =>
                t.id === trackId ? { ...t, nodes: nextNodes, edges: nextEdges } : t,
              ),
            };
            liveParams.syncFromProject(nextProject);

            return {
              project: nextProject,
              structureVersion: state.structureVersion + 1,
            };
          }
        }
      }

      if (!computedPos) {
        const maxY = nextNodes.reduce((acc, n) => Math.max(acc, n.position.y), 0);
        computedPos = {
          x: tpl.category === 'source' ? 40 : 320,
          y: maxY + 190,
        };
      }

      const newNode: PatchNode = {
        id: makeId('n'),
        type,
        label: preset?.label ?? tpl.label,
        position: computedPos,
        params: preset ? structuredClone(preset.params) : { ...tpl.defaultParams },
        bypassed: preset?.bypassed,
      };

      const nextProject: ProjectDocument = {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId ? { ...t, nodes: [...nextNodes, newNode], edges: nextEdges } : t,
        ),
      };
      liveParams.syncFromProject(nextProject);

      return {
        project: nextProject,
        structureVersion: state.structureVersion + 1,
      };
    }),

  deleteNode: (trackId, nodeId) =>
    set((state) => {
      const track = state.project.tracks.find((t) => t.id === trackId);
      const targetNode = track?.nodes.find((n) => n.id === nodeId);
      if (!track || !targetNode || targetNode.type === 'trackOut') return state;

      // Smart bridge: reconnect single incoming -> single outgoing when removing an intermediate node
      const incoming = track.edges.filter((e) => e.target === nodeId);
      const outgoing = track.edges.filter((e) => e.source === nodeId);
      let nextEdges = track.edges.filter((e) => e.source !== nodeId && e.target !== nodeId);
      if (incoming.length === 1 && outgoing.length === 1) {
        const already = nextEdges.some(
          (e) => e.source === incoming[0].source && e.target === outgoing[0].target,
        );
        if (!already && incoming[0].source !== outgoing[0].target) {
          nextEdges.push({
            id: makeId('e'),
            source: incoming[0].source,
            target: outgoing[0].target,
          });
        }
      }

      const nextProject: ProjectDocument = {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                nodes: t.nodes.filter((n) => n.id !== nodeId),
                edges: nextEdges,
              }
            : t,
        ),
      };
      liveParams.syncFromProject(nextProject);

      return {
        project: nextProject,
        structureVersion: state.structureVersion + 1,
      };
    }),

  moveNode: (trackId, nodeId, position) =>
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                nodes: t.nodes.map((n) => (n.id === nodeId ? { ...n, position } : n)),
              }
            : t,
        ),
      },
    })),

  toggleNodeBypass: (trackId, nodeId) =>
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                nodes: t.nodes.map((n) =>
                  n.id === nodeId ? { ...n, bypassed: !n.bypassed } : n,
                ),
              }
            : t,
        ),
      },
      structureVersion: state.structureVersion + 1,
    })),

  updateNodeParam: (trackId, nodeId, patch, isStructural) =>
    set((state) => {
      const nextProject: ProjectDocument = {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId
            ? {
                ...t,
                nodes: t.nodes.map((n) =>
                  n.id === nodeId ? { ...n, params: { ...n.params, ...patch } } : n,
                ),
              }
            : t,
        ),
      };
      liveParams.syncFromProject(nextProject);
      return {
        project: nextProject,
        structureVersion: isStructural ? state.structureVersion + 1 : state.structureVersion,
      };
    }),

  connectNodes: (trackId, source, target) =>
    set((state) => {
      const track = state.project.tracks.find((t) => t.id === trackId);
      const edges = track && withConnection(track.nodes, track.edges, source, target);
      if (!edges) return state;
      return {
        project: {
          ...state.project,
          tracks: state.project.tracks.map((t) => (t.id === trackId ? { ...t, edges } : t)),
        },
        structureVersion: state.structureVersion + 1,
      };
    }),

  reconnectEdge: (trackId, edgeId, source, target) =>
    set((state) => {
      const track = state.project.tracks.find((t) => t.id === trackId);
      if (!track) return state;
      const rest = track.edges.filter((e) => e.id !== edgeId);
      const edges = withConnection(track.nodes, rest, source, target) ?? rest;
      return {
        project: {
          ...state.project,
          tracks: state.project.tracks.map((t) => (t.id === trackId ? { ...t, edges } : t)),
        },
        structureVersion: state.structureVersion + 1,
      };
    }),

  deleteEdge: (trackId, edgeId) =>
    set((state) => ({
      project: {
        ...state.project,
        tracks: state.project.tracks.map((t) =>
          t.id === trackId
            ? { ...t, edges: t.edges.filter((e) => e.id !== edgeId) }
            : t,
        ),
      },
      structureVersion: state.structureVersion + 1,
    })),

  addTrackFromChain: (chain) =>
    set((state) => {
      const { nodes, edges } = instantiateChain(chain, makeId);
      const maxOrbit = state.project.tracks.reduce((acc, t) => Math.max(acc, t.orbit), 0);
      const newTrack: Track = {
        id: makeId('trk'),
        name: chain.name,
        color: chain.color ?? TRACK_COLORS[state.project.tracks.length % TRACK_COLORS.length],
        orbit: maxOrbit + 1,
        mixer: chain.mixer
          ? { ...chain.mixer, muted: false, solo: false }
          : { gain: 0.75, pan: 0.5, muted: false, solo: false },
        nodes,
        edges,
        clips: [
          {
            id: makeId('clip'),
            name: 'Clip 1',
            startBar: state.project.loopStart,
            lengthBars: Math.min(4, state.project.loopEnd - state.project.loopStart),
            mode: 'track',
            patternOverride: '',
            rawCode: '',
          },
        ],
      };
      const nextProject: ProjectDocument = { ...state.project, tracks: [...state.project.tracks, newTrack] };
      liveParams.syncFromProject(nextProject);
      return {
        project: nextProject,
        selectedTrackId: newTrack.id,
        selectedClipId: newTrack.clips[0].id,
        structureVersion: state.structureVersion + 1,
      };
    }),
}));
