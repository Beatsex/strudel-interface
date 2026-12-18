import React, { useEffect, useRef, useState } from 'react';
import { Code2, Drum, Music, Plus, Trash2 } from 'lucide-react';
import { strudelEngine } from '../../engine/strudelEngine';
import { useTrackTelemetry } from '../../engine/useTrackTelemetry';
import { useProjectStore } from '../../store/useProjectStore';
import type { TimelineClip, Track } from '../../types/project';
import { ClipInspectorBar } from './ClipInspectorBar';

const BAR_WIDTH = 72;
const ROW_HEIGHT = 48;

interface ArrangementTimelineProps {
  isPlaying: boolean;
  loopLength: number;
}

const TrackActivityDot: React.FC<{ trackId: string; color: string }> = ({ trackId, color }) => {
  const { activity } = useTrackTelemetry(trackId);
  return (
    <span
      className="w-2 h-2 rounded-full shrink-0 transition-transform"
      style={{
        backgroundColor: activity > 0.1 ? color : '#2a3345',
        boxShadow: activity > 0.1 ? `0 0 8px ${color}` : undefined,
      }}
    />
  );
};

const TrackMiniMeter: React.FC<{ trackId: string; color: string }> = ({ trackId, color }) => {
  const { level } = useTrackTelemetry(trackId);
  return (
    <div className="mt-1 h-1 w-full bg-[#0b0e14] rounded-full overflow-hidden">
      <div
        className="h-full rounded-full transition-all duration-75"
        style={{
          width: `${Math.round(level * 100)}%`,
          backgroundColor: level > 0.85 ? '#fb7185' : color,
        }}
      />
    </div>
  );
};

type DragState =
  | {
      kind: 'move';
      trackId: string;
      clipId: string;
      startX: number;
      origStartBar: number;
      lengthBars: number;
    }
  | {
      kind: 'resize';
      trackId: string;
      clipId: string;
      startX: number;
      startBar: number;
      origLength: number;
    }
  | {
      kind: 'loop-start' | 'loop-end';
      startX: number;
      origStart: number;
      origEnd: number;
    };

export const ArrangementTimeline: React.FC<ArrangementTimelineProps> = ({
  isPlaying,
  loopLength,
}) => {
  const project = useProjectStore((s) => s.project);
  const selectedTrackId = useProjectStore((s) => s.selectedTrackId);
  const selectedClipId = useProjectStore((s) => s.selectedClipId);
  const selectTrack = useProjectStore((s) => s.selectTrack);
  const selectClip = useProjectStore((s) => s.selectClip);
  const openClipEditor = useProjectStore((s) => s.openClipEditor);
  const addTrack = useProjectStore((s) => s.addTrack);
  const deleteTrack = useProjectStore((s) => s.deleteTrack);
  const renameTrack = useProjectStore((s) => s.renameTrack);
  const updateTrackMixer = useProjectStore((s) => s.updateTrackMixer);
  const addClip = useProjectStore((s) => s.addClip);
  const updateClip = useProjectStore((s) => s.updateClip);
  const setLoopRange = useProjectStore((s) => s.setLoopRange);

  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);

  const totalWidth = project.totalBars * BAR_WIDTH;
  const effectiveStart = project.loopEnabled ? project.loopStart : 0;

  // Move the playhead needle imperatively at 60fps without re-rendering timeline clips
  useEffect(() => {
    const setPos = (cycle: number) => {
      if (!playheadRef.current) return;
      const bar = effectiveStart + (loopLength > 0 ? cycle % loopLength : 0);
      playheadRef.current.style.transform = `translateX(${bar * BAR_WIDTH}px)`;
    };
    setPos(0);
    return strudelEngine.subscribeTelemetry((frame) => setPos(frame.cycle));
  }, [effectiveStart, loopLength]);

  const hasSolo = project.tracks.some((t) => t.mixer.solo);

  const selectedTrack = project.tracks.find((t) => t.id === selectedTrackId);
  const selectedClip = selectedTrack?.clips.find((c) => c.id === selectedClipId) ?? null;

  const beginPointerDrag = (e: React.PointerEvent, drag: DragState) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = drag;
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const deltaBars = Math.round((e.clientX - drag.startX) / BAR_WIDTH);

    if (drag.kind === 'move') {
      const nextStart = Math.max(
        0,
        Math.min(project.totalBars - drag.lengthBars, drag.origStartBar + deltaBars),
      );
      updateClip(drag.trackId, drag.clipId, { startBar: nextStart });
    } else if (drag.kind === 'resize') {
      const nextLen = Math.max(
        1,
        Math.min(project.totalBars - drag.startBar, drag.origLength + deltaBars),
      );
      updateClip(drag.trackId, drag.clipId, { lengthBars: nextLen });
    } else if (drag.kind === 'loop-start') {
      const nextStart = Math.max(0, Math.min(drag.origEnd - 1, drag.origStart + deltaBars));
      setLoopRange(nextStart, drag.origEnd);
    } else if (drag.kind === 'loop-end') {
      const nextEnd = Math.max(
        drag.origStart + 1,
        Math.min(project.totalBars, drag.origEnd + deltaBars),
      );
      setLoopRange(drag.origStart, nextEnd);
    }
  };

  const endPointerDrag = () => {
    dragRef.current = null;
  };

  const handleLaneDoubleClick = (track: Track, e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickedBar = Math.floor((e.clientX - rect.left) / BAR_WIDTH);
    addClip(track.id, clickedBar, 2);
  };

  const renderClip = (track: Track, clip: TimelineClip) => {
    const isSelected = selectedTrackId === track.id && selectedClipId === clip.id;
    const left = clip.startBar * BAR_WIDTH;
    const width = Math.max(BAR_WIDTH - 4, clip.lengthBars * BAR_WIDTH - 4);

    const gridHits = clip.grid
      ? clip.grid.kind === 'drums'
        ? clip.grid.drumLanes.reduce((sum, l) => sum + l.steps.length, 0)
        : clip.grid.notes.length
      : 0;

    return (
      <div
        key={clip.id}
        onPointerDown={(e) => {
          selectClip(track.id, clip.id);
          beginPointerDrag(e, {
            kind: 'move',
            trackId: track.id,
            clipId: clip.id,
            startX: e.clientX,
            origStartBar: clip.startBar,
            lengthBars: clip.lengthBars,
          });
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          openClipEditor(track.id, clip.id);
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerDrag}
        style={{
          left: left + 2,
          width,
          top: 5,
          height: ROW_HEIGHT - 10,
          borderColor: isSelected ? '#ffffff' : `${track.color}88`,
          backgroundColor: isSelected ? `${track.color}28` : `${track.color}1a`,
        }}
        className="absolute rounded-md border flex flex-col justify-between px-2 py-1 cursor-grab active:cursor-grabbing select-none overflow-hidden group transition-colors"
      >
        {/* Top strip */}
        <div className="flex items-center justify-between gap-1 min-w-0">
          <span className="text-[11px] font-semibold text-slate-100 truncate">
            {clip.name}
          </span>
          <span
            className={`text-[9px] font-mono px-1 rounded uppercase shrink-0 ${
              clip.mode === 'code'
                ? 'bg-amber-500/25 text-amber-200'
                : clip.mode === 'grid'
                  ? 'bg-emerald-500/25 text-emerald-200'
                  : clip.mode === 'pattern'
                    ? 'bg-cyan-500/25 text-cyan-200'
                    : 'bg-slate-900/60 text-slate-300'
            }`}
          >
            {clip.mode === 'code'
              ? 'CODE'
              : clip.mode === 'grid'
                ? 'GRID'
                : clip.mode === 'pattern'
                  ? 'PAT'
                  : 'PATCH'}
          </span>
        </div>

        {/* Bottom mini preview */}
        <div className="text-[9px] font-mono text-slate-300/80 truncate">
          {clip.mode === 'code'
            ? clip.rawCode || 'raw strudel...'
            : clip.mode === 'grid'
              ? `${gridHits} ${clip.grid?.kind === 'melodic' ? 'notes' : 'hits'} • ${clip.grid?.bars ?? 1}B`
              : clip.mode === 'pattern'
                ? `"${clip.patternOverride}"`
                : `${clip.lengthBars} bar${clip.lengthBars > 1 ? 's' : ''}`}
        </div>

        {/* Right resize handle */}
        <div
          onPointerDown={(e) => {
            selectClip(track.id, clip.id);
            beginPointerDrag(e, {
              kind: 'resize',
              trackId: track.id,
              clipId: clip.id,
              startX: e.clientX,
              startBar: clip.startBar,
              origLength: clip.lengthBars,
            });
          }}
          onPointerMove={handlePointerMove}
          onPointerUp={endPointerDrag}
          title="Drag to resize clip"
          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/30 transition-colors"
        />
      </div>
    );
  };

  return (
    <section className="flex flex-col bg-[#0e121a] border-b border-[#1f2633] shrink-0">
      <div className="flex min-h-0 max-h-[250px] overflow-y-auto">
        {/* Left Track Headers Column */}
        <div className="w-[232px] shrink-0 bg-[#121620] border-r border-[#1f2633] flex flex-col select-none">
          {/* Ruler corner */}
          <div className="h-7 px-2.5 border-b border-[#1f2633] flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-slate-400">
            <span>Arrangement</span>
            <span className="font-mono text-slate-500">{project.tracks.length} TRK</span>
          </div>

          {/* Track headers */}
          {project.tracks.map((track) => {
            const isSelected = track.id === selectedTrackId;
            const isDimmed = hasSolo ? !track.mixer.solo : track.mixer.muted;

            return (
              <div
                key={track.id}
                onClick={() => selectTrack(track.id)}
                style={{ height: ROW_HEIGHT }}
                className={`relative px-2.5 border-b border-[#1b2230] flex items-center gap-2 cursor-pointer transition-colors ${
                  isSelected ? 'bg-[#1a2232]' : 'hover:bg-[#161c28]'
                } ${isDimmed ? 'opacity-55' : ''}`}
              >
                {/* Left selection color bar */}
                <div
                  className="absolute left-0 top-0 bottom-0 w-1"
                  style={{ backgroundColor: isSelected ? track.color : `${track.color}66` }}
                />

                {/* Activity LED */}
                <TrackActivityDot trackId={track.id} color={track.color} />

                {/* Name + meter */}
                <div className="flex-1 min-w-0">
                  {editingTrackId === track.id ? (
                    <input
                      autoFocus
                      type="text"
                      value={track.name}
                      onChange={(e) => renameTrack(track.id, e.target.value)}
                      onBlur={() => setEditingTrackId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') setEditingTrackId(null);
                      }}
                      onClick={(e) => e.stopPropagation()}
                      className="w-full bg-[#0c1018] border border-cyan-400 rounded px-1 text-xs text-white focus:outline-none"
                    />
                  ) : (
                    <div
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingTrackId(track.id);
                      }}
                      title="Click to patch track, double-click to rename"
                      className="text-xs font-medium text-slate-100 truncate"
                    >
                      {track.name}
                    </div>
                  )}

                  {/* Mini horizontal peak meter */}
                  <TrackMiniMeter trackId={track.id} color={track.color} />
                </div>

                {/* Mute / Solo / Delete */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTrackMixer(track.id, { muted: !track.mixer.muted });
                    }}
                    title="Mute track (zero-latency)"
                    className={`w-5 h-5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      track.mixer.muted
                        ? 'bg-amber-500/30 text-amber-200 border border-amber-400/60'
                        : 'bg-[#1c2333] text-slate-400 hover:text-slate-200 border border-[#2a3347]'
                    }`}
                  >
                    M
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      updateTrackMixer(track.id, { solo: !track.mixer.solo });
                    }}
                    title="Solo track (zero-latency)"
                    className={`w-5 h-5 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      track.mixer.solo
                        ? 'bg-cyan-500/30 text-cyan-200 border border-cyan-400/60'
                        : 'bg-[#1c2333] text-slate-400 hover:text-slate-200 border border-[#2a3347]'
                    }`}
                  >
                    S
                  </button>
                  {project.tracks.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteTrack(track.id);
                      }}
                      title="Delete track"
                      className="w-5 h-5 rounded flex items-center justify-center text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Add track buttons */}
          <div className="p-1.5 flex items-center gap-1 bg-[#10141d]">
            <button
              type="button"
              onClick={() => addTrack('synth')}
              className="flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium bg-[#18202e] hover:bg-[#222c40] text-slate-300 border border-[#263146] cursor-pointer"
            >
              <Music className="w-3 h-3 text-cyan-400" />
              Synth
            </button>
            <button
              type="button"
              onClick={() => addTrack('drums')}
              className="flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium bg-[#18202e] hover:bg-[#222c40] text-slate-300 border border-[#263146] cursor-pointer"
            >
              <Drum className="w-3 h-3 text-amber-400" />
              Drums
            </button>
            <button
              type="button"
              onClick={() => addTrack('code')}
              className="flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium bg-[#18202e] hover:bg-[#222c40] text-slate-300 border border-[#263146] cursor-pointer"
            >
              <Code2 className="w-3 h-3 text-pink-400" />
              Code
            </button>
          </div>
        </div>

        {/* Right Scrollable Arrangement Grid */}
        <div className="flex-1 overflow-x-auto relative bg-[#0b0e14]">
          <div style={{ width: totalWidth }} className="relative">
            {/* Bar Ruler + Draggable Loop Bracket */}
            <div className="h-7 border-b border-[#1f2633] bg-[#10141e] relative flex select-none">
              {Array.from({ length: project.totalBars }, (_, barIdx) => (
                <div
                  key={barIdx}
                  style={{ width: BAR_WIDTH }}
                  className="border-r border-[#1c2330] px-1.5 pt-1 text-[10px] font-mono text-slate-400 shrink-0"
                >
                  {barIdx + 1}
                </div>
              ))}

              {/* Loop Region Bracket */}
              {project.loopEnabled && (
                <div
                  style={{
                    left: project.loopStart * BAR_WIDTH,
                    width: (project.loopEnd - project.loopStart) * BAR_WIDTH,
                  }}
                  className="absolute top-0 bottom-0 bg-cyan-400/12 border-t-2 border-cyan-400 pointer-events-none"
                >
                  <div
                    onPointerDown={(e) =>
                      beginPointerDrag(e, {
                        kind: 'loop-start',
                        startX: e.clientX,
                        origStart: project.loopStart,
                        origEnd: project.loopEnd,
                      })
                    }
                    onPointerMove={handlePointerMove}
                    onPointerUp={endPointerDrag}
                    title="Drag loop start"
                    className="pointer-events-auto absolute left-0 top-0 bottom-0 w-2.5 bg-cyan-400/60 hover:bg-cyan-300 cursor-ew-resize"
                  />
                  <div
                    onPointerDown={(e) =>
                      beginPointerDrag(e, {
                        kind: 'loop-end',
                        startX: e.clientX,
                        origStart: project.loopStart,
                        origEnd: project.loopEnd,
                      })
                    }
                    onPointerMove={handlePointerMove}
                    onPointerUp={endPointerDrag}
                    title="Drag loop end"
                    className="pointer-events-auto absolute right-0 top-0 bottom-0 w-2.5 bg-cyan-400/60 hover:bg-cyan-300 cursor-ew-resize"
                  />
                </div>
              )}
            </div>

            {/* Track Lanes */}
            <div className="relative">
              {/* Shaded outside-loop overlay */}
              {project.loopEnabled && (
                <>
                  {project.loopStart > 0 && (
                    <div
                      style={{ left: 0, width: project.loopStart * BAR_WIDTH }}
                      className="absolute top-0 bottom-0 bg-black/40 pointer-events-none z-10"
                    />
                  )}
                  {project.loopEnd < project.totalBars && (
                    <div
                      style={{
                        left: project.loopEnd * BAR_WIDTH,
                        width: (project.totalBars - project.loopEnd) * BAR_WIDTH,
                      }}
                      className="absolute top-0 bottom-0 bg-black/40 pointer-events-none z-10"
                    />
                  )}
                </>
              )}

              {project.tracks.map((track) => {
                const isSelected = track.id === selectedTrackId;
                return (
                  <div
                    key={track.id}
                    onClick={() => selectTrack(track.id)}
                    onDoubleClick={(e) => handleLaneDoubleClick(track, e)}
                    style={{ height: ROW_HEIGHT }}
                    title="Double-click an empty bar to add a clip"
                    className={`relative border-b border-[#181f2b] flex ${
                      isSelected ? 'bg-[#121722]' : 'bg-[#0c1017]'
                    }`}
                  >
                    {/* Vertical bar grid lines */}
                    {Array.from({ length: project.totalBars }, (_, barIdx) => (
                      <div
                        key={barIdx}
                        style={{ width: BAR_WIDTH }}
                        className={`h-full border-r shrink-0 ${
                          (barIdx + 1) % 4 === 0 ? 'border-[#252e40]' : 'border-[#161c27]'
                        }`}
                      />
                    ))}

                    {/* Clips */}
                    {track.clips.map((clip) => renderClip(track, clip))}
                  </div>
                );
              })}

              {/* Hint row matching add-track bar */}
              <div className="h-[34px] px-3 flex items-center gap-2 text-[10px] text-slate-500">
                <Plus className="w-3 h-3" />
                <span>
                  Double-click any track lane to create a clip • Drag clips to arrange • Drag right edge to resize • Click a clip to override pattern or write raw Strudel code
                </span>
              </div>

              {/* Live Playhead Needle */}
              <div
                ref={playheadRef}
                style={{ transform: `translateX(${effectiveStart * BAR_WIDTH}px)` }}
                className={`absolute top-0 bottom-0 w-px z-20 pointer-events-none ${
                  isPlaying
                    ? 'bg-cyan-300 shadow-[0_0_8px_rgba(34,211,238,0.9)]'
                    : 'bg-slate-600/60'
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Inline Clip Editor Bar when a clip is selected */}
      {selectedTrack && selectedClip && (
        <ClipInspectorBar track={selectedTrack} clip={selectedClip} />
      )}
    </section>
  );
};
