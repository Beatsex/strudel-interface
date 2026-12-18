import React, { useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { strudelEngine } from '../../engine/strudelEngine';
import { useProjectStore } from '../../store/useProjectStore';
import type { ClipGrid, MelodicNote, TimelineClip, Track } from '../../types/project';

interface PianoRollProps {
  track: Track;
  clip: TimelineClip;
  grid: ClipGrid;
  activeBar: number;
  activeStep: number | null;
}

const STEPS = 16;
const VISIBLE_OCTAVES = 3;
const MIN_BASE_OCTAVE = 1;
const MAX_BASE_OCTAVE = 4; // C4..B6

const NOTE_NAMES = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'] as const;
const BLACK_KEY_INDEXES = new Set([1, 3, 6, 8, 10]);

const SCALE_INTERVALS: Record<string, number[]> = {
  minor: [0, 2, 3, 5, 7, 8, 10],
  major: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  pentatonic: [0, 2, 4, 7, 9],
};

const ROOT_LABELS = [
  { label: 'C', pc: 0 },
  { label: 'C#', pc: 1 },
  { label: 'D', pc: 2 },
  { label: 'Eb', pc: 3 },
  { label: 'E', pc: 4 },
  { label: 'F', pc: 5 },
  { label: 'F#', pc: 6 },
  { label: 'G', pc: 7 },
  { label: 'Ab', pc: 8 },
  { label: 'A', pc: 9 },
  { label: 'Bb', pc: 10 },
  { label: 'B', pc: 11 },
];

interface ResizeDrag {
  noteId: string;
  startX: number;
  origLen: number;
  lastLen: number;
  maxLen: number;
  stepWidth: number;
}

export const PianoRoll: React.FC<PianoRollProps> = ({
  track,
  clip,
  grid,
  activeBar,
  activeStep,
}) => {
  const updateClipGrid = useProjectStore((s) => s.updateClipGrid);
  const barOffset = activeBar * STEPS;

  // Default C2..B4; seed scale highlight from Track's Scale Module if present
  const scaleNode = track.nodes.find((n) => n.type === 'scale');
  const trackSynth =
    track.nodes.find((n) => n.type === 'synthVoice' && !n.bypassed)?.params.waveform ??
    track.nodes.find((n) => n.type === 'notePattern')?.params.synth ??
    'sawtooth';

  const [baseOctave, setBaseOctave] = useState(2);
  const [scaleRoot, setScaleRoot] = useState<string>(scaleNode?.params.root ?? 'off');
  const [scaleMode, setScaleMode] = useState<string>(scaleNode?.params.scaleMode ?? 'minor');

  const gridAreaRef = useRef<HTMLDivElement | null>(null);
  const resizeRef = useRef<ResizeDrag | null>(null);

  const auditionPitch = (pitch: string) => {
    void strudelEngine.audition({
      kind: 'melodic',
      token: pitch,
      synth: trackSynth,
      orbit: track.orbit,
    });
  };

  const pitchRows = useMemo(() => {
    const rows: Array<{ pitch: string; label: string; pc: number; isBlack: boolean }> = [];
    for (let oct = baseOctave + VISIBLE_OCTAVES - 1; oct >= baseOctave; oct--) {
      for (let pc = 11; pc >= 0; pc--) {
        const name = NOTE_NAMES[pc];
        rows.push({
          pitch: `${name}${oct}`,
          label: `${name.toUpperCase()}${oct}`,
          pc,
          isBlack: BLACK_KEY_INDEXES.has(pc),
        });
      }
    }
    return rows;
  }, [baseOctave]);

  const inScaleSet = useMemo(() => {
    if (scaleRoot === 'off') return null;
    const rootEntry = ROOT_LABELS.find((r) => r.label.toLowerCase() === scaleRoot.toLowerCase());
    const intervals = SCALE_INTERVALS[scaleMode] ?? SCALE_INTERVALS.minor;
    if (!rootEntry) return null;
    return new Set(intervals.map((iv) => (rootEntry.pc + iv) % 12));
  }, [scaleRoot, scaleMode]);

  const rootPc = useMemo(() => {
    if (scaleRoot === 'off') return -1;
    return ROOT_LABELS.find((r) => r.label.toLowerCase() === scaleRoot.toLowerCase())?.pc ?? -1;
  }, [scaleRoot]);

  const handleCellClick = (pitch: string, localStep: number) => {
    const absStep = barOffset + localStep;
    let added = false;
    updateClipGrid(track.id, clip.id, (prev) => {
      // Remove if clicking an existing note occupying (pitch, absStep)
      const hit = prev.notes.find(
        (n) => n.pitch === pitch && absStep >= n.step && absStep < n.step + n.length,
      );
      if (hit) {
        return { ...prev, notes: prev.notes.filter((n) => n.id !== hit.id) };
      }
      added = true;
      const nextNote: MelodicNote = {
        id: `nt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
        pitch,
        step: absStep,
        length: 1,
      };
      return { ...prev, notes: [...prev.notes, nextNote] };
    });
    if (added) auditionPitch(pitch);
  };

  const handleDeleteNote = (noteId: string) => {
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.id !== noteId),
    }));
  };

  const beginResize = (e: React.PointerEvent, note: MelodicNote) => {
    e.stopPropagation();
    const width = gridAreaRef.current?.getBoundingClientRect().width ?? 640;
    const localStep = note.step - barOffset;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    resizeRef.current = {
      noteId: note.id,
      startX: e.clientX,
      origLen: note.length,
      lastLen: note.length,
      maxLen: STEPS - localStep,
      stepWidth: width / STEPS,
    };
  };

  const onResizeMove = (e: React.PointerEvent) => {
    const drag = resizeRef.current;
    if (!drag) return;
    const deltaSteps = Math.round((e.clientX - drag.startX) / Math.max(8, drag.stepWidth));
    const nextLen = Math.max(1, Math.min(drag.maxLen, drag.origLen + deltaSteps));
    if (nextLen === drag.lastLen) return;
    drag.lastLen = nextLen;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === drag.noteId ? { ...n, length: nextLen } : n)),
    }));
  };

  const endResize = (e: React.PointerEvent) => {
    e.stopPropagation();
    resizeRef.current = null;
  };

  const handleClear = () => {
    const barEnd = barOffset + STEPS;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      notes: prev.notes.filter((n) => n.step < barOffset || n.step >= barEnd),
    }));
  };

  const notesByPitch = useMemo(() => {
    const map = new Map<string, MelodicNote[]>();
    const barEnd = barOffset + STEPS;
    for (const note of grid.notes) {
      if (note.step < barOffset || note.step >= barEnd) continue;
      const list = map.get(note.pitch) ?? [];
      list.push(note);
      map.set(note.pitch, list);
    }
    return map;
  }, [grid.notes, barOffset]);

  return (
    <div className="flex-1 flex flex-col min-h-0 overflow-hidden select-none">
      {/* Toolbar */}
      <div className="shrink-0 px-3 py-1.5 bg-[#10141d] border-b border-[#1f2633] flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          {/* Octave range control */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Range
            </span>
            <div className="flex items-center bg-[#090c12] border border-[#232c3d] rounded px-1 py-0.5 gap-1">
              <button
                type="button"
                aria-label="Shift octave down"
                disabled={baseOctave <= MIN_BASE_OCTAVE}
                onClick={() => setBaseOctave((o) => Math.max(MIN_BASE_OCTAVE, o - 1))}
                className="p-0.5 rounded text-slate-300 hover:bg-[#1d2536] disabled:opacity-35 cursor-pointer"
              >
                <ChevronDown className="w-3 h-3" />
              </button>
              <span className="font-mono text-[10px] text-cyan-200 min-w-[44px] text-center">
                C{baseOctave}–B{baseOctave + VISIBLE_OCTAVES - 1}
              </span>
              <button
                type="button"
                aria-label="Shift octave up"
                disabled={baseOctave >= MAX_BASE_OCTAVE}
                onClick={() => setBaseOctave((o) => Math.min(MAX_BASE_OCTAVE, o + 1))}
                className="p-0.5 rounded text-slate-300 hover:bg-[#1d2536] disabled:opacity-35 cursor-pointer"
              >
                <ChevronUp className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Scale Highlight selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Scale
            </span>
            <select
              aria-label="Scale highlight root"
              value={scaleRoot}
              onChange={(e) => setScaleRoot(e.target.value)}
              className="bg-[#090c12] border border-[#232c3d] rounded px-1.5 py-0.5 text-[11px] font-mono text-slate-200 focus:outline-none focus:border-cyan-400 cursor-pointer"
            >
              <option value="off">Off</option>
              {ROOT_LABELS.map((r) => (
                <option key={r.label} value={r.label}>
                  {r.label}
                </option>
              ))}
            </select>
            {scaleRoot !== 'off' && (
              <select
                aria-label="Scale highlight mode"
                value={scaleMode}
                onChange={(e) => setScaleMode(e.target.value)}
                className="bg-[#090c12] border border-[#232c3d] rounded px-1.5 py-0.5 text-[11px] font-mono text-emerald-200 focus:outline-none focus:border-emerald-400 cursor-pointer"
              >
                {Object.keys(SCALE_INTERVALS).map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-[10px] text-slate-500 hidden md:inline">
            Click cell to add/remove • Drag note right edge to stretch length
          </span>
          <button
            type="button"
            onClick={handleClear}
            className="px-2 py-1 rounded text-[10px] font-medium bg-[#182030] hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 border border-[#263248] cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Piano Roll Grid */}
      <div className="flex-1 overflow-auto">
        <div className="min-w-[580px] flex flex-col">
          {/* Sticky step numbers header */}
          <div className="sticky top-0 z-20 flex bg-[#10141e] border-b border-[#1f2633]">
            <div className="w-14 shrink-0 border-r border-[#1f2633] px-2 py-1 text-[9px] font-mono uppercase text-slate-500">
              Key
            </div>
            <div
              ref={gridAreaRef}
              className="flex-1 grid"
              style={{ gridTemplateColumns: `repeat(${STEPS}, minmax(0, 1fr))` }}
            >
              {Array.from({ length: STEPS }, (_, stepIdx) => {
                const isPlayhead = activeStep === stepIdx;
                const isBeatStart = stepIdx % 4 === 0;
                return (
                  <div
                    key={stepIdx}
                    className={`text-center font-mono text-[10px] py-1 border-r border-[#1a2130] ${
                      isPlayhead
                        ? 'bg-cyan-400/25 text-cyan-200 font-bold'
                        : isBeatStart
                          ? 'text-slate-300'
                          : 'text-slate-500'
                    }`}
                  >
                    {stepIdx + 1}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pitch rows */}
          <div className="relative">
            {pitchRows.map((row) => {
              const rowNotes = notesByPitch.get(row.pitch) ?? [];
              const inScale = inScaleSet ? inScaleSet.has(row.pc) : true;
              const isRoot = row.pc === rootPc;

              return (
                <div
                  key={row.pitch}
                  className="flex h-6 border-b border-[#171d29]"
                >
                  {/* Piano key label (click to audition pitch) */}
                  <button
                    type="button"
                    aria-label={`Audition ${row.label}`}
                    onClick={() => auditionPitch(row.pitch)}
                    title={`Click to audition ${row.label}`}
                    className={`w-14 shrink-0 border-r border-[#232c3d] px-2 flex items-center justify-between font-mono text-[10px] cursor-pointer transition-colors hover:bg-cyan-500/25 hover:text-white ${
                      row.isBlack
                        ? 'bg-[#0b0e15] text-slate-400'
                        : 'bg-[#171e2c] text-slate-200'
                    } ${!inScale ? 'opacity-45' : ''}`}
                  >
                    <span>{row.label}</span>
                    {isRoot && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-emerald-400"
                        title="Scale root"
                      />
                    )}
                  </button>

                  {/* Step cells + positioned note bars */}
                  <div className="flex-1 relative">
                    <div
                      className="absolute inset-0 grid"
                      style={{ gridTemplateColumns: `repeat(${STEPS}, minmax(0, 1fr))` }}
                    >
                      {Array.from({ length: STEPS }, (_, stepIdx) => {
                        const isPlayhead = activeStep === stepIdx;
                        const beatAlt = Math.floor(stepIdx / 4) % 2 === 1;
                        const bgClass = isPlayhead
                          ? 'bg-cyan-400/15'
                          : !inScale
                            ? 'bg-[#090c12]'
                            : row.isBlack
                              ? beatAlt
                                ? 'bg-[#0f1420]'
                                : 'bg-[#0d111b]'
                              : beatAlt
                                ? 'bg-[#141b29]'
                                : 'bg-[#111724]';

                        return (
                          <button
                            key={stepIdx}
                            type="button"
                            aria-label={`${row.label} step ${stepIdx + 1}`}
                            onClick={() => handleCellClick(row.pitch, stepIdx)}
                            className={`h-full border-r cursor-pointer transition-colors hover:bg-cyan-400/15 ${
                              (stepIdx + 1) % 4 === 0
                                ? 'border-[#252f42]'
                                : 'border-[#18202f]'
                            } ${bgClass}`}
                          />
                        );
                      })}
                    </div>

                    {/* Active notes on this pitch row */}
                    {rowNotes.map((note) => {
                      const localStep = note.step - barOffset;
                      const leftPct = (localStep / STEPS) * 100;
                      const widthPct = (note.length / STEPS) * 100;
                      const isSounding =
                        activeStep !== null &&
                        activeStep >= localStep &&
                        activeStep < localStep + note.length;

                      return (
                        <div
                          key={note.id}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteNote(note.id);
                          }}
                          style={{
                            left: `calc(${leftPct}% + 1px)`,
                            width: `calc(${widthPct}% - 2px)`,
                            backgroundColor: track.color,
                            boxShadow: isSounding
                              ? `0 0 12px ${track.color}`
                              : undefined,
                          }}
                          title={`${row.label} • step ${localStep + 1} (${note.length} st) — click to remove, drag right edge to resize`}
                          className="absolute top-0.5 bottom-0.5 rounded-sm border border-white/60 flex items-center justify-between px-1.5 text-[9px] font-mono font-bold text-[#090c12] cursor-pointer z-10 overflow-hidden"
                        >
                          <span className="truncate pointer-events-none">
                            {row.label}
                          </span>
                          {/* Right edge resize handle */}
                          <div
                            role="slider"
                            aria-label={`Resize ${row.label} note length`}
                            aria-valuemin={1}
                            aria-valuemax={STEPS - localStep}
                            aria-valuenow={note.length}
                            onPointerDown={(e) => beginResize(e, note)}
                            onPointerMove={onResizeMove}
                            onPointerUp={endResize}
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize bg-black/25 hover:bg-white/60"
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
