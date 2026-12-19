import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import { strudelEngine } from '../../engine/strudelEngine';
import { useProjectStore } from '../../store/useProjectStore';
import { compileGridToMini } from '../../compiler/compileGrid';
import { noteMidi } from '../../compiler/clipPreview';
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
const ROW_HEIGHT = 24; // matches h-6 on pitch rows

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

interface NoteDrag {
  mode: 'resize' | 'move';
  noteId: string;
  startX: number;
  startY: number;
  origStep: number;
  origLen: number;
  origRow: number;
  stepWidth: number;
  moved: boolean;
}

type Tool = 'draw' | 'paint' | 'slice';
const TOOLS: Array<{ id: Tool; label: string; hint: string }> = [
  { id: 'draw', label: 'Draw', hint: 'Press to place a note, drag right to stretch it' },
  { id: 'paint', label: 'Paint', hint: 'Drag across the grid to paint notes' },
  { id: 'slice', label: 'Slice', hint: 'Click a note to cut it at that step' },
];

const newNoteId = () => `nt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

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

  // Open on the octave of the lowest note so an existing riff is in view
  const [baseOctave, setBaseOctave] = useState(() => {
    const midis = grid.notes.map((n) => noteMidi(n.pitch)).filter((m): m is number => m !== null);
    if (midis.length === 0) return 2;
    return Math.max(MIN_BASE_OCTAVE, Math.min(MAX_BASE_OCTAVE, Math.floor(Math.min(...midis) / 12) - 1));
  });
  const [scaleRoot, setScaleRoot] = useState<string>(scaleNode?.params.root ?? 'off');
  const [scaleMode, setScaleMode] = useState<string>(scaleNode?.params.scaleMode ?? 'minor');

  const gridAreaRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<NoteDrag | null>(null);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const [tool, setTool] = useState<Tool>('draw');
  // FL-style: new notes take the length of the last note you drew, stretched or clicked
  const lastLenRef = useRef(1);
  const paintingRef = useRef(false);

  useEffect(() => {
    const stop = () => (paintingRef.current = false);
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);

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
          label: `${name[0].toUpperCase()}${name.slice(1)}${oct}`,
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
        id: newNoteId(),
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

  const startDrag = (
    e: React.PointerEvent,
    mode: NoteDrag['mode'],
    note: Pick<MelodicNote, 'id' | 'pitch' | 'step' | 'length'>,
  ) => {
    e.stopPropagation();
    // Capture on the rows container: a moved note remounts in another row and would drop a capture on itself
    rowsRef.current?.setPointerCapture(e.pointerId);
    const width = gridAreaRef.current?.getBoundingClientRect().width ?? 640;
    dragRef.current = {
      mode,
      noteId: note.id,
      startX: e.clientX,
      startY: e.clientY,
      origStep: note.step,
      origLen: note.length,
      origRow: pitchRows.findIndex((r) => r.pitch === note.pitch),
      stepWidth: Math.max(8, width / STEPS),
      moved: false,
    };
  };

  const addNote = (pitch: string, localStep: number): MelodicNote | null => {
    const step = barOffset + localStep;
    const length = Math.max(1, Math.min(STEPS - localStep, lastLenRef.current));
    if (grid.notes.some((n) => n.pitch === pitch && step < n.step + n.length && n.step < step + length)) return null;
    const note: MelodicNote = { id: newNoteId(), pitch, step, length };
    updateClipGrid(track.id, clip.id, (prev) => ({ ...prev, notes: [...prev.notes, note] }));
    auditionPitch(pitch);
    return note;
  };

  // Draw: press places a note, dragging right stretches it in the same gesture. Paint: drag lays a run of notes.
  const beginDraw = (e: React.PointerEvent, pitch: string, localStep: number) => {
    if (e.button !== 0 || tool === 'slice') return;
    if (tool === 'paint') {
      paintingRef.current = true;
      addNote(pitch, localStep);
      return;
    }
    const note = addNote(pitch, localStep);
    if (note) startDrag(e, 'resize', note);
  };

  const sliceNote = (e: React.PointerEvent, note: MelodicNote) => {
    const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const at = barOffset + Math.round(((e.clientX - rect.left) / rect.width) * STEPS);
    if (at <= note.step || at >= note.step + note.length) return;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      notes: prev.notes.flatMap((n) =>
        n.id === note.id
          ? [
              { ...n, length: at - n.step },
              { ...n, id: newNoteId(), step: at, length: n.step + n.length - at },
            ]
          : [n],
      ),
    }));
  };

  // Keyboard editing of a focused note: arrows move, Shift+arrows change length, Alt+Up/Down velocity, Delete removes
  const onNoteKey = (e: React.KeyboardEvent, note: MelodicNote) => {
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      handleDeleteNote(note.id);
      return;
    }
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    const local = note.step - barOffset;
    let patch: Partial<MelodicNote> | null = null;
    if (e.altKey && dy) {
      patch = { velocity: Math.round(Math.max(0.05, Math.min(1, (note.velocity ?? 1) + dy * 0.1)) * 100) / 100 };
    } else if (e.shiftKey && dx) {
      patch = { length: Math.max(1, Math.min(STEPS - local, note.length + dx)) };
    } else if (dx) {
      patch = { step: barOffset + Math.max(0, Math.min(STEPS - note.length, local + dx)) };
    } else {
      const midi = noteMidi(note.pitch);
      if (midi === null) return;
      const next = midi + dy;
      const pitch = `${NOTE_NAMES[((next % 12) + 12) % 12]}${Math.floor(next / 12) - 1}`;
      patch = { pitch };
      auditionPitch(pitch);
    }
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === note.id ? { ...n, ...patch } : n)),
    }));
    // a pitch change remounts the note in another row: keep keyboard focus on it
    requestAnimationFrame(() =>
      rowsRef.current?.querySelector<HTMLElement>(`[data-note-id="${note.id}"]`)?.focus(),
    );
  };

  const setVelocityAt = (e: React.PointerEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const step = barOffset + Math.floor(((e.clientX - rect.left) / rect.width) * STEPS);
    const velocity = Math.round(Math.max(0.05, Math.min(1, 1 - (e.clientY - rect.top) / rect.height)) * 100) / 100;
    if (!grid.notes.some((n) => n.step === step)) return;
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.step === step ? { ...n, velocity } : n)),
    }));
  };

  const onDragMove = (e: React.PointerEvent) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dSteps = Math.round((e.clientX - drag.startX) / drag.stepWidth);
    const dRows = Math.round((e.clientY - drag.startY) / ROW_HEIGHT);
    if (drag.mode === 'resize') {
      const maxLen = STEPS - (drag.origStep - barOffset);
      const length = Math.max(1, Math.min(maxLen, drag.origLen + dSteps));
      updateClipGrid(track.id, clip.id, (prev) => ({
        ...prev,
        notes: prev.notes.map((n) => (n.id === drag.noteId && n.length !== length ? { ...n, length } : n)),
      }));
      return;
    }
    if (dSteps === 0 && dRows === 0 && !drag.moved) return;
    drag.moved = true;
    const step = Math.max(barOffset, Math.min(barOffset + STEPS - drag.origLen, drag.origStep + dSteps));
    const row = pitchRows[Math.max(0, Math.min(pitchRows.length - 1, drag.origRow + dRows))];
    const current = grid.notes.find((n) => n.id === drag.noteId);
    if (!current || !row || (current.step === step && current.pitch === row.pitch)) return;
    if (current.pitch !== row.pitch) auditionPitch(row.pitch);
    updateClipGrid(track.id, clip.id, (prev) => ({
      ...prev,
      notes: prev.notes.map((n) => (n.id === drag.noteId ? { ...n, step, pitch: row.pitch } : n)),
    }));
  };

  const endDrag = () => {
    const drag = dragRef.current;
    dragRef.current = null;
    // Stretching or clicking a note picks up its length for the next one
    const note = drag && grid.notes.find((n) => n.id === drag.noteId);
    if (note && (drag.mode === 'resize' || !drag.moved)) lastLenRef.current = note.length;
  };

  const miniPreview = useMemo(() => compileGridToMini(grid), [grid]);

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
      <div className="shrink-0 px-3 py-1.5 bg-[var(--surface-1)] border-b border-transparent flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div role="radiogroup" aria-label="Piano roll tool" className="flex items-center studio-well rounded p-0.5">
            {TOOLS.map((t) => (
              <button
                key={t.id}
                type="button"
                role="radio"
                aria-checked={tool === t.id}
                title={t.hint}
                onClick={() => setTool(t.id)}
                className={`px-2 py-0.5 rounded text-[10px] font-semibold cursor-pointer transition-colors ${
                  tool === t.id ? 'bg-amber-400 text-zinc-950' : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
          {/* Octave range control */}
          <div className="flex items-center gap-1">
            <span className="text-[10px] font-semibold text-zinc-400">
              Range
            </span>
            <div className="flex items-center studio-well border border-transparent rounded px-1 py-0.5 gap-1">
              <button
                type="button"
                aria-label="Shift octave down"
                disabled={baseOctave <= MIN_BASE_OCTAVE}
                onClick={() => setBaseOctave((o) => Math.max(MIN_BASE_OCTAVE, o - 1))}
                className="p-0.5 rounded text-zinc-300 hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              >
                <ChevronDown className="w-3 h-3" />
              </button>
              <span className="font-mono text-[10px] text-amber-300 min-w-[44px] text-center tabular-nums">
                C{baseOctave}–B{baseOctave + VISIBLE_OCTAVES - 1}
              </span>
              <button
                type="button"
                aria-label="Shift octave up"
                disabled={baseOctave >= MAX_BASE_OCTAVE}
                onClick={() => setBaseOctave((o) => Math.min(MAX_BASE_OCTAVE, o + 1))}
                className="p-0.5 rounded text-zinc-300 hover:bg-white/10 disabled:opacity-35 cursor-pointer"
              >
                <ChevronUp className="w-3 h-3" />
              </button>
            </div>
          </div>

          {/* Scale Highlight selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[10px] font-semibold text-zinc-400">
              Scale
            </span>
            <select
              aria-label="Scale highlight root"
              value={scaleRoot}
              onChange={(e) => setScaleRoot(e.target.value)}
              className="studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70 cursor-pointer"
            >
              <option value="off" className="bg-[var(--surface-2)]">Off</option>
              {ROOT_LABELS.map((r) => (
                <option key={r.label} value={r.label} className="bg-[var(--surface-2)]">
                  {r.label}
                </option>
              ))}
            </select>
            {scaleRoot !== 'off' && (
              <select
                aria-label="Scale highlight mode"
                value={scaleMode}
                onChange={(e) => setScaleMode(e.target.value)}
                className="studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-emerald-300 focus:outline-none focus:border-amber-400/70 cursor-pointer"
              >
                {Object.keys(SCALE_INTERVALS).map((m) => (
                  <option key={m} value={m} className="bg-[var(--surface-2)]">
                    {m}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 min-w-0">
          <code
            title={miniPreview || 'Empty clip'}
            className="font-mono text-[10px] text-sky-200 studio-well border border-transparent rounded px-1.5 py-0.5 max-w-[320px] truncate"
          >
            {miniPreview ? `note("${miniPreview}")` : 'empty'}
          </code>
          <span className="text-[10px] text-zinc-500 hidden xl:inline">
            {TOOLS.find((t) => t.id === tool)?.hint}. Right-click a note to delete it.
          </span>
          <button
            type="button"
            onClick={handleClear}
            className="studio-btn px-2 py-1 rounded text-[10px] font-medium text-zinc-300 hover:text-rose-200 cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      {/* Piano Roll Grid */}
      <div className="screen flex-1 overflow-auto">
        <div className="min-w-[580px] flex flex-col">
          {/* Sticky step numbers header */}
          <div className="sticky top-0 z-20 flex bg-[var(--surface-1)] border-b border-transparent">
            <div className="w-14 shrink-0 border-r border-transparent px-2 py-1 text-[10px] text-zinc-500">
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
                    className={`text-center font-mono text-[10px] py-1 border-r border-transparent tabular-nums ${
                      isPlayhead
                        ? 'bg-amber-500/25 text-amber-200 font-bold'
                        : isBeatStart
                          ? 'text-zinc-300'
                          : 'text-zinc-500'
                    }`}
                  >
                    {stepIdx + 1}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Pitch rows */}
          <div
            ref={rowsRef}
            className="relative"
            onPointerMove={onDragMove}
            onPointerUp={endDrag}
            onPointerCancel={endDrag}
          >
            {pitchRows.map((row) => {
              const rowNotes = notesByPitch.get(row.pitch) ?? [];
              const inScale = inScaleSet ? inScaleSet.has(row.pc) : true;
              const isRoot = row.pc === rootPc;

              return (
                <div
                  key={row.pitch}
                  className="flex h-6 border-b border-white/[0.045]"
                >
                  {/* Piano key label (click to audition pitch) */}
                  <button
                    type="button"
                    aria-label={`Audition ${row.label}`}
                    onClick={() => auditionPitch(row.pitch)}
                    title={`Click to audition ${row.label}`}
                    className={`w-14 shrink-0 border-r border-transparent px-2 flex items-center justify-between font-mono text-[10px] cursor-pointer transition-colors hover:bg-amber-500/20 hover:text-white ${
                      row.isBlack
                        ? 'bg-[var(--pr-key-black,#0e1015)] text-zinc-500'
                        : 'bg-[var(--pr-key-white,#1c2028)] text-[var(--pr-key-ink,var(--color-zinc-200))]'
                    } ${!inScale ? 'opacity-45' : ''}`}
                  >
                    <span>{row.label}</span>
                    {isRoot && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-amber-400"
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
                          ? 'bg-amber-500/14'
                          : !inScale
                            ? 'bg-[var(--pr-out,#0b0d11)]'
                            : row.isBlack
                              ? beatAlt
                                ? 'bg-[var(--pr-black-alt,#12151c)]'
                                : 'bg-[var(--pr-black,#0f1218)]'
                              : beatAlt
                                ? 'bg-[var(--pr-white-alt,#181c25)]'
                                : 'bg-[var(--pr-white,#151820)]';

                        return (
                          <button
                            key={stepIdx}
                            type="button"
                            aria-label={`${row.label} step ${stepIdx + 1}`}
                            onPointerDown={(e) => beginDraw(e, row.pitch, stepIdx)}
                            onPointerEnter={() => paintingRef.current && addNote(row.pitch, stepIdx)}
                            // keyboard activation only (detail 0); pointer presses draw via onPointerDown
                            onClick={(e) => e.detail === 0 && handleCellClick(row.pitch, stepIdx)}
                            className={`h-full border-r cursor-pointer touch-none transition-colors hover:bg-amber-400/12 ${
                              (stepIdx + 1) % 4 === 0
                                ? 'border-transparent'
                                : 'border-white/[0.045]'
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
                          onPointerDown={(e) => {
                            if (e.button !== 0) return;
                            if (tool === 'slice') sliceNote(e, note);
                            else startDrag(e, 'move', note);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            handleDeleteNote(note.id);
                          }}
                          tabIndex={0}
                          data-note-id={note.id}
                          role="button"
                          aria-label={`${row.label} at step ${localStep + 1}, ${note.length} steps, velocity ${Math.round((note.velocity ?? 1) * 100)}%. Arrows move, Shift plus arrows change length, Alt plus up or down changes velocity, Delete removes.`}
                          onKeyDown={(e) => onNoteKey(e, note)}
                          style={{
                            opacity: 0.45 + 0.55 * (note.velocity ?? 1),
                            left: `calc(${leftPct}% + 1px)`,
                            width: `calc(${widthPct}% - 2px)`,
                            backgroundColor: track.color,
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.32)',
                          }}
                          title={`${row.label}, step ${localStep + 1}, ${note.length} steps, velocity ${Math.round((note.velocity ?? 1) * 100)}%. Drag to move, right-click to delete, drag the right edge to resize.`}
                          className={`absolute top-0.5 bottom-0.5 rounded-[3px] border flex items-center justify-between px-1.5 text-[10px] font-mono font-bold text-zinc-950 touch-none z-10 overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400 ${tool === 'slice' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'} ${
                            isSounding ? 'border-white' : 'border-black/30'
                          }`}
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
                            onPointerDown={(e) => startDrag(e, 'resize', note)}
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

          {/* Velocity lane: drag up or down over a note's start step */}
          <div className="sticky bottom-0 z-20 flex h-16 bg-[var(--surface-1)] border-t border-white/10">
            <div className="w-14 shrink-0 px-2 py-1 text-[10px] text-zinc-500">Velocity</div>
            <div
              role="group"
              aria-label="Note velocity. Drag over a note's start to set it."
              className="flex-1 relative cursor-ns-resize touch-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setVelocityAt(e);
              }}
              onPointerMove={(e) => e.buttons === 1 && setVelocityAt(e)}
            >
              {grid.notes
                .filter((n) => n.step >= barOffset && n.step < barOffset + STEPS)
                .map((n) => (
                  <div
                    key={n.id}
                    className="absolute bottom-1 w-[3px] -ml-px pointer-events-none"
                    style={{
                      left: `calc(${((n.step - barOffset + 0.5) / STEPS) * 100}%)`,
                      height: `calc(${(n.velocity ?? 1) * 100}% - 8px)`,
                      backgroundColor: track.color,
                    }}
                  />
                ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
