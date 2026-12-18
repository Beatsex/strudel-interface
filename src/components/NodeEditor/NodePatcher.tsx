import React, { useCallback, useEffect, useMemo } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
} from '@xyflow/react';
import { AlertTriangle, Plus } from 'lucide-react';
import { useProjectStore } from '../../store/useProjectStore';
import { NODE_TEMPLATES, type PatchNodeType } from '../../types/project';
import { AudioModuleNode, type AudioNodeData } from './AudioModuleNode';

interface NodePatcherProps {
  isPlaying: boolean;
  trackWarnings: string[];
}

const PALETTE_GROUPS: Array<{ title: string; color: string; types: PatchNodeType[] }> = [
  { title: 'Source', color: 'text-cyan-300', types: ['notePattern', 'drumPattern', 'synthVoice', 'rawCode'] },
  { title: 'Mix', color: 'text-indigo-300', types: ['stack'] },
  { title: 'Transform', color: 'text-violet-300', types: ['speed', 'euclid', 'scale', 'groove', 'rawChain'] },
  { title: 'FX', color: 'text-emerald-300', types: ['filter', 'envelope', 'delay', 'reverb', 'drive'] },
];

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

  const { fitView } = useReactFlow();

  const track = project.tracks.find((t) => t.id === selectedTrackId) ?? project.tracks[0];

  // Auto-fit when switching tracks, loading a preset, or adding/removing nodes
  useEffect(() => {
    const timer = setTimeout(() => {
      fitView({ padding: 0.18, maxZoom: 1, duration: 180 });
    }, 35);
    return () => clearTimeout(timer);
  }, [track?.id, track?.nodes.length, project.id, fitView]);

  const rfNodes: Node<AudioNodeData>[] = useMemo(() => {
    if (!track) return [];
    return track.nodes.map((n) => ({
      id: n.id,
      type: 'audioModule',
      position: n.position,
      data: {
        trackId: track.id,
        trackName: track.name,
        trackColor: track.color,
        trackOrbit: track.orbit,
        patchNode: n,
      },
    }));
  }, [track]);

  const rfEdges: Edge[] = useMemo(() => {
    if (!track) return [];
    return track.edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      animated: isPlaying,
      style: {
        stroke: isPlaying ? track.color : '#4a5a75',
        strokeWidth: 2,
      },
    }));
  }, [track, isPlaying]);

  const handleNodesChange = useCallback(
    (changes: NodeChange[]) => {
      if (!track) return;
      for (const ch of changes) {
        if (ch.type === 'position' && ch.position) {
          moveNode(track.id, ch.id, ch.position);
        } else if (ch.type === 'remove') {
          deleteNode(track.id, ch.id);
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

  if (!track) return null;

  const hasClipInLoop = track.clips.some(
    (c) =>
      c.startBar < (project.loopEnabled ? project.loopEnd : project.totalBars) &&
      c.startBar + c.lengthBars > (project.loopEnabled ? project.loopStart : 0),
  );

  return (
    <div className="flex-1 flex flex-col min-w-0 min-h-0 bg-[#0d1016]">
      {/* Node Editor Header + Quick Add Palette */}
      <div className="shrink-0 bg-[#121620] border-b border-[#1f2633] px-3 py-1.5 flex flex-wrap items-center justify-between gap-2 select-none">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className="w-2.5 h-2.5 rounded-sm shrink-0"
            style={{ backgroundColor: track.color }}
          />
          <span className="text-xs font-semibold text-slate-100 truncate">
            {track.name} Patcher
          </span>
          <span className="text-[10px] font-mono text-slate-400">
            ({track.nodes.length} nodes)
          </span>

          {!hasClipInLoop && (
            <button
              type="button"
              onClick={() => addClip(track.id, project.loopStart, Math.min(4, project.loopEnd - project.loopStart))}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-medium bg-amber-500/15 text-amber-200 border border-amber-400/40 hover:bg-amber-500/25 cursor-pointer"
            >
              <Plus className="w-3 h-3" />
              Add Clip in Loop to Hear Track
            </button>
          )}

          {trackWarnings.length > 0 && (
            <span
              title={trackWarnings.join('\n')}
              className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] bg-rose-500/15 text-rose-300 border border-rose-500/35"
            >
              <AlertTriangle className="w-3 h-3" />
              {trackWarnings[0]}
            </span>
          )}
        </div>

        {/* Categorized Add Node Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          {PALETTE_GROUPS.map((group) => (
            <div
              key={group.title}
              className="flex items-center gap-1 bg-[#0b0e15] border border-[#222a3a] rounded px-1.5 py-0.5"
            >
              <span className={`text-[9px] font-bold uppercase tracking-wider pr-0.5 ${group.color}`}>
                {group.title}
              </span>
              {group.types.map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => addNode(track.id, t)}
                  title={`Add ${NODE_TEMPLATES[t].label}: ${NODE_TEMPLATES[t].shortDesc}`}
                  className="px-1.5 py-0.5 rounded text-[10px] text-slate-300 hover:text-white hover:bg-[#1e2636] transition-colors cursor-pointer"
                >
                  +{NODE_TEMPLATES[t].label.split(' ')[0]}
                </button>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* React Flow Interactive Patch Canvas */}
      <div className="flex-1 min-h-0 relative">
        <ReactFlow
          nodes={rfNodes}
          edges={rfEdges}
          nodeTypes={nodeTypes}
          onNodesChange={handleNodesChange}
          onEdgesChange={handleEdgesChange}
          onConnect={handleConnect}
          fitView
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          minZoom={0.35}
          maxZoom={1.6}
          deleteKeyCode={['Backspace', 'Delete']}
          proOptions={{ hideAttribution: true }}
        >
          <Background variant={BackgroundVariant.Dots} gap={20} size={1} color="#222a3a" />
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
