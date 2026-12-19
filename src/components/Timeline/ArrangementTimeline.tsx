import React, { useEffect, useRef, useState } from 'react';
import { ChevronsUpDown, Code2, Drum, Music, Plus, Trash2 } from 'lucide-react';
import { strudelEngine } from '../../engine/strudelEngine';
import { useTrackTelemetry } from '../../engine/useTrackTelemetry';
import { formatDb, gainToFader } from '../../engine/units';
import { useProjectStore } from '../../store/useProjectStore';
import type { TimelineClip, Track } from '../../types/project';
import { ClipInspectorBar } from './ClipInspectorBar';
import { useContextMenu } from '../ContextMenu';
import { clipPreview } from '../../compiler/clipPreview';

const BAR_WIDTH = 72;

/** Mini view of the notes or hits a clip plays, under its name like a DAW clip; `children` show when there are none. */
const ClipPreview: React.FC<{ track: Track; clip: TimelineClip; children: React.ReactNode }> = ({ track, clip, children }) => {
  const events = React.useMemo(
    () => clipPreview(track, clip),
    // Recompute only when what the clip plays changes, not when it moves
    [track.nodes, clip.mode, clip.patternOverride, clip.rawCode, clip.grid, clip.lengthBars],
  );
  if (events.length === 0) return <>{children}</>;
  const w = clip.lengthBars * BAR_WIDTH;
  return (
    <div aria-hidden className="absolute inset-x-0 top-[20px] bottom-[3px] pointer-events-none">
    <svg className="w-full h-full block" viewBox={`0 0 ${w} 100`} preserveAspectRatio="none">
      {events.map((e, i) => (
        <rect
          key={i}
          x={e.begin * BAR_WIDTH}
          width={Math.max(2, (e.end - e.begin) * BAR_WIDTH - 1)}
          y={(1 - e.row) * 80}
          height={20}
          rx={1}
          fill={track.color}
        />
      ))}
    </svg>
    </div>
  );
};
const ROW_HEIGHT = 48;

interface ArrangementTimelineProps {
  isPlaying: boolean;
  loopLength: number;
}

const TrackActivityDot: React.FC<{ trackId: string; color: string }> = ({ trackId, color }) => {
  const { activity } = useTrackTelemetry(trackId);
  return (
    <span
      className="w-2 h-2 rounded-full shrink-0 transition-colors"
      style={{
        backgroundColor: activity > 0.1 ? color : 'var(--led-off, hsl(220, 8%, 22%))',
      }}
    />
  );
};

const TrackMiniMeter: React.FC<{ trackId: string; color: string }> = ({ trackId, color }) => {
  const { level } = useTrackTelemetry(trackId);
  return (
    <div className="mt-1 h-1 w-full studio-well rounded-full overflow-hidden">
      <div
        className="h-full w-full rounded-full origin-left transition-transform duration-75"
        style={{
          transform: `scaleX(${Math.round(gainToFader(level) * 100) / 100})`,
          backgroundColor: level >= 1 ? '#f87171' : color,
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

/** Track volume as a dB field: drag up/down (0.5 dB per 4 px), arrow keys, double-click for 0 dB. */
const TrackGainField: React.FC<{ gain: number; name: string; onChange: (gain: number) => void }> = ({ gain, name, onChange }) => {
  const drag = useRef<{ y: number; db: number } | null>(null);
  const db = gain > 0 ? 20 * Math.log10(gain) : -60;
  // the mixer fader tops out at +6 dB (gain 2)
  const setDb = (d: number) => onChange(d <= -59.5 ? 0 : Math.min(2, 10 ** (Math.round(d * 10) / 200)));
  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={`${name} volume`}
      aria-valuemin={-60}
      aria-valuemax={6}
      aria-valuenow={Math.round(db * 10) / 10}
      aria-valuetext={formatDb(gain)}
      title="Volume. Drag up or down, double-click for 0 dB."
      onClick={(e) => e.stopPropagation()}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { y: e.clientY, db };
      }}
      onPointerMove={(e) => drag.current && setDb(Math.max(-60, drag.current.db + (drag.current.y - e.clientY) / 8))}
      onPointerUp={() => (drag.current = null)}
      onDoubleClick={(e) => {
        e.stopPropagation();
        setDb(0);
      }}
      onKeyDown={(e) => {
        const d = e.key === 'ArrowUp' ? 0.5 : e.key === 'ArrowDown' ? -0.5 : 0;
        if (d) {
          e.preventDefault();
          setDb(Math.max(-60, db + d));
        }
      }}
      className="w-[66px] h-6 px-1 rounded studio-well flex items-center justify-between font-mono text-[10px] tabular-nums text-zinc-300 cursor-ns-resize touch-none hover:text-zinc-100 focus-visible:outline-2 focus-visible:outline-amber-400"
    >
      <ChevronsUpDown aria-hidden className="w-2.5 h-2.5 shrink-0 text-zinc-500" />
      {formatDb(gain)}
    </div>
  );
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
  const deleteClip = useProjectStore((s) => s.deleteClip);
  const duplicateClip = useProjectStore((s) => s.duplicateClip);
  const contextMenu = useContextMenu();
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

  // Ruler position → beat-snapped bar, kept inside the window that is compiled for playback
  const scrubTo = (e: React.PointerEvent<HTMLDivElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    const beats = Math.max(1, project.beatsPerCycle);
    const bar = Math.floor((x / BAR_WIDTH) * beats) / beats;
    const windowEnd = project.loopEnabled ? project.loopEnd : project.totalBars;
    const clamped = Math.min(Math.max(bar, effectiveStart), windowEnd - 1 / beats);
    strudelEngine.seek(clamped - effectiveStart);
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
        onContextMenu={(e) => {
          selectClip(track.id, clip.id);
          contextMenu.open(e, [
            { label: 'Edit clip', run: () => openClipEditor(track.id, clip.id) },
            { label: 'Duplicate', shortcut: 'Ctrl+B', run: () => duplicateClip(track.id, clip.id) },
            { label: 'Play from here', run: () => strudelEngine.seek(clip.startBar - effectiveStart) },
            { label: 'Delete', shortcut: 'Del', danger: true, run: () => deleteClip(track.id, clip.id) },
          ]);
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerDrag}
        style={{
          left: left + 2,
          width,
          top: 5,
          height: ROW_HEIGHT - 10,
          backgroundImage: `linear-gradient(90deg, ${track.color}22 0%, ${track.color}0a 55%, transparent 100%)`,
        }}
        className={`absolute rounded-[5px] border bg-[var(--surface-2)] flex flex-col justify-between pl-2.5 pr-2 py-1 cursor-grab active:cursor-grabbing select-none overflow-hidden group transition-colors ${
          isSelected
            ? 'border-white/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
            : 'border-transparent hover:border-white/25'
        }`}
      >
        {/* Crisp left hardware track-color bar */}
        <div
          className="absolute left-0 top-0 bottom-0 w-[3px]"
          style={{ backgroundColor: track.color }}
        />

        {/* Top strip */}
        <div className="flex items-center justify-between gap-1 min-w-0">
          <span className="text-[11px] font-semibold text-zinc-100 truncate">
            {clip.name}
          </span>
          <span
            className={`text-[10px] px-1 rounded shrink-0 ${
              clip.mode === 'code'
                ? 'bg-amber-500/20 text-amber-200'
                : clip.mode === 'grid'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : clip.mode === 'pattern'
                    ? 'bg-sky-500/20 text-sky-200'
                    : 'bg-black/35 text-zinc-400'
            }`}
          >
            {clip.mode === 'code'
              ? 'Code'
              : clip.mode === 'grid'
                ? 'Grid'
                : clip.mode === 'pattern'
                  ? 'Pattern'
                  : 'Patch'}
          </span>
        </div>

        {/* Bottom: drawn notes, or a text summary when there is nothing to draw */}
        <ClipPreview track={track} clip={clip}>
        <div className="text-[10px] font-mono text-zinc-400 truncate">
          {clip.mode === 'code'
            ? clip.rawCode || 'raw strudel...'
            : clip.mode === 'grid'
              ? `${gridHits} ${clip.grid?.kind === 'melodic' ? 'notes' : 'hits'} · ${clip.grid?.bars ?? 1}B`
              : clip.mode === 'pattern'
                ? `"${clip.patternOverride}"`
                : `${clip.lengthBars} bar${clip.lengthBars > 1 ? 's' : ''}`}
        </div>
        </ClipPreview>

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
          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/25 transition-colors"
        />
      </div>
    );
  };

  return (
    <section
      aria-label="Arrangement Timeline"
      className="flex-1 flex flex-col min-h-0 bg-[var(--surface-0)]"
    >
      {contextMenu.menu}
      <div className="flex-1 flex min-h-0 overflow-y-auto">
        {/* Track headers sit right of the lanes, Ableton-style */}
        <div className="order-last w-[268px] shrink-0 studio-chassis border-l border-transparent flex flex-col select-none">
          {/* Ruler corner */}
          <div className="h-7 px-2.5 border-b border-transparent flex items-center justify-between text-[10px] font-semibold text-zinc-400">
            <span>Arrangement</span>
            <span className="font-mono text-zinc-500 tabular-nums">{project.tracks.length} {project.tracks.length === 1 ? 'track' : 'tracks'}</span>
          </div>

          {/* Track headers */}
          {project.tracks.map((track) => {
            const isSelected = track.id === selectedTrackId;
            const isDimmed = hasSolo ? !track.mixer.solo : track.mixer.muted;

            return (
              <div
                key={track.id}
                onClick={() => selectTrack(track.id)}
                onContextMenu={(e) => {
                  selectTrack(track.id);
                  contextMenu.open(e, [
                    { label: 'Rename', run: () => setEditingTrackId(track.id) },
                    { label: track.mixer.muted ? 'Unmute' : 'Mute', run: () => updateTrackMixer(track.id, { muted: !track.mixer.muted }) },
                    { label: track.mixer.solo ? 'Unsolo' : 'Solo', run: () => updateTrackMixer(track.id, { solo: !track.mixer.solo }) },
                    { label: 'Delete track', danger: true, run: () => deleteTrack(track.id) },
                  ]);
                }}
                style={{ height: ROW_HEIGHT }}
                className={`relative px-2.5 border-b border-transparent flex items-center gap-2 cursor-pointer transition-colors ${
                  isSelected ? 'bg-white/[0.065]' : 'hover:bg-white/[0.03]'
                } ${isDimmed ? 'opacity-50' : ''}`}
              >
                {/* Left selection color bar */}
                <div
                  className="absolute left-0 top-0 bottom-0 w-[3px]"
                  style={{ backgroundColor: isSelected ? track.color : `${track.color}55` }}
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
                      className="w-full studio-well border border-amber-400/70 rounded px-1 text-xs text-white focus:outline-none"
                    />
                  ) : (
                    <div
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingTrackId(track.id);
                      }}
                      title="Click to patch track, double-click to rename"
                      className="text-xs font-medium text-zinc-100 truncate"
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
                    title="Mute track"
                    className={`w-6 h-6 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      track.mixer.muted
                        ? 'bg-amber-500 text-zinc-950 border border-amber-300/60'
                        : 'studio-btn text-zinc-400 hover:text-zinc-100'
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
                    title="Solo track"
                    className={`w-6 h-6 rounded text-[10px] font-bold transition-colors cursor-pointer ${
                      track.mixer.solo
                        ? 'bg-sky-400 text-zinc-950 border border-sky-200/60'
                        : 'studio-btn text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    S
                  </button>
                  <TrackGainField
                    gain={track.mixer.gain}
                    name={track.name}
                    onChange={(gain) => updateTrackMixer(track.id, { gain })}
                  />
                  {project.tracks.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteTrack(track.id);
                      }}
                      title="Delete track"
                      className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}

          {/* Add track buttons */}
          <div className="p-1.5 flex items-center gap-1 bg-[var(--surface-0)]">
            <button
              id="add-synth-track-btn"
              type="button"
              onClick={() => addTrack('synth')}
              className="studio-btn flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              <Music className="w-3 h-3 text-sky-400" />
              Synth
            </button>
            <button
              id="add-drums-track-btn"
              type="button"
              onClick={() => addTrack('drums')}
              className="studio-btn flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              <Drum className="w-3 h-3 text-amber-400" />
              Drums
            </button>
            <button
              id="add-code-track-btn"
              type="button"
              onClick={() => addTrack('code')}
              className="studio-btn flex-1 flex items-center justify-center gap-1 py-1 rounded text-[10px] font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              <Code2 className="w-3 h-3 text-emerald-400" />
              Code
            </button>
          </div>
        </div>

        {/* Right Scrollable Arrangement Grid */}
        <div className="screen flex-1 overflow-x-auto relative bg-[var(--surface-well)]">
          <div style={{ width: totalWidth }} className="relative">
            {/* Bar Ruler + Draggable Loop Bracket; click or drag on it to move the playhead */}
            <div
              className="h-7 border-b border-transparent bg-[var(--surface-1)] relative flex select-none cursor-pointer"
              title="Click or drag to move the playhead"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                scrubTo(e);
              }}
              onPointerMove={(e) => {
                if (e.currentTarget.hasPointerCapture(e.pointerId)) scrubTo(e);
              }}
            >
              {Array.from({ length: project.totalBars }, (_, barIdx) => (
                <div
                  key={barIdx}
                  style={{ width: BAR_WIDTH }}
                  className={`border-r px-1.5 pt-1 text-[10px] font-mono shrink-0 tabular-nums ${
                    (barIdx + 1) % 4 === 0
                      ? 'border-transparent text-zinc-300'
                      : 'border-transparent text-zinc-500'
                  }`}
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
                  className="absolute top-0 bottom-0 bg-amber-500/12 border-t-2 border-amber-400 pointer-events-none"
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
                    className="pointer-events-auto absolute left-0 top-0 bottom-0 w-2 bg-amber-400/75 hover:bg-amber-300 cursor-ew-resize"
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
                    className="pointer-events-auto absolute right-0 top-0 bottom-0 w-2 bg-amber-400/75 hover:bg-amber-300 cursor-ew-resize"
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
                      className="absolute top-0 bottom-0 bg-black/45 pointer-events-none z-10"
                    />
                  )}
                  {project.loopEnd < project.totalBars && (
                    <div
                      style={{
                        left: project.loopEnd * BAR_WIDTH,
                        width: (project.totalBars - project.loopEnd) * BAR_WIDTH,
                      }}
                      className="absolute top-0 bottom-0 bg-black/45 pointer-events-none z-10"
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
                    onContextMenu={(e) => {
                      const bar = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / BAR_WIDTH);
                      contextMenu.open(e, [
                        { label: `Add clip at bar ${bar + 1}`, run: () => addClip(track.id, bar, 2) },
                        { label: `Play from bar ${bar + 1}`, run: () => strudelEngine.seek(bar - effectiveStart) },
                      ]);
                    }}
                    style={{ height: ROW_HEIGHT }}
                    title="Double-click an empty bar to add a clip"
                    className={`relative border-b border-transparent flex ${
                      isSelected ? 'bg-white/[0.03]' : 'bg-transparent'
                    }`}
                  >
                    {/* Vertical bar grid lines with subtle 4-bar phrase shading */}
                    {Array.from({ length: project.totalBars }, (_, barIdx) => (
                      <div
                        key={barIdx}
                        style={{ width: BAR_WIDTH }}
                        className={`h-full border-r shrink-0 ${
                          (barIdx + 1) % 4 === 0 ? 'border-transparent' : 'border-white/[0.045]'
                        } ${Math.floor(barIdx / 4) % 2 === 1 ? 'bg-white/[0.014]' : ''}`}
                      />
                    ))}

                    {/* Clips */}
                    {track.clips.map((clip) => renderClip(track, clip))}
                  </div>
                );
              })}

              {/* Hint row matching add-track bar */}
              <div className="h-[34px] px-3 flex items-center gap-2 text-[10px] text-zinc-500">
                <Plus className="w-3 h-3" />
                <span>
                  Double-click a lane to add a clip · Double-click a clip to edit it · Drag a clip's right edge to resize it
                </span>
              </div>

              {/* Live Playhead Needle */}
              <div
                ref={playheadRef}
                style={{ transform: `translateX(${effectiveStart * BAR_WIDTH}px)` }}
                className={`absolute top-0 bottom-0 w-[1.5px] z-20 pointer-events-none ${
                  isPlaying ? 'bg-amber-400' : 'bg-zinc-600/60'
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
