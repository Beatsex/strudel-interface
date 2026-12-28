import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { linkCounts } from '../../compiler/linkedClips';
import { Code2, Drum, Link2, Minus, Music, Plus, Trash2, Spline } from 'lucide-react';
import { strudelEngine } from '../../engine/strudelEngine';
import { meterUnit } from '../../engine/meterMath';
import { useTrackActivity, useTrackLevel } from '../../engine/useTrackTelemetry';
import { droppedSample, isSampleDrag } from '../Browser/dnd';
import { HFader } from '../ui/HFader';
import { Knob } from '../ui/Knob';
import { useProjectStore } from '../../store/useProjectStore';
import type { TimelineClip, Track } from '../../types/project';
import { ClipInspectorBar } from './ClipInspectorBar';
import { useContextMenu } from '../ContextMenu';
import { ClipNoticeBar, CLIP_REFUSALS } from './ClipNoticeBar';
import { copiedClip, copyClip, moveClip, pasteClip, previewMove, useClipboardStore } from '../../store/clipClipboard';
import { clipPreview } from '../../compiler/clipPreview';
import { timeSignature } from '../../compiler/timeSignature';
import {
  BASE_BAR_WIDTH,
  DEFAULT_ZOOM,
  TIMELINE_ZOOM_EVENT,
  ZOOM_STEPS,
  fitZoom,
  loadZoom,
  rulerLabelEvery,
  saveZoom,
  stepZoom,
  zoomAround,
  type TimelineZoomAction,
} from './timelineZoom';
import { splitBarAt } from '../../compiler/splitClip';
import { BarCount } from './BarCount';
import { BarRangeBar } from './BarRangeBar';
import { barActions } from './barMenu';
import { SectionStrip } from './SectionStrip';
import { sectionMenu } from './sectionMenu';
import { SHOW_BAR_EVENT } from '../../store/sections';
import { sectionsOf } from '../../types/project';
import { barsWithin, selectBars, useBarRangeStore } from '../../store/barRange';
import { FadeShape } from './FadeShape';
import { clipFades } from '../../compiler/fades';
import { tr } from '../../i18n';
import { lanesOf } from '../../compiler/automation';
import { toggleLane, useAutomationView } from '../../store/automation';
import { AutomationHeader, AutomationLane, LANE_HEIGHT, shownTarget } from './AutomationLane';

const ZOOM_STORAGE_KEY = 'patchcycle.timelineZoom.v1';
/** Wheel delta collected before one zoom step: a mouse notch (~100) steps at once, a trackpad pinch needs a few events. */
const WHEEL_STEP_DELTA = 40;

/** Mini view of the notes or hits a clip plays, under its name like a DAW clip; `children` show when there are none. */
const ClipPreview: React.FC<{ track: Track; clip: TimelineClip; barWidth: number; children: React.ReactNode }> = ({ track, clip, barWidth, children }) => {
  const events = React.useMemo(
    () => clipPreview(track, clip),
    // Recompute only when what the clip plays changes, not when it moves
    [track.nodes, clip.mode, clip.patternOverride, clip.rawCode, clip.grid, clip.lengthBars, clip.offsetBars, clip.cut],
  );
  if (events.length === 0) return <>{children}</>;
  const w = clip.lengthBars * barWidth;
  return (
    <div aria-hidden className="absolute inset-x-0 top-[20px] bottom-[3px] pointer-events-none">
    <svg className="w-full h-full block" viewBox={`0 0 ${w} 100`} preserveAspectRatio="none">
      {events.map((e, i) => (
        <rect
          key={i}
          x={e.begin * barWidth}
          width={Math.max(2, (e.end - e.begin) * barWidth - 1)}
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
  const activity = useTrackActivity(trackId);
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
  const { l, r } = useTrackLevel(trackId);
  const db = Math.max(l, r);
  return (
    <div className="mt-1 h-1 w-full studio-well rounded-full overflow-hidden">
      <div
        className="h-full w-full rounded-full origin-left"
        style={{
          transform: `scaleX(${meterUnit(db)})`,
          backgroundColor: db >= 0 ? '#f87171' : color,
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
      startY: number;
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

const formatPan = (pan: number) => {
  const pct = Math.round(Math.abs(pan - 0.5) * 200);
  return pct === 0 ? 'C' : `${pan < 0.5 ? 'L' : 'R'}${pct}`;
};

const TrackKnobs: React.FC<{ track: Track; onChange: (patch: { gain?: number; pan?: number }) => void }> = ({ track, onChange }) => (
  <div className="flex items-center gap-0.5" onClick={(e) => e.stopPropagation()}>
    <HFader label={tr('{0} volume', track.name)} gain={track.mixer.gain} onChange={(gain) => onChange({ gain })} />
    <Knob
      label={tr('{0} pan', track.name)}
      size={24}
      min={0}
      max={1}
      defaultValue={0.5}
      value={track.mixer.pan}
      format={formatPan}
      onChange={(pan) => onChange({ pan: Math.round(pan * 100) / 100 })}
    />
  </div>
);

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
  const makeClipUnique = useProjectStore((s) => s.makeClipUnique);
  const links = linkCounts(project);
  const splitClipAt = useProjectStore((s) => s.splitClip);
  const contextMenu = useContextMenu();
  const updateClip = useProjectStore((s) => s.updateClip);
  const setLoopRange = useProjectStore((s) => s.setLoopRange);

  const barRange = barsWithin(useBarRangeStore((s) => s.range), project.totalBars);
  // The bar a Shift+drag on the ruler started on
  const rangeAnchorRef = useRef<number | null>(null);

  const [editingTrackId, setEditingTrackId] = useState<string | null>(null);
  const dragRef = useRef<DragState | null>(null);
  // Where the dragged clip would land; the project changes only on release, so one Undo takes it back
  const [ghost, setGhost] = useState<{ clipId: string; fromTrackId: string; trackId: string; startBar: number } | null>(null);
  const ghostRef = useRef(ghost);
  const showGhost = (next: typeof ghost) => {
    ghostRef.current = next;
    setGhost(next);
  };
  const lanesRef = useRef<HTMLDivElement | null>(null);
  const mark = useClipboardStore((s) => s.mark);
  // Right button held: every clip the pointer passes over is deleted (Ctrl+Z restores)
  const erasingRef = useRef(false);
  // The contextmenu event after a delete lands on the lane the clip left: swallow it
  const lastEraseRef = useRef(0);
  // Drum track lane a browser sample is hovering over
  const [dropTrackId, setDropTrackId] = useState<string | null>(null);
  const playheadRef = useRef<HTMLDivElement | null>(null);

  // Horizontal zoom: view-only, kept in localStorage (never in the project or undo history)
  const [zoom, setZoom] = useState(() => loadZoom(ZOOM_STORAGE_KEY, DEFAULT_ZOOM, ZOOM_STEPS));
  const barWidth = BASE_BAR_WIDTH * zoom;
  const scrollRef = useRef<HTMLDivElement | null>(null);
  // Latest zoom for the native listeners, updated as soon as a zoom is requested
  const zoomRef = useRef(zoom);
  // scrollLeft to apply once the zoomed width has rendered
  const pendingScrollRef = useRef<number | null>(null);

  useEffect(() => saveZoom(ZOOM_STORAGE_KEY, zoom), [zoom]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && pendingScrollRef.current !== null) el.scrollLeft = pendingScrollRef.current;
    pendingScrollRef.current = null;
  }, [zoom]);

  /** Zoom to `nextZoom`, keeping the bar at `anchorPx` (relative to the visible area; default: its middle) in place. */
  const zoomTo = useRef((nextZoom: number, anchorPx?: number) => {
    const el = scrollRef.current;
    const current = zoomRef.current;
    if (!el || nextZoom === current) return;
    const viewportWidth = el.clientWidth;
    const r = zoomAround({
      zoom: current,
      nextZoom,
      anchorPx: anchorPx ?? viewportWidth / 2,
      scrollLeft: pendingScrollRef.current ?? el.scrollLeft,
      totalBars: useProjectStore.getState().project.totalBars,
      viewportWidth,
    });
    zoomRef.current = r.zoom;
    pendingScrollRef.current = r.scrollLeft;
    setZoom(r.zoom);
  }).current;

  const zoomFit = () => {
    const el = scrollRef.current;
    if (!el) return;
    const next = fitZoom(project.totalBars, el.clientWidth);
    zoomRef.current = next;
    if (next === zoom) {
      el.scrollLeft = 0;
      return;
    }
    pendingScrollRef.current = 0;
    setZoom(next);
  };
  const zoomFitRef = useRef(zoomFit);
  zoomFitRef.current = zoomFit;

  // Ctrl/Cmd + wheel zooms around the pointer; needs a non-passive native listener to stop the browser zoom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      acc += e.deltaY;
      if (Math.abs(acc) < WHEEL_STEP_DELTA) return;
      const direction = acc < 0 ? 1 : -1;
      acc = 0;
      zoomTo(stepZoom(zoomRef.current, direction), e.clientX - el.getBoundingClientRect().left);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [zoomTo]);

  // Keyboard and command palette (Ctrl/Cmd + = / - / 0, "Timeline: …") zoom around the middle
  useEffect(() => {
    const onZoom = (e: Event) => {
      const action = (e as CustomEvent<TimelineZoomAction>).detail;
      if (action === 'in') zoomTo(stepZoom(zoomRef.current, 1));
      else if (action === 'out') zoomTo(stepZoom(zoomRef.current, -1));
      else if (action === 'reset') zoomTo(DEFAULT_ZOOM);
      else if (action === 'fit') zoomFitRef.current();
    };
    window.addEventListener(TIMELINE_ZOOM_EVENT, onZoom);
    return () => window.removeEventListener(TIMELINE_ZOOM_EVENT, onZoom);
  }, [zoomTo]);

  // A jump to a Section brings its first bar into view
  useEffect(() => {
    const show = (e: Event) => {
      const el = scrollRef.current;
      if (!el) return;
      const x = (e as CustomEvent<number>).detail * (BASE_BAR_WIDTH * zoomRef.current);
      if (x < el.scrollLeft || x > el.scrollLeft + el.clientWidth - BASE_BAR_WIDTH) el.scrollLeft = x;
    };
    window.addEventListener(SHOW_BAR_EVENT, show);
    return () => window.removeEventListener(SHOW_BAR_EVENT, show);
  }, []);

  const totalWidth = project.totalBars * barWidth;
  const sections = sectionsOf(project);
  const effectiveStart = project.loopEnabled ? project.loopStart : 0;
  const labelEvery = rulerLabelEvery(zoom);

  // Move the playhead needle imperatively at 60fps without re-rendering timeline clips
  useEffect(() => {
    const setPos = (cycle: number) => {
      if (!playheadRef.current) return;
      const bar = effectiveStart + (loopLength > 0 ? cycle % loopLength : 0);
      playheadRef.current.style.transform = `translateX(${bar * barWidth}px)`;
    };
    setPos(strudelEngine.position());
    return strudelEngine.subscribeTelemetry((frame) => setPos(frame.cycle));
  }, [effectiveStart, loopLength, barWidth]);

  useEffect(() => {
    const stop = () => (erasingRef.current = false);
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);

  const hasSolo = project.tracks.some((t) => t.mixer.solo);

  const selectedTrack = project.tracks.find((t) => t.id === selectedTrackId);
  const selectedClip = selectedTrack?.clips.find((c) => c.id === selectedClipId) ?? null;

  const beginPointerDrag = (e: React.PointerEvent, drag: DragState) => {
    e.stopPropagation();
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    dragRef.current = drag;
  };

  const openLanes = useAutomationView((s) => s.open);
  const lanesHeight = project.tracks.reduce((all, t) => all + ROW_HEIGHT + (openLanes[t.id] ? LANE_HEIGHT : 0), 0);

  const handlePointerMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const deltaBars = Math.round((e.clientX - drag.startX) / barWidth);

    if (drag.kind === 'move') {
      const nextStart = Math.max(
        0,
        Math.min(project.totalBars - drag.lengthBars, drag.origStartBar + deltaBars),
      );
      const top = lanesRef.current?.getBoundingClientRect().top ?? 0;
      // Measured, as open automation lanes push the rows apart
      const rows = [...(lanesRef.current?.querySelectorAll('[data-track-row]') ?? [])];
      const lane = Math.max(0, rows.filter((row) => row.getBoundingClientRect().top <= e.clientY).length - 1);
      // Sideways only until the pointer has clearly left the row, and again once it is off the visible lanes
      const view = scrollRef.current?.getBoundingClientRect();
      const visible = scrollRef.current?.parentElement?.getBoundingClientRect();
      const outside =
        !view || !visible || e.clientX < view.left || e.clientX > view.right ||
        e.clientY < Math.max(top, visible.top) || e.clientY > Math.min(top + lanesHeight, visible.bottom);
      const trackId = outside || Math.abs(e.clientY - drag.startY) < ROW_HEIGHT / 2 ? drag.trackId : project.tracks[lane].id;
      const moved = trackId !== drag.trackId || nextStart !== drag.origStartBar;
      showGhost(moved ? { clipId: drag.clipId, fromTrackId: drag.trackId, trackId, startBar: nextStart } : null);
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
    const { beats } = timeSignature(project);
    const bar = Math.floor((x / barWidth) * beats) / beats;
    const windowEnd = project.loopEnabled ? project.loopEnd : project.totalBars;
    const clamped = Math.min(Math.max(bar, effectiveStart), windowEnd - 1 / beats);
    strudelEngine.seek(clamped - effectiveStart);
  };

  const rulerBar = (e: React.MouseEvent<HTMLDivElement>) => {
    const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
    return Math.max(0, Math.min(project.totalBars - 1, Math.floor(x / barWidth)));
  };

  const selectTo = (bar: number) => {
    const anchor = rangeAnchorRef.current;
    if (anchor !== null) selectBars({ from: Math.min(anchor, bar), to: Math.max(anchor, bar) + 1 });
  };

  const endPointerDrag = () => {
    dragRef.current = null;
    const drop = ghostRef.current;
    showGhost(null);
    if (drop) moveClip(drop.fromTrackId, drop.clipId, drop.trackId, drop.startBar);
  };

  const cancelPointerDrag = () => {
    dragRef.current = null;
    showGhost(null);
  };

  // Escape lets go of a dragged clip without moving it
  useEffect(() => {
    if (!ghost) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      cancelPointerDrag();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [ghost !== null]);

  const handleLaneDoubleClick = (track: Track, e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickedBar = Math.floor((e.clientX - rect.left) / barWidth);
    addClip(track.id, clickedBar, 2);
  };

  /** A browser sample dropped on a drum track becomes a one-bar grid clip with that sound as its lane. */
  const dropSample = (track: Track, e: React.DragEvent<HTMLDivElement>) => {
    const name = droppedSample(e);
    setDropTrackId(null);
    if (!name || !track.nodes.some((n) => n.type === 'drumPattern')) return;
    e.preventDefault();
    const bar = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / barWidth);
    addClip(track.id, bar, 1);
    const clipId = useProjectStore.getState().selectedClipId;
    if (!clipId) return;
    updateClip(track.id, clipId, { name });
    useProjectStore.getState().updateClipGrid(track.id, clipId, (g) => ({
      ...g,
      kind: 'drums',
      drumLanes: [{ id: `lane_${Date.now().toString(36)}`, sound: name, ownSound: true, steps: [0] }],
    }));
    void strudelEngine.audition({ kind: 'drums', token: name, orbit: track.orbit });
  };

  const renderClip = (track: Track, clip: TimelineClip) => {
    const isSelected = selectedTrackId === track.id && selectedClipId === clip.id;
    const left = clip.startBar * barWidth;
    const width = Math.max(barWidth - 4, clip.lengthBars * barWidth - 4);
    const dragged = ghost?.clipId === clip.id && ghost.fromTrackId === track.id;

    const gridHits = clip.grid
      ? clip.grid.kind === 'drums'
        ? clip.grid.drumLanes.reduce((sum, l) => sum + l.steps.length, 0)
        : clip.grid.notes.length
      : 0;

    return (
      <div
        key={clip.id}
        data-clip={clip.id}
        // A click on a clip is not a click on its lane
        onClick={(e) => e.stopPropagation()}
        onPointerDown={(e) => {
          if (e.button === 2) {
            // Right button deletes at once; dragging on keeps deleting. Shift leaves it to the clip menu.
            e.stopPropagation();
            if (e.shiftKey) return;
            erasingRef.current = true;
            lastEraseRef.current = performance.now();
            deleteClip(track.id, clip.id);
            return;
          }
          if (e.button !== 0) return;
          selectClip(track.id, clip.id);
          useClipboardStore.setState({ mark: null, notice: null });
          beginPointerDrag(e, {
            kind: 'move',
            trackId: track.id,
            clipId: clip.id,
            startX: e.clientX,
            startY: e.clientY,
            origStartBar: clip.startBar,
            lengthBars: clip.lengthBars,
          });
        }}
        onDoubleClick={(e) => {
          e.stopPropagation();
          openClipEditor(track.id, clip.id);
        }}
        onPointerEnter={(e) => {
          if (e.buttons === 0) erasingRef.current = false;
          else if (erasingRef.current) {
            lastEraseRef.current = performance.now();
            deleteClip(track.id, clip.id);
          }
        }}
        onContextMenu={(e) => {
          // Shift+Right-Click keeps the clip menu; a plain right click already deleted
          if (!e.shiftKey) {
            e.preventDefault();
            e.stopPropagation();
            return;
          }
          selectClip(track.id, clip.id);
          // The bar line nearest the pointer; the Clip is drawn 2px inside its first one
          const at = splitBarAt(clip, clip.startBar + (e.clientX - e.currentTarget.getBoundingClientRect().left + 2) / barWidth);
          contextMenu.open(e, [
            { label: tr('Edit clip'), run: () => openClipEditor(track.id, clip.id) },
            ...(at === null ? [] : [{ label: tr('Split before bar {0}', at + 1), run: () => splitClipAt(track.id, clip.id, at) }]),
            { label: tr('Duplicate'), shortcut: tr('Ctrl+B'), run: () => duplicateClip(track.id, clip.id) },
            { label: tr('Duplicate linked'), run: () => duplicateClip(track.id, clip.id, true) },
            ...((links.get(clip.linkId ?? '') ?? 0) > 1 ? [{ label: tr('Make unique'), run: () => makeClipUnique(track.id, clip.id) }] : []),
            { label: tr('Copy'), shortcut: tr('Ctrl+C'), run: () => copyClip(track.id, clip.id) },
            { label: tr('Paste after this clip'), disabled: !copiedClip(), run: () => pasteClip(track.id, clip.startBar + clip.lengthBars) },
            ...(clipFades(clip).fadeIn || clipFades(clip).fadeOut
              ? [{ label: tr('Remove fades'), run: () => updateClip(track.id, clip.id, { fadeInBars: undefined, fadeOutBars: undefined }) }]
              : []),
            { label: tr('Play from here'), run: () => strudelEngine.seek(clip.startBar - effectiveStart) },
            { label: tr('Delete'), shortcut: tr('Del'), danger: true, run: () => deleteClip(track.id, clip.id) },
          ]);
        }}
        onPointerMove={handlePointerMove}
        onPointerUp={endPointerDrag}
        onPointerCancel={cancelPointerDrag}
        style={{
          // While dragged along its own track the clip follows the pointer
          left: (dragged && ghost.trackId === track.id ? ghost.startBar * barWidth : left) + 2,
          opacity: dragged && ghost.trackId !== track.id ? 0.4 : undefined,
          width,
          top: 5,
          height: ROW_HEIGHT - 10,
          backgroundColor: `color-mix(in srgb, ${track.color} 16%, var(--surface-2))`,
        }}
        className={`absolute rounded-[5px] border flex flex-col justify-between px-2 py-1 cursor-grab active:cursor-grabbing select-none overflow-hidden group transition-colors ${
          isSelected
            ? 'border-white/55 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]'
            : 'border-transparent hover:border-white/25'
        }`}
      >
        {/* Behind the name, so shading never dims it */}
        <FadeShape clip={clip} />

        {/* Top strip */}
        <div className="relative flex items-center justify-between gap-1 min-w-0">
          {(links.get(clip.linkId ?? '') ?? 0) > 1 && (
            <span role="img" aria-label={tr('Linked clip')} title={tr('Linked clip')} className="shrink-0 text-amber-300">
              <Link2 className="w-3 h-3" />
            </span>
          )}
          <span className="text-[11px] font-semibold text-zinc-100 truncate flex-1 min-w-0">
            {clip.name}
          </span>
          <span
            className={`text-[11px] px-1 rounded shrink-0 ${
              clip.mode === 'code'
                ? 'bg-amber-500/20 text-amber-200'
                : clip.mode === 'grid'
                  ? 'bg-emerald-500/20 text-emerald-200'
                  : clip.mode === 'pattern'
                    ? 'bg-sky-500/20 text-sky-200'
                    : 'bg-black/35 text-zinc-400'
            }`}
          >
            {clip.mode === 'audio'
              ? tr('Audio')
              : clip.mode === 'code'
              ? tr('Code')
              : clip.mode === 'grid'
                ? tr('Grid')
                : clip.mode === 'pattern'
                  ? tr('Pattern')
                  : tr('Patch')}
          </span>
        </div>

        {/* Bottom: drawn notes, or a text summary when there is nothing to draw */}
        <ClipPreview track={track} clip={clip} barWidth={barWidth}>
        <div className="relative text-[11px] font-mono text-zinc-400 truncate">
          {clip.mode === 'audio'
            ? [...new Set(clip.regions?.map((r) => r.sample))].join(', ')
            : clip.mode === 'code'
            ? clip.rawCode || tr('raw strudel...')
            : clip.mode === 'grid'
              ? `${gridHits} ${clip.grid?.kind === 'melodic' ? 'notes' : 'hits'}, ${clip.grid?.bars ?? 1}B`
              : clip.mode === 'pattern'
                ? `"${clip.patternOverride}"`
                : clip.lengthBars === 1 ? tr('1 bar') : tr('{0} bars', clip.lengthBars)}
        </div>
        </ClipPreview>

        {/* Right resize handle */}
        <div
          onPointerDown={(e) => {
            if (e.button !== 0) return;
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
          title={tr('Drag to resize clip')}
          className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize hover:bg-white/25 transition-colors"
        />
      </div>
    );
  };

  const renderGhost = (drop: NonNullable<typeof ghost>) => {
    const clip = project.tracks.find((t) => t.id === drop.fromTrackId)?.clips.find((c) => c.id === drop.clipId);
    const placement = previewMove(drop.fromTrackId, drop.clipId, drop.trackId, drop.startBar);
    if (!clip || !placement) return null;
    return (
      <div
        data-testid="drop-preview"
        style={{ left: drop.startBar * barWidth + 2, width: Math.max(barWidth - 4, clip.lengthBars * barWidth - 4) }}
        className={`absolute top-[5px] bottom-[5px] rounded-[5px] border border-dashed px-2 text-[11px] flex items-center whitespace-nowrap pointer-events-none z-20 ${
          placement.ok ? 'border-white/60 bg-white/10 text-zinc-100' : 'border-rose-400 bg-[var(--surface-2)] text-rose-300 w-max!'
        }`}
      >
        {placement.ok ? clip.name : tr(CLIP_REFUSALS[placement.reason])}
      </div>
    );
  };

  return (
    <section
      aria-label={tr('Arrangement Timeline')}
      className="flex-1 flex flex-col min-h-0 bg-[var(--surface-0)]"
    >
      {contextMenu.menu}
      {/* A grid row grows with its content, so headers and lanes keep the same row height and scroll together */}
      <div className="flex-1 grid grid-cols-[minmax(0,1fr)_auto] min-h-0 overflow-y-auto">
        {/* Track headers sit right of the lanes, Ableton-style */}
        <div className="order-last w-[300px] studio-chassis border-l border-transparent flex flex-col select-none">
          {/* Level with the Section names left of it */}
          {sections.length > 0 && <div className="h-5 shrink-0 px-2.5 flex items-center text-[11px] font-semibold text-zinc-400">{tr('Sections')}</div>}
          {/* Ruler corner */}
          <div className="h-7 px-2.5 border-b border-transparent flex items-center justify-between text-[11px] font-semibold text-zinc-400">
            <BarCount />
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => zoomTo(stepZoom(zoom, -1))}
                disabled={zoom === ZOOM_STEPS[0]}
                title={tr('Zoom out')}
                aria-label={tr('Zoom out')}
                className="studio-btn w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                <Minus className="w-3 h-3" />
              </button>
              <span className="w-9 text-center font-mono text-zinc-400 tabular-nums" aria-live="polite">
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => zoomTo(stepZoom(zoom, 1))}
                disabled={zoom === ZOOM_STEPS[ZOOM_STEPS.length - 1]}
                title={tr('Zoom in')}
                aria-label={tr('Zoom in')}
                className="studio-btn w-5 h-5 rounded flex items-center justify-center text-zinc-400 hover:text-zinc-100 disabled:opacity-40 cursor-pointer disabled:cursor-default"
              >
                <Plus className="w-3 h-3" />
              </button>
              <button
                type="button"
                onClick={zoomFit}
                title={tr('Fit')}
                aria-label={tr('Fit')}
                className="studio-btn h-5 px-1.5 ml-0.5 rounded text-[11px] font-medium text-zinc-400 hover:text-zinc-100 cursor-pointer"
              >
                {tr('Fit')}
              </button>
            </div>
          </div>

          {/* Track headers */}
          {project.tracks.map((track) => {
            const isSelected = track.id === selectedTrackId;
            const lane = openLanes[track.id] && shownTarget(track, openLanes[track.id]);
            const isDimmed = hasSolo ? !track.mixer.solo : track.mixer.muted;

            return (
              <React.Fragment key={track.id}>
              <div
                onClick={() => selectTrack(track.id)}
                onContextMenu={(e) => {
                  selectTrack(track.id);
                  contextMenu.open(e, [
                    { label: tr('Rename'), run: () => setEditingTrackId(track.id) },
                    { label: track.mixer.muted ? tr('Unmute') : tr('Mute'), run: () => updateTrackMixer(track.id, { muted: !track.mixer.muted }) },
                    { label: track.mixer.solo ? tr('Unsolo') : tr('Solo'), run: () => updateTrackMixer(track.id, { solo: !track.mixer.solo }) },
                    { label: lane ? tr('Hide automation') : tr('Show automation'), run: () => toggleLane(track) },
                    { label: tr('Delete track'), danger: true, run: () => deleteTrack(track.id) },
                  ]);
                }}
                style={{
                  height: ROW_HEIGHT,
                  backgroundColor: isSelected ? `color-mix(in srgb, ${track.color} 14%, transparent)` : undefined,
                }}
                className={`relative px-2.5 border-b border-transparent flex items-center gap-2 cursor-pointer transition-colors ${
                  isSelected ? '' : 'hover:bg-white/[0.03]'
                } ${isDimmed ? 'opacity-50' : ''}`}
              >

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
                      title={tr('Click to patch track, double-click to rename')}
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
                    title={tr('Mute track')}
                    aria-label={`${tr('Mute track')}: ${track.name}`}
                    aria-pressed={track.mixer.muted}
                    className={`w-6 h-6 rounded text-[11px] font-bold transition-colors cursor-pointer ${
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
                    title={tr('Solo track')}
                    aria-label={`${tr('Solo track')}: ${track.name}`}
                    aria-pressed={track.mixer.solo}
                    className={`w-6 h-6 rounded text-[11px] font-bold transition-colors cursor-pointer ${
                      track.mixer.solo
                        ? 'bg-sky-400 text-zinc-950 border border-sky-200/60'
                        : 'studio-btn text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    S
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleLane(track);
                    }}
                    title={lane ? tr('Hide automation') : tr('Show automation')}
                    aria-label={`${tr('Show automation')}: ${track.name}`}
                    aria-expanded={Boolean(lane)}
                    className={`w-6 h-6 rounded flex items-center justify-center cursor-pointer ${
                      lanesOf(track).length ? 'studio-btn text-amber-400' : lane ? 'studio-btn text-zinc-100' : 'studio-btn text-zinc-400 hover:text-zinc-100'
                    }`}
                  >
                    <Spline className="w-3 h-3" />
                  </button>
                  <TrackKnobs track={track} onChange={(patch) => updateTrackMixer(track.id, patch)} />
                  {project.tracks.length > 1 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        deleteTrack(track.id);
                      }}
                      title={tr('Delete track')}
                      aria-label={`${tr('Delete track')}: ${track.name}`}
                      className="w-6 h-6 rounded flex items-center justify-center text-zinc-500 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
              {lane && <AutomationHeader track={track} target={lane} />}
              </React.Fragment>
            );
          })}

          {/* Add track buttons */}
          <div className="p-1.5 flex items-center gap-1 bg-[var(--surface-0)]">
            <button
              id="add-synth-track-btn"
              type="button"
              onClick={() => addTrack('synth')}
              className="studio-btn flex-1 flex items-center justify-center gap-1 py-1 rounded text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              <Music className="w-3 h-3 text-sky-400" />
              {tr('Synth')}
            </button>
            <button
              id="add-drums-track-btn"
              type="button"
              onClick={() => addTrack('drums')}
              className="studio-btn flex-1 flex items-center justify-center gap-1 py-1 rounded text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              <Drum className="w-3 h-3 text-amber-400" />
              {tr('Drums')}
            </button>
            <button
              id="add-code-track-btn"
              type="button"
              onClick={() => addTrack('code')}
              className="studio-btn flex-1 flex items-center justify-center gap-1 py-1 rounded text-[11px] font-medium text-zinc-300 hover:text-white cursor-pointer"
            >
              <Code2 className="w-3 h-3 text-emerald-400" />
              {tr('Code')}
            </button>
          </div>
        </div>

        {/* Right Scrollable Arrangement Grid */}
        <div ref={scrollRef} className="screen [container-type:inline-size] overflow-x-auto relative bg-[var(--surface-well)]">
          <div style={{ width: totalWidth }} className="relative min-h-full flex flex-col">
            {sections.length > 0 && <SectionStrip sections={sections} totalBars={project.totalBars} barWidth={barWidth} openMenu={contextMenu.open} />}
            {/* Bar Ruler + Draggable Loop Bracket; click or drag on it to move the playhead */}
            <div
              className="h-7 border-b border-transparent bg-[var(--surface-1)] relative flex select-none cursor-pointer"
              title={tr('Click or drag to move the playhead. Shift+drag selects bars, right-click edits them.')}
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.currentTarget.setPointerCapture(e.pointerId);
                // Not Ctrl: on a Mac that is a right click, and has to leave the selection to its menu
                const selecting = e.shiftKey || e.metaKey;
                const bar = rulerBar(e);
                // Shift+click next to a selection stretches it from its far end
                rangeAnchorRef.current = !selecting ? null : e.shiftKey && barRange ? (bar < barRange.from ? barRange.to - 1 : barRange.from) : bar;
                if (selecting) selectTo(bar);
                else scrubTo(e);
              }}
              onPointerMove={(e) => {
                if (!e.currentTarget.hasPointerCapture(e.pointerId)) return;
                if (rangeAnchorRef.current === null) scrubTo(e);
                else selectTo(rulerBar(e));
              }}
              onContextMenu={(e) => {
                const bar = rulerBar(e);
                const inside = barRange && bar >= barRange.from && bar < barRange.to;
                const range = inside ? barRange : { from: bar, to: bar + 1 };
                selectBars(range);
                // A bar that was only selected for this menu does not stay selected after naming a Section there
                const items = sectionMenu(sections, range.from).map((item) => (inside ? item : { ...item, run: () => (selectBars(null), item.run()) }));
                contextMenu.open(e, [...items, ...barActions(range, project.totalBars)]);
              }}
            >
              {Array.from({ length: project.totalBars }, (_, barIdx) => (
                <div
                  key={barIdx}
                  style={{ width: barWidth }}
                  className={`border-r px-1.5 pt-1 text-[11px] font-mono shrink-0 tabular-nums ${
                    (barIdx + 1) % 4 === 0
                      ? 'border-transparent text-zinc-300'
                      : 'border-transparent text-zinc-500'
                  }`}
                >
                  {barIdx % labelEvery === 0 ? barIdx + 1 : null}
                </div>
              ))}

              {barRange && (
                <div
                  data-testid="bar-selection"
                  style={{ left: barRange.from * barWidth, width: (barRange.to - barRange.from) * barWidth }}
                  className="absolute top-0 bottom-0 bg-white/20 border-x border-white/70 pointer-events-none"
                />
              )}

              {/* Loop Region Bracket */}
              {project.loopEnabled && (
                <div
                  style={{
                    left: project.loopStart * barWidth,
                    width: (project.loopEnd - project.loopStart) * barWidth,
                  }}
                  className="absolute top-0 bottom-0 bg-amber-500/[0.07] border-t-2 border-amber-400 pointer-events-none"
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
                    title={tr('Drag loop start')}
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
                    title={tr('Drag loop end')}
                    className="pointer-events-auto absolute right-0 top-0 bottom-0 w-2 bg-amber-400/75 hover:bg-amber-300 cursor-ew-resize"
                  />
                </div>
              )}
            </div>

            {/* Track Lanes */}
            <div ref={lanesRef} className="relative flex-1 flex flex-col">
              {barRange && (
                <div
                  aria-hidden
                  style={{ left: barRange.from * barWidth, width: (barRange.to - barRange.from) * barWidth }}
                  className="absolute top-0 bottom-0 bg-white/[0.07] border-x border-white/50 pointer-events-none z-10"
                />
              )}

              {/* Shaded outside-loop overlay */}
              {project.loopEnabled && (
                <>
                  {project.loopStart > 0 && (
                    <div
                      style={{ left: 0, width: project.loopStart * barWidth }}
                      className="absolute top-0 bottom-0 bg-black/45 pointer-events-none z-10"
                    />
                  )}
                  {project.loopEnd < project.totalBars && (
                    <div
                      style={{
                        left: project.loopEnd * barWidth,
                        width: (project.totalBars - project.loopEnd) * barWidth,
                      }}
                      className="absolute top-0 bottom-0 bg-black/45 pointer-events-none z-10"
                    />
                  )}
                </>
              )}

              {project.tracks.map((track) => {
                const isSelected = track.id === selectedTrackId;
                const lane = openLanes[track.id] && shownTarget(track, openLanes[track.id]);
                return (
                  <React.Fragment key={track.id}>
                  <div
                    data-track-row
                    onClick={(e) => {
                      selectTrack(track.id);
                      const bar = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / barWidth);
                      useClipboardStore.setState({ mark: { trackId: track.id, bar }, notice: null });
                    }}
                    onDoubleClick={(e) => handleLaneDoubleClick(track, e)}
                    onDragOver={(e) => {
                      if (!isSampleDrag(e) || !track.nodes.some((n) => n.type === 'drumPattern')) return;
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'copy';
                      setDropTrackId(track.id);
                    }}
                    onDragLeave={() => setDropTrackId((cur) => (cur === track.id ? null : cur))}
                    onDrop={(e) => dropSample(track, e)}
                    onContextMenu={(e) => {
                      if (erasingRef.current || performance.now() - lastEraseRef.current < 500) {
                        e.preventDefault();
                        return;
                      }
                      const bar = Math.floor((e.clientX - e.currentTarget.getBoundingClientRect().left) / barWidth);
                      contextMenu.open(e, [
                        { label: tr('Add clip at bar {0}', bar + 1), run: () => addClip(track.id, bar, 2) },
                        { label: tr('Paste clip at bar {0}', bar + 1), disabled: !copiedClip(), run: () => pasteClip(track.id, bar) },
                        { label: tr('Play from bar {0}', bar + 1), run: () => strudelEngine.seek(bar - effectiveStart) },
                      ]);
                    }}
                    style={{ height: ROW_HEIGHT }}
                    title={tr('Double-click an empty bar to add a clip')}
                    className={`relative border-b border-transparent flex ${
                      dropTrackId === track.id ? 'bg-amber-400/10 ring-1 ring-inset ring-amber-400/60' : isSelected ? 'bg-white/[0.03]' : 'bg-transparent'
                    }`}
                  >
                    {/* Vertical bar grid lines with subtle 4-bar phrase shading */}
                    {Array.from({ length: project.totalBars }, (_, barIdx) => (
                      <div
                        key={barIdx}
                        style={{ width: barWidth }}
                        className={`h-full border-r shrink-0 ${
                          (barIdx + 1) % 4 === 0 ? 'border-transparent' : 'border-white/[0.045]'
                        } ${Math.floor(barIdx / 4) % 2 === 1 ? 'bg-white/[0.014]' : ''}`}
                      />
                    ))}

                    {/* The bar the keyboard pastes to */}
                    {mark?.trackId === track.id && mark.trackId === selectedTrackId && mark.bar < project.totalBars && (
                      <div
                        data-testid="paste-mark"
                        aria-hidden
                        style={{ left: mark.bar * barWidth }}
                        className="absolute top-[5px] bottom-[5px] w-[2px] bg-amber-400/80 pointer-events-none"
                      />
                    )}

                    {/* Clips */}
                    {track.clips.map((clip) => renderClip(track, clip))}

                    {/* Where a clip from another track would land */}
                    {ghost?.trackId === track.id && ghost.fromTrackId !== track.id && renderGhost(ghost)}
                  </div>
                  {lane && <AutomationLane track={track} target={lane} barWidth={barWidth} />}
                  </React.Fragment>
                );
              })}

              {/* Hint row matching add-track bar */}
              <div className="sticky left-0 w-fit max-w-[100cqw] h-[34px] px-3 flex items-center gap-2 text-[11px] text-zinc-500">
                <Plus className="w-3 h-3 shrink-0" />
                {/* Two lines fit the row; a hint that would need a third is left out whole */}
                <span className="flex flex-wrap gap-x-4 min-w-0 max-h-[30px] leading-[15px] overflow-hidden whitespace-nowrap">
                  <span>{tr('Double-click: add or edit a clip')}</span>
                  <span>{tr('Right-click: delete')}</span>
                  <span>{tr('Drag the right edge: resize')}</span>
                  <span>{tr('Drop samples on drum lanes')}</span>
                </span>
              </div>

              {/* Empty space below the lanes: double-click adds a track (the only way in when there are none) */}
              <div
                onDoubleClick={() => addTrack(project.tracks.length === 0 ? 'drums' : 'synth')}
                title={tr('Double-click to add a track')}
                className="flex-1 min-h-[96px]"
              >
                {project.tracks.length === 0 && (
                  <div className="sticky left-0 w-fit max-w-[100cqw] p-6 text-xs text-zinc-400 select-none pointer-events-none">
                    {tr('No tracks yet. Double-click here to add a drums track, or use Synth, Drums or Code on the right.')}
                  </div>
                )}
              </div>

              {/* Live Playhead Needle */}
              <div
                ref={playheadRef}
                data-testid="playhead"
                style={{
                  transform: `translateX(${effectiveStart * barWidth}px)`,
                  height: lanesHeight,
                }}
                className={`absolute top-0 w-[1.5px] z-20 pointer-events-none ${
                  isPlaying ? 'bg-amber-400' : 'bg-zinc-600/60'
                }`}
              />
            </div>
          </div>
        </div>
      </div>

      <ClipNoticeBar />
      {barRange && <BarRangeBar range={barRange} totalBars={project.totalBars} />}

      {/* Inline Clip Editor Bar when a clip is selected */}
      {selectedTrack && selectedClip && (
        <ClipInspectorBar track={selectedTrack} clip={selectedClip} />
      )}
    </section>
  );
};
