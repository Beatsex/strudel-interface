import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useMenu } from '../useMenu';
import {
  Background,
  BackgroundVariant,
  BaseEdge,
  Controls,
  EdgeLabelRenderer,
  getBezierPath,
  type EdgeProps,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import { patchViewport } from './patchViewport';
import { compileTrackGraph } from '../../compiler/compileGraph';
import { AlertTriangle, ChevronDown, Plus, X } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { NODE_TEMPLATES, type PatchNodeType } from '../../types/project';
import { AudioModuleNode, type AudioNodeData } from './AudioModuleNode';
import { PresetBrowser } from './PresetBrowser';
import { duplicateFx, duplicateFxNotice } from './instruments';
import { useContextMenu } from '../ContextMenu';
import { tr, trMessage } from '../../i18n';

interface NodePatcherProps {
  isPlaying: boolean;
  trackWarnings: string[];
}

const PALETTE_GROUPS: Array<{ title: string; dotColor: string; types: PatchNodeType[] }> = [
  { title: 'Source', dotColor: '#38bdf8', types: ['notePattern', 'drumPattern', 'chordPattern', 'synthVoice', 'rawCode'] },
  { title: 'Space & motion', dotColor: '#34d399', types: ['delay', 'reverb', 'phaser', 'gate', 'pitchShift', 'sampler', 'duck'] },
  { title: 'Transform', dotColor: '#f59e0b', types: ['speed', 'euclid', 'scale', 'groove', 'variation', 'structMask', 'timeWindow', 'rawChain'] },
  { title: 'Tone & dynamics', dotColor: '#34d399', types: ['filter', 'wobble', 'djFilter', 'envelope', 'drive', 'shaper', 'color', 'transient', 'ott'] },
  { title: 'Mix', dotColor: '#94a3b8', types: ['stack'] },
];

const QUICK_ADD_TYPES: PatchNodeType[] = ['filter', 'delay', 'reverb'];

/** A patch cable with a wide hit area; when selected it shows a delete button at its middle. */
const PatchCable: React.FC<EdgeProps> = ({ id, sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, style, selected, data }) => {
  const [path, labelX, labelY] = getBezierPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition });
  return (
    <>
      <BaseEdge id={id} path={path} style={style} interactionWidth={22} />
      {selected && (
        <EdgeLabelRenderer>
          <button
            type="button"
            aria-label={tr('Delete connection')}
            title={tr('Delete connection (Del)')}
            onClick={() => (data as { onDelete: () => void }).onDelete()}
            style={{ transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)` }}
            className="nodrag nopan absolute pointer-events-auto w-6 h-6 rounded-full flex items-center justify-center bg-[var(--surface-3)] text-zinc-100 hover:bg-rose-500 shadow cursor-pointer focus-visible:outline focus-visible:outline-amber-400"
          >
            <X className="w-3 h-3" />
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
};

const edgeTypes = { cable: PatchCable };

const nodeTypes = {
  audioModule: AudioModuleNode,
};

const NodePatcherInner: React.FC<NodePatcherProps> = ({
  isPlaying,
  trackWarnings,
}) => {
  const project = useProjectStore((s) => s.project);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const addNode = useProjectStore((s) => s.addNode);
  const moveNode = useProjectStore((s) => s.moveNode);
  const deleteNode = useProjectStore((s) => s.deleteNode);
  const connectNodes = useProjectStore((s) => s.connectNodes);
  const deleteEdge = useProjectStore((s) => s.deleteEdge);
  const addClip = useProjectStore((s) => s.addClip);

  const [menuOpen, setMenuOpen] = useMenu();
  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [selectedEdgeId, setSelectedEdgeId] = useState<string | null>(null);
  const reconnectedRef = useRef(true);
  const reconnectEdge = useProjectStore((s) => s.reconnectEdge);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const { getNodes, getNodesBounds, setViewport, screenToFlowPosition } = useReactFlow();
  const toggleNodeBypass = useProjectStore((s) => s.toggleNodeBypass);
  const contextMenu = useContextMenu();
  const paneRef = useRef<HTMLDivElement | null>(null);

  const track = project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0];

  // Adding a second single-use effect still works, but says what will happen instead of staying silent
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 9000);
    return () => clearTimeout(t);
  }, [notice]);
  const addChecked = (type: PatchNodeType, at?: { x: number; y: number }) => {
    const existing = track ? duplicateFx(track.nodes, type) : undefined;
    setNotice(existing ? duplicateFxNotice(existing, type) : null);
    if (at) addNode(track.id, type, at);
    else addNode(track.id, type);
  };

  // Close Add Module menu on outside click
  useEffect(() => {
    if (!menuOpen) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as globalThis.Node)) {
        setMenuOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenuOpen(false);
      document.getElementById('add-module-btn')?.focus();
    };
    window.addEventListener('mousedown', handlePointerDown);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('mousedown', handlePointerDown);
      window.removeEventListener('keydown', handleKey);
    };
  }, [menuOpen]);

  // Auto-fit when switching tracks, loading a preset, or adding/removing nodes
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const apply = (triesLeft: number) => {
      const pane = paneRef.current;
      const nodes = getNodes();
      if (!pane || nodes.length === 0) return;
      const bounds = getNodesBounds(nodes);
      // Modules are measured after their first paint; wait for real sizes before placing the view.
      if (bounds.width === 0 && triesLeft > 0) {
        timer = setTimeout(() => apply(triesLeft - 1), 50);
        return;
      }
      void setViewport(patchViewport(bounds, pane.clientWidth, pane.clientHeight), { duration: 180 });
    };
    timer = setTimeout(() => apply(10), 35);
    return () => clearTimeout(timer);
  }, [track?.id, track?.nodes.length, project.id, getNodes, getNodesBounds, setViewport]);

  // Which modules silently replace an earlier module's effect, so each can be marked on the canvas
  const overwrites = useMemo(() => (track ? compileTrackGraph(track, 'clean').overwrites : {}), [track]);

  const rfNodes: Node<AudioNodeData>[] = useMemo(() => {
    if (!track) return [];
    return track.nodes.map((n) => ({
      id: n.id,
      type: 'audioModule',
      position: n.position,
      selected: n.id === selectedNodeId,
      data: {
        trackId: track.id,
        trackName: track.name,
        trackColor: track.color,
        trackOrbit: track.orbit,
        patchNode: n,
        overwrites: overwrites[n.id],
      },
    }));
  }, [track, selectedNodeId, overwrites]);

  const rfEdges: Edge[] = useMemo(() => {
    if (!track) return [];
    return track.edges.map((e) => {
      const selected = e.id === selectedEdgeId;
      return {
        id: e.id,
        type: 'cable',
        source: e.source,
        target: e.target,
        selected,
        animated: isPlaying && !selected,
        data: { onDelete: () => deleteEdge(track.id, e.id) },
        // idle and selected colours come from the theme's --xy-edge-stroke variables
        style: isPlaying && !selected ? { stroke: track.color } : undefined,
      };
    });
  }, [track, isPlaying, selectedEdgeId, deleteEdge]);

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      if (!track) return;
      for (const ch of changes) {
        if (ch.type === 'position' && ch.position) {
          moveNode(track.id, ch.id, ch.position);
        } else if (ch.type === 'remove') {
          deleteNode(track.id, ch.id);
        } else if (ch.type === 'select') {
          // Nodes are controlled, so selection lives here (used by the preset browser)
          setSelectedNodeId((cur) => (ch.selected ? ch.id : cur === ch.id ? null : cur));
        }
      }
    },
    [track, moveNode, deleteNode],
  );

  const handleEdgesChange = useCallback(
    (changes: EdgeChange[]) => {
      if (!track) return;
      for (const ch of changes) {
        if (ch.type === 'remove') {
          deleteEdge(track.id, ch.id);
        } else if (ch.type === 'select') {
          setSelectedEdgeId((cur) => (ch.selected ? ch.id : cur === ch.id ? null : cur));
        }
      }
    },
    [track, deleteEdge],
  );

  const handleConnect = useCallback(
    (conn: Connection) => {
      if (!track || !conn.source || !conn.target) return;
      connectNodes(track.id, conn.source, conn.target);
    },
    [track, connectNodes],
  );

  // Drag a cable end onto another port to rewire it; drop it on empty canvas to unplug it
  const handleReconnectStart = useCallback(() => {
    reconnectedRef.current = false;
  }, []);
  const handleReconnect = useCallback(
    (old: Edge, conn: Connection) => {
      reconnectedRef.current = true;
      if (track && conn.source && conn.target) reconnectEdge(track.id, old.id, conn.source, conn.target);
    },
    [track, reconnectEdge],
  );
  const handleReconnectEnd = useCallback(
    (_e: MouseEvent | TouchEvent, edge: Edge) => {
      if (!reconnectedRef.current && track) deleteEdge(track.id, edge.id);
      reconnectedRef.current = true;
    },
    [track, deleteEdge],
  );

  if (!track) return null;

  const hasClipInLoop = track.clips.some(
    (c) =>
      c.startBar < (project.loopEnabled ? project.loopEnd : project.totalBars) &&
      c.startBar + c.lengthBars > (project.loopEnabled ? project.loopStart : 0),
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[var(--surface-well)]">
      {contextMenu.menu}
      {/* Compact Single-Row Patch Header */}
      <div className="@container h-9 shrink-0 studio-chassis border-b border-transparent px-3 flex items-center justify-between gap-2 select-none">
        <div className="flex items-center gap-2 min-w-0 overflow-hidden">
          <span
            className="w-2.5 h-2.5 rounded-sm shrink-0"
            style={{ backgroundColor: track.color }}
          />
          <span className="text-xs font-semibold text-zinc-100 truncate min-w-12">
            {track.name} {tr('Patch')}
          </span>
          <span className="text-[10px] font-mono text-zinc-500 tabular-nums shrink-0">
            {track.nodes.length} {tr('modules')}
          </span>

          {!hasClipInLoop && (
            <button
              type="button"
              onClick={() => addClip(track.id, project.loopStart, Math.min(4, project.loopEnd - project.loopStart))}
              className="studio-btn flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium text-amber-300 hover:text-amber-200 cursor-pointer shrink-0"
            >
              <Plus className="w-3 h-3" />
              {tr('Add Clip in Loop')}
            </button>
          )}

          {trackWarnings.length > 0 && (
            <span
              title={trackWarnings.map(trMessage).join('\n')}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-rose-500/15 text-rose-300 border border-rose-500/30 shrink-0 cursor-help"
            >
              <AlertTriangle className="w-3 h-3 shrink-0" />
              <span>{trackWarnings.length === 1 ? tr('1 warning') : tr('{0} warnings', trackWarnings.length)}</span>
              <span className="sr-only">: {trackWarnings.map(trMessage).join(' ')}</span>
            </span>
          )}
        </div>

        {/* Quick Inserts + Categorized Add Module Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          <div className="hidden @[600px]:flex items-center gap-1">
            {QUICK_ADD_TYPES.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => addChecked(t)}
                title={tr('Add {0}: {1}', tr(NODE_TEMPLATES[t].label), tr(NODE_TEMPLATES[t].shortDesc))}
                className="studio-btn px-2 py-1 rounded text-[10px] font-medium text-zinc-300 hover:text-white cursor-pointer"
              >
                +{tr(NODE_TEMPLATES[t].label).split(' ')[0]}
              </button>
            ))}
          </div>

          <PresetBrowser
            track={track}
            selectedNode={track.nodes.find((n) => n.id === selectedNodeId) ?? null}
          />

          <div ref={menuRef} className="relative">
            <button
              id="add-module-btn"
              type="button"
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((o) => !o)}
              className={`flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-medium border transition-colors cursor-pointer ${
                menuOpen
                  ? 'bg-white/12 text-amber-300 border-white/25'
                  : 'studio-btn text-zinc-100 hover:text-amber-200'
              }`}
            >
              <Plus className="w-3 h-3 text-amber-400" />
              <span>{tr('Add Module')}</span>
              <ChevronDown className="w-3 h-3 text-zinc-400" />
            </button>

            {menuOpen && (
              <div className="absolute right-0 top-8 z-50 w-[360px] max-h-[min(420px,45vh)] overflow-y-auto rounded-lg studio-module border border-white/10 p-2.5 grid grid-cols-2 gap-2.5 text-xs">
                {PALETTE_GROUPS.map((group) => (
                  <div key={group.title} className="flex flex-col gap-1">
                    <div className="flex items-center gap-1.5 px-1 text-[10px] font-semibold text-zinc-400">
                      <span
                        className="w-1.5 h-1.5 rounded-full"
                        style={{ backgroundColor: group.dotColor }}
                      />
                      {tr(group.title)}
                    </div>
                    <div className="flex flex-col gap-0.5">
                      {group.types.map((t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => {
                            addChecked(t);
                            setMenuOpen(false);
                          }}
                          title={tr(NODE_TEMPLATES[t].shortDesc)}
                          className="w-full text-left px-2 py-1 rounded text-[11px] text-zinc-200 hover:bg-white/10 hover:text-white transition-colors cursor-pointer flex items-center justify-between gap-1"
                        >
                          <span className="truncate">{tr(NODE_TEMPLATES[t].label)}</span>
                          {duplicateFx(track.nodes, t) ? (
                            <span className="text-[9px] text-amber-300 shrink-0">{tr('in patch')}</span>
                          ) : (
                            <Plus className="w-3 h-3 text-zinc-500 shrink-0" />
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {notice && (
        <div
          role="status"
          className="shrink-0 flex items-start gap-2 px-3 py-1.5 text-[11px] bg-amber-500/10 text-amber-200 border-y border-amber-400/30"
        >
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <span className="flex-1">{trMessage(notice)}</span>
          <button
            type="button"
            aria-label={tr('Dismiss')}
            onClick={() => setNotice(null)}
            className="shrink-0 p-1.5 -m-1.5 text-amber-300 hover:text-white cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* React Flow Interactive Patch Canvas */}
      <div ref={paneRef} className="flex-1 min-h-0 relative">
        <ReactFlow
          ariaLabelConfig={{
            'node.a11yDescription.keyboardDisabled': tr('Enter or Space selects a module, the arrow keys move it, Delete removes it, Escape cancels.'),
            'edge.a11yDescription.default': tr('Enter or Space selects a connection, Delete removes it, Escape cancels.'),
            'controls.ariaLabel': tr('View'),
            'controls.zoomIn.ariaLabel': tr('Zoom in'),
            'controls.zoomOut.ariaLabel': tr('Zoom out'),
            'controls.fitView.ariaLabel': tr('Fit'),
          }}
          onNodeContextMenu={(e, n) => {
            const node = track.nodes.find((x) => x.id === n.id);
            if (!node) return;
            const isOut = node.type === 'trackOut';
            contextMenu.open(e, [
              { label: node.bypassed ? tr('Enable') : tr('Bypass'), disabled: isOut, run: () => toggleNodeBypass(track.id, node.id) },
              {
                label: tr('Duplicate'),
                disabled: isOut,
                run: () =>
                  addNode(track.id, node.type, { x: node.position.x + 40, y: node.position.y + 60 }, {
                    label: node.label,
                    params: structuredClone(node.params),
                    bypassed: node.bypassed,
                  }),
              },
              { label: tr('Delete'), shortcut: tr('Del'), danger: true, disabled: isOut, run: () => deleteNode(track.id, node.id) },
            ]);
          }}
          onEdgeContextMenu={(e, edge) =>
            contextMenu.open(e, [{ label: tr('Delete connection'), shortcut: tr('Del'), danger: true, run: () => deleteEdge(track.id, edge.id) }])
          }
          onPaneContextMenu={(e) => {
            const at = screenToFlowPosition({ x: e.clientX, y: e.clientY });
            contextMenu.open(
              e as React.MouseEvent,
              (['filter', 'envelope', 'delay', 'reverb', 'drive', 'synthVoice', 'notePattern', 'drumPattern'] as PatchNodeType[]).map((type) => ({
                label: tr('Add {0}', tr(NODE_TEMPLATES[type].label)),
                run: () => addChecked(type, at),
              })),
            );
          }}
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          onConnect={handleConnect}
          edgeTypes={edgeTypes}
          onReconnectStart={handleReconnectStart}
          onReconnect={handleReconnect}
          onReconnectEnd={handleReconnectEnd}
          minZoom={0.35}
          maxZoom={1.6}
          deleteKeyCode={['Backspace', 'Delete']}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} />
          <Controls showInteractive={false} />
        </ReactFlow>
      </div>
    </div>
  );
};

export const NodePatcher: React.FC<NodePatcherProps> = (props) => (
  <ReactFlowProvider>
    <NodePatcherInner {...props} />
  </ReactFlowProvider>
);
