import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { strudelEngine } from '../../engine/strudelEngine';
import { noteMidi } from '../../compiler/clipPreview';
import { NOTE_VALUES, describeResolution, resolutionOf, roundStep, stepStart, type NoteValue, type StepFeel } from '../../compiler/resolution';
import { beatAt, timeSignature } from '../../compiler/timeSignature';
import { useProjectStore } from '../../store/useProjectStore';
import { useHintStore } from '../../store/useHintStore';
import { hintProps } from '../../tooltips';
import type { MelodicNote, Track } from '../../types/project';
import {
  CHORD_TYPES,
  chordTones,
  chordTypeLabel,
  clearBar,
  type ChordTypeId,
  type GhostNote,
  INVERSION_LABELS,
  invertChord,
  lowestAtOrAbove,
  parseProgression,
  progressionSlices,
  progressionChords,
  rampVelocities,
  scaleChordTones,
  splitAtBars,
} from './rollMath';
import { useVariationStore } from '../../store/useVariationStore';
import { applyNoteTool, NOTE_TOOL_EVENT, NOTE_TOOLS, type NoteTool } from '../../compiler/noteTools';
import { loadChordPrefs, saveChordPrefs } from './chordPrefs';
import { loadZoom, saveZoom, stepZoom } from '../Timeline/timelineZoom';
import { tr, trMessage } from '../../i18n';

interface PianoRollProps {
  track: Track;
  notes: MelodicNote[];
  onChangeNotes: (fn: (notes: MelodicNote[]) => MelodicNote[]) => void;
  activeBar: number;
  /** Steps per bar (default 16). */
  steps?: number;
  /** Offer the step picker (off for drum lanes, whose steps the sequencer sets). */
  snappable?: boolean;
  /** Bars in the clip, for stamping a progression across all of them (default 1). */
  bars?: number;
  activeStep: number | null;
  /** Show the velocity lane (hidden for drum lanes). */
  showVelocity?: boolean;
  /** Base octave used when there are no notes. */
  defaultOctave?: number;
  /** Mini-notation shown in the toolbar; nothing when undefined. */
  preview?: string;
  /** Faint notes of other tracks in the visible bar; nothing when undefined. */
  ghosts?: GhostNote[];
  /** Offer the Chord tool (off for sample drum lanes, which keep one hit per step). */
  allowChords?: boolean;
  /** Preview pitches with this drum-bank sound instead of the track's synth (drum lanes). */
  auditionSound?: { token: string; bank?: string };
}

const VISIBLE_OCTAVES = 3;
const MIN_BASE_OCTAVE = 1;
const MAX_BASE_OCTAVE = 4; // C4..B6
/** Pitch row heights in px (view zoom, kept in localStorage); 24 is the classic h-6 row. */
const ROW_HEIGHTS: readonly number[] = [16, 20, 24, 32, 40];
const ROW_LABELS = ['Tiny', 'Small', 'Medium', 'Large', 'Huge'];
const DEFAULT_ROW_HEIGHT = 24;
const ROW_HEIGHT_KEY = 'patchcycle.rollRowHeight.v1';
/** Key and note labels need at least this much row height. */
const MIN_LABEL_ROW_HEIGHT = 20;
/** Wheel delta collected before one step: a mouse notch (~100) steps at once, a trackpad pinch needs a few events. */
const WHEEL_STEP_DELTA = 40;

/** Step length of the roll (view setting, kept in localStorage): notes already drawn stay where they are. */
const SNAP_VALUE_KEY = 'patchcycle.rollStep.v1';
const SNAP_FEEL_KEY = 'patchcycle.rollStepFeel.v1';
const FEEL_IDS: readonly StepFeel[] = ['straight', 'dotted', 'triplet'];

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

/** One column of the visible bar. */
interface Cell {
  start: number;
  length: number;
}

const EPS = 1e-6;
const overlaps = (n: MelodicNote, step: number, length: number) => step < n.step + n.length - EPS && n.step < step + length - EPS;
/** A step position or length for labels: 1.33 rather than 1.3333333. */
const readable = (steps: number) => Math.round(steps * 100) / 100;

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
  /** Chord tool: these notes are resized together with the dragged one. */
  siblings?: string[];
  /** Select tool: every selected note moves along with the dragged one. */
  group?: Array<{ id: string; step: number; midi: number; length: number }>;
}

type Tool = 'draw' | 'paint' | 'slice' | 'select' | 'chord';
// Keys work while the piano roll has focus (FL-style letters; C stays the global code-panel key elsewhere)
const TOOLS: Array<{ id: Tool; label: string; key: string; hint: string }> = [
  { id: 'draw', label: 'Draw', key: 'P', hint: 'Press to place a note, drag right to stretch it' },
  { id: 'paint', label: 'Paint', key: 'B', hint: 'Drag across the grid to paint notes' },
  { id: 'select', label: 'Select', key: 'E', hint: 'Drag a box or Shift-click to select, then drag, use the arrows or Delete' },
  { id: 'slice', label: 'Slice', key: 'C', hint: 'Click a note to cut it at that step' },
  { id: 'chord', label: 'Chord', key: 'K', hint: 'Press to stamp a chord on that note, drag right to stretch it' },
];

const pitchName = (midi: number) => `${NOTE_NAMES[((midi % 12) + 12) % 12]}${Math.floor(midi / 12) - 1}`;

const newNoteId = () => `nt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;

const PROGRESSION_PRESETS = ['I V vi IV', 'I vi IV V', 'ii V I', 'I IV V', 'vi IV I V', 'i VI III VII', 'i iv v i', 'I V vi iii IV I IV V'];

const OPTION = 'bg-[var(--surface-2)] text-zinc-100';

/** A labelled dropdown of the piano roll's toolbar. */
const RollSelect: React.FC<{ label: string; value: string | number; onChange: (value: string) => void; children: React.ReactNode }> = ({
  label,
  value,
  onChange,
  children,
}) => (
  <label className="flex items-center gap-1.5">
    <span className="text-[11px] font-semibold text-zinc-400">{label}</span>
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="studio-well border border-white/10 rounded px-1.5 min-h-6 text-[11px] font-mono text-amber-300 focus:outline-none focus:border-amber-400/70 cursor-pointer"
    >
      {children}
    </select>
  </label>
);

export const PianoRoll: React.FC<PianoRollProps> = ({
  track,
  notes,
  onChangeNotes,
  activeBar,
  steps: STEPS = 16,
  snappable = true,
  bars = 1,
  activeStep,
  showVelocity = true,
  defaultOctave = 2,
  preview,
  ghosts,
  auditionSound,
  allowChords = true,
}) => {
  const beats = useProjectStore((s) => timeSignature(s.project).beats);
  const barOffset = activeBar * STEPS;

  const [snapValue, setSnapValue] = useState(() => loadZoom(SNAP_VALUE_KEY, 16, NOTE_VALUES) as NoteValue);
  const [snapFeel, setSnapFeel] = useState(() => FEEL_IDS[loadZoom(SNAP_FEEL_KEY, 0, [0, 1, 2])]);
  /** The columns of the bar, in steps: one per step, or as long as the step picker says. */
  const cells = useMemo(() => {
    const res = snappable ? resolutionOf(snapValue, snapFeel) : { stepsPerBar: STEPS };
    const starts = Array.from({ length: res.stepsPerBar }, (_, i) => roundStep(stepStart(res, i) * STEPS));
    return starts.map((start, i) => ({ start, length: roundStep((starts[i + 1] ?? STEPS) - start) }));
  }, [snappable, snapValue, snapFeel, STEPS]);
  const beatOf = (cell: Cell) => beatAt(cell.start / STEPS, beats);
  /** A column opens a beat when it starts in a later beat than the column before it; the next bar's first one does too. */
  const opensBeat = (i: number) => i === 0 || i === cells.length || beatOf(cells[i]) !== beatOf(cells[i - 1]);
  const unit = cells[0].length;
  const columns = cells.map((c) => `minmax(0, ${c.length}fr)`).join(' ');
  const pickSnap = (value: NoteValue, feel: StepFeel) => {
    setSnapValue(value);
    setSnapFeel(feel);
    saveZoom(SNAP_VALUE_KEY, value);
    saveZoom(SNAP_FEEL_KEY, FEEL_IDS.indexOf(feel));
    // The next note is one new step long again
    lastLenRef.current = null;
  };

  // Default C2..B4; seed scale highlight from Track's Scale Module if present
  const scaleNode = track.nodes.find((n) => n.type === 'scale');
  const trackSynth =
    track.nodes.find((n) => n.type === 'synthVoice' && !n.bypassed)?.params.waveform ??
    track.nodes.find((n) => n.type === 'notePattern')?.params.synth ??
    'sawtooth';

  // Open on the octave of the lowest note so an existing riff is in view
  const [baseOctave, setBaseOctave] = useState(() => {
    const midis = notes.map((n) => noteMidi(n.pitch)).filter((m): m is number => m !== null);
    if (midis.length === 0) return defaultOctave;
    return Math.max(MIN_BASE_OCTAVE, Math.min(MAX_BASE_OCTAVE, Math.floor(Math.min(...midis) / 12) - 1));
  });
  const [scaleRoot, setScaleRoot] = useState<string>(scaleNode?.params.root ?? 'off');
  const [scaleMode, setScaleMode] = useState<string>(scaleNode?.params.scaleMode ?? 'minor');

  const gridAreaRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<NoteDrag | null>(null);
  const rowsRef = useRef<HTMLDivElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [tool, setTool] = useState<Tool>('draw');
  // 'scale3' / 'scale4': diatonic triads / sevenths of the Scale highlight
  const [chordType, setChordType] = useState<ChordTypeId | 'scale3' | 'scale4'>(() => loadChordPrefs().chordType);
  const [inversion, setInversion] = useState(() => loadChordPrefs().inversion);
  const tools = allowChords ? TOOLS : TOOLS.filter((t) => t.id !== 'chord');
  // A lane switched to a sample sound can no longer hold chords
  useEffect(() => {
    if (!allowChords) setTool((t) => (t === 'chord' ? 'draw' : t));
  }, [allowChords]);
  // FL-style: new notes take the length of the last note you drew, stretched or clicked
  const lastLenRef = useRef<number | null>(null);
  const paintingRef = useRef(false);
  // Right button held: every note the pointer passes over is erased
  const erasingRef = useRef(false);
  const lastVelRef = useRef<{ step: number; velocity: number } | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  useEffect(() => {
    useVariationStore.setState({ noteIds: selected });
  }, [selected]);
  const [marquee, setMarquee] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [rowHeight, setRowHeight] = useState(() => loadZoom(ROW_HEIGHT_KEY, DEFAULT_ROW_HEIGHT, ROW_HEIGHTS));
  const showLabels = rowHeight >= MIN_LABEL_ROW_HEIGHT;
  const rowHeightRef = useRef(rowHeight);
  // scrollTop to apply once the new row height has rendered
  const pendingScrollTopRef = useRef<number | null>(null);
  useEffect(() => saveZoom(ROW_HEIGHT_KEY, rowHeight), [rowHeight]);
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (el && pendingScrollTopRef.current !== null) el.scrollTop = pendingScrollTopRef.current;
    pendingScrollTopRef.current = null;
  }, [rowHeight]);
  /** Set the row height, keeping the pitch at `anchorY` (px from the scroller's top; default: its middle) in place. */
  const applyRowHeight = useRef((next: number, anchorY?: number) => {
    const el = scrollRef.current;
    const current = rowHeightRef.current;
    if (next === current) return;
    if (el) {
      const y = anchorY ?? el.clientHeight / 2;
      const top = pendingScrollTopRef.current ?? el.scrollTop;
      pendingScrollTopRef.current = Math.max(0, ((top + y) * next) / current - y);
    }
    rowHeightRef.current = next;
    setRowHeight(next);
  }).current;
  // Ctrl/Cmd + wheel over the grid changes the row height; a plain wheel still scrolls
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
      applyRowHeight(stepZoom(rowHeightRef.current, direction, ROW_HEIGHTS), e.clientY - el.getBoundingClientRect().top);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [applyRowHeight]);

  // Low notes (drum lanes sit on c2) render at the bottom of the rows: bring the lowest into view on open.
  // Rows run high to low pitch, so the last note in DOM order is the lowest. Only this scroller moves.
  useEffect(() => {
    const scroller = scrollRef.current;
    const els = rowsRef.current?.querySelectorAll<HTMLElement>('[data-note-id]');
    const low = els?.[els.length - 1];
    if (!scroller || !low) return;
    const box = scroller.getBoundingClientRect();
    scroller.scrollTop += low.getBoundingClientRect().top - box.top - box.height / 2;
  }, []);

  useEffect(() => {
    const stop = () => {
      paintingRef.current = false;
      erasingRef.current = false;
      lastVelRef.current = null;
    };
    window.addEventListener('pointerup', stop);
    return () => window.removeEventListener('pointerup', stop);
  }, []);

  const auditionPitch = (pitch: string) => {
    if (auditionSound) {
      void strudelEngine.audition({ kind: 'drums', ...auditionSound, note: pitch, orbit: track.orbit });
      return;
    }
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

  useEffect(() => {
    useVariationStore.setState({ scale: rootPc < 0 ? undefined : (SCALE_INTERVALS[scaleMode] ?? SCALE_INTERVALS.minor).map((i) => (rootPc + i) % 12) });
  }, [rootPc, scaleMode]);
  // With the Scale highlight off there is no scale to follow: a scale chord falls back to major
  const effectiveChord: typeof chordType = rootPc < 0 && chordType.startsWith('scale') ? 'maj' : chordType;
  const chordSize =
    effectiveChord === 'scale3' ? 3 : effectiveChord === 'scale4' ? 4 : (CHORD_TYPES.find((c) => c.id === effectiveChord)?.intervals.length ?? 3);
  // A 3-note chord has two inversions: a choice made on a 4-note chord is clamped, not lost
  const effectiveInversion = Math.min(inversion, chordSize - 1);

  const [progressionText, setProgressionText] = useState(() => loadChordPrefs().progressionText);
  const [progressionTonic, setProgressionTonic] = useState<number | null>(() => loadChordPrefs().progressionTonic);
  const [replaceBar, setReplaceBar] = useState(true);
  // Stamp over the whole clip instead of the visible bar (not remembered: it depends on the clip)
  const [spanClip, setSpanClip] = useState(false);
  const spanAll = spanClip && bars > 1;
  useEffect(() => {
    saveChordPrefs({ chordType, inversion, progressionText, progressionTonic });
  }, [chordType, inversion, progressionText, progressionTonic]);
  // Tonics a progression can start on: every octave of the scale root with room for a fifth under the top row
  const tonicOptions = useMemo(() => {
    if (rootPc < 0) return [];
    const bottom = noteMidi(pitchRows[pitchRows.length - 1]?.pitch) ?? 36;
    const top = noteMidi(pitchRows[0]?.pitch) ?? bottom;
    const options: number[] = [];
    for (let m = lowestAtOrAbove(rootPc, bottom); m + 7 <= top; m += 12) options.push(m);
    return options;
  }, [pitchRows, rootPc]);
  // A choice that scrolled out of the visible range falls back to the lowest tonic
  const effectiveTonic =
    progressionTonic !== null && tonicOptions.includes(progressionTonic) ? progressionTonic : (tonicOptions[0] ?? null);

  /** Chord tool: stamps the typed progression across the visible bar, one chord per slice (a `*n` suffix makes a slice n times longer). */
  const stampProgression = () => {
    const hint = useHintStore.getState().setHint;
    const intervals = SCALE_INTERVALS[scaleMode] ?? SCALE_INTERVALS.minor;
    const parsed = parseProgression(progressionText, intervals.length);
    if ('error' in parsed) {
      hint({ label: trMessage(parsed.error), shortcut: tr('Example: I V vi IV, ii7 V7 I or I*2 V vi IV'), tone: 'warn' });
      return;
    }
    const span = spanAll ? bars * STEPS : STEPS;
    const spanStart = spanAll ? 0 : barOffset;
    const slices = progressionSlices(parsed.steps, span);
    if (!slices) {
      hint({ label: spanAll ? tr('Too many chords for this clip') : tr('Too many chords for one bar'), shortcut: tr('Shorten the *n lengths or drop a chord'), tone: 'warn' });
      return;
    }
    const top = noteMidi(pitchRows[0]?.pitch) ?? Infinity;
    const bottom = noteMidi(pitchRows[pitchRows.length - 1]?.pitch) ?? 36;
    const tonic = effectiveTonic ?? lowestAtOrAbove(rootPc, bottom);
    const chords = progressionChords(parsed.steps, tonic, rootPc, intervals, effectiveChord === 'scale4' ? 4 : 3, effectiveInversion, top);
    // With Replace on, the range is emptied first, so only the notes that survive can block a tone
    const kept = replaceBar ? clearBar(notes, spanStart, span) : notes;
    const stamped: MelodicNote[] = [];
    // The roll keeps notes inside one bar: a chord crossing a bar line is struck again at it
    for (const { from, to, index } of splitAtBars(slices, STEPS)) {
      const step = spanStart + from;
      const length = to - from;
      for (const midi of chords[index]) {
        const pitch = pitchName(midi);
        // A tone already sounding at that pitch and time stays as it is
        if (kept.some((o) => o.pitch === pitch && overlaps(o, step, length))) continue;
        stamped.push({ id: newNoteId(), pitch, step, length });
      }
    }
    if (stamped.length === 0) {
      hint({ label: tr('Nothing to stamp: those chords already sound in this {0}', spanAll ? tr('clip') : tr('bar')), tone: 'warn' });
      return;
    }
    onChangeNotes((prev) => [...(replaceBar ? clearBar(prev, spanStart, span) : prev), ...stamped]);
    hint({ label: tr('{0} chords in {1} {2}{3}', parsed.steps.length, scaleRoot, scaleMode, spanAll ? tr(', over {0} bars', bars) : ''), value: progressionText.trim(), tone: 'active' });
    auditionPitch(stamped[0].pitch);
  };

  const handleCellClick = (pitch: string, { start: localStep, length }: Cell) => {
    const absStep = barOffset + localStep;
    let added = false;
    onChangeNotes((prev) => {
      // Remove if clicking an existing note occupying (pitch, absStep)
      const hit = prev.find(
        (n) => n.pitch === pitch && absStep >= n.step && absStep < n.step + n.length,
      );
      if (hit) {
        return prev.filter((n) => n.id !== hit.id);
      }
      added = true;
      const nextNote: MelodicNote = {
        id: newNoteId(),
        pitch,
        step: absStep,
        length,
      };
      return [...prev, nextNote];
    });
    if (added) auditionPitch(pitch);
  };

  const handleDeleteNote = (noteId: string) => {
    onChangeNotes((prev) => prev.filter((n) => n.id !== noteId));
  };

  /** A note length kept between one step and the end of the bar. */
  const resized = (note: Pick<MelodicNote, 'step'>, length: number) => {
    const room = STEPS - (note.step - barOffset);
    return roundStep(Math.max(Math.min(unit, room), Math.min(room, length)));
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
      stepWidth: width / STEPS,
      moved: false,
      group:
        mode === 'move' && selected.has(note.id) && selected.size > 1
          ? notes
              .filter((n) => selected.has(n.id))
              .map((n) => ({ id: n.id, step: n.step, midi: noteMidi(n.pitch) ?? 48, length: n.length }))
          : undefined,
    };
  };

  const newLength = (cell: Cell) => roundStep(Math.min(STEPS - cell.start, lastLenRef.current ?? cell.length));

  const addNote = (pitch: string, cell: Cell): MelodicNote | null => {
    const step = barOffset + cell.start;
    const length = newLength(cell);
    if (notes.some((n) => n.pitch === pitch && overlaps(n, step, length))) return null;
    const note: MelodicNote = { id: newNoteId(), pitch, step, length };
    onChangeNotes((prev) => [...prev, note]);
    auditionPitch(pitch);
    return note;
  };

  /** Chord tool: stamps `chordType` on `pitch`; resolves to the notes added, root first. */
  const stampChord = (pitch: string, cell: Cell): MelodicNote[] => {
    const rootMidi = noteMidi(pitch);
    if (rootMidi === null) return [];
    const step = barOffset + cell.start;
    const length = newLength(cell);
    const top = noteMidi(pitchRows[0]?.pitch) ?? Infinity;
    const hint = useHintStore.getState().setHint;
    // Name the chord from its root-position tones: wrapping a tone below the top row would turn it into an inversion
    let tones: number[] | null;
    let named: number[] | null;
    if (effectiveChord === 'scale3' || effectiveChord === 'scale4') {
      const intervals = SCALE_INTERVALS[scaleMode] ?? SCALE_INTERVALS.minor;
      named = scaleChordTones(rootMidi, rootPc, intervals, effectiveChord === 'scale3' ? 3 : 4);
      if (!named) {
        hint({ label: tr('{0} is not in the {1} {2} scale', pitch, scaleRoot, scaleMode), shortcut: tr('Press a highlighted row, or pick a fixed chord type'), tone: 'warn' });
        return [];
      }
      tones = effectiveInversion ? invertChord(named, effectiveInversion, top) : scaleChordTones(rootMidi, rootPc, intervals, effectiveChord === 'scale3' ? 3 : 4, top);
    } else {
      named = chordTones(rootMidi, effectiveChord);
      tones = effectiveInversion ? invertChord(named, effectiveInversion, top) : chordTones(rootMidi, effectiveChord, top);
    }
    if (!tones) return [];
    const quality = chordTypeLabel(named);
    if (quality) {
      const inv = effectiveInversion ? `, ${INVERSION_LABELS[effectiveInversion]}` : '';
      hint({ label: `${pitch} ${quality}${inv}`, value: tones.map(pitchName).join(' '), tone: 'active' });
    }
    const stamped = tones
      .map((midi): MelodicNote => ({ id: newNoteId(), pitch: pitchName(midi), step, length }))
      // A tone already sounding at that pitch and time stays as it is
      .filter((n) => !notes.some((o) => o.pitch === n.pitch && overlaps(o, step, length)));
    if (stamped.length === 0) return [];
    onChangeNotes((prev) => [...prev, ...stamped]);
    for (const n of stamped) auditionPitch(n.pitch);
    return stamped;
  };

  // Draw: press places a note, dragging right stretches it in the same gesture. Paint: drag lays a run of notes.
  const beginDraw = (e: React.PointerEvent, pitch: string, cell: Cell) => {
    if (e.button === 2) {
      // Right button erases in every tool; dragging on keeps erasing the notes it passes over
      erasingRef.current = true;
      const absStep = barOffset + cell.start;
      const hit = notes.find((n) => n.pitch === pitch && absStep >= n.step && absStep < n.step + n.length);
      if (hit) handleDeleteNote(hit.id);
      return;
    }
    if (e.button !== 0 || tool === 'slice') return;
    if (tool === 'select') {
      rowsRef.current?.setPointerCapture(e.pointerId);
      setMarquee({ x0: e.clientX, y0: e.clientY, x1: e.clientX, y1: e.clientY });
      if (!e.shiftKey) setSelected(new Set());
      return;
    }
    if (tool === 'paint') {
      paintingRef.current = true;
      addNote(pitch, cell);
      return;
    }
    if (tool === 'chord') {
      const [root, ...rest] = stampChord(pitch, cell);
      if (!root) return;
      startDrag(e, 'resize', root);
      if (dragRef.current) dragRef.current.siblings = rest.map((n) => n.id);
      return;
    }
    const note = addNote(pitch, cell);
    if (note) startDrag(e, 'resize', note);
  };

  const sliceNote = (e: React.PointerEvent, note: MelodicNote) => {
    const rect = (e.currentTarget.parentElement as HTMLElement).getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * STEPS;
    // The step line nearest to the pointer
    const at = barOffset + cells.reduce((best, c) => (Math.abs(c.start - x) < Math.abs(best - x) ? c.start : best), 0);
    if (at <= note.step || at >= note.step + note.length) return;
    onChangeNotes((prev) => prev.flatMap((n) =>
        n.id === note.id
          ? [
              { ...n, length: roundStep(at - n.step) },
              { ...n, offset: undefined, id: newNoteId(), step: at, length: roundStep(n.step + n.length - at) },
            ]
          : [n],
      ));
  };

  // Keyboard editing of the focused note (or the whole selection): arrows move, Shift+arrows change length,
  // Alt+Up/Down velocity, Delete removes. Handled keys stay here so global shortcuts (Delete = delete clip) don't fire.
  const onNoteKey = (e: React.KeyboardEvent, note: MelodicNote) => {
    const ids = selected.has(note.id) ? selected : new Set([note.id]);
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      onChangeNotes((prev) => prev.filter((n) => !ids.has(n.id)));
      setSelected(new Set());
      return;
    }
    const dx = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    const dy = e.key === 'ArrowUp' ? 1 : e.key === 'ArrowDown' ? -1 : 0;
    if (!dx && !dy) return;
    e.preventDefault();
    e.stopPropagation();
    const targets = notes.filter((n) => ids.has(n.id));
    const lo = Math.min(...targets.map((n) => n.step - barOffset));
    const hi = Math.max(...targets.map((n) => n.step - barOffset + n.length));
    const patchOf = (n: MelodicNote): Partial<MelodicNote> | null => {
      if (e.altKey && dy) return { velocity: Math.round(Math.max(0.05, Math.min(1, (n.velocity ?? 1) + dy * 0.1)) * 100) / 100 };
      if (e.shiftKey && dx) return { length: resized(n, n.length + dx * unit) };
      if (dx) return lo + dx * unit < -EPS || hi + dx * unit > STEPS + EPS ? null : { step: roundStep(n.step + dx * unit) };
      const midi = noteMidi(n.pitch);
      return midi === null ? null : { pitch: pitchName(midi + dy) };
    };
    if (!e.altKey && !e.shiftKey && dy) {
      const midi = noteMidi(note.pitch);
      if (midi !== null) auditionPitch(pitchName(midi + dy));
    }
    onChangeNotes((prev) => prev.map((n) => {
        if (!ids.has(n.id)) return n;
        const patch = patchOf(n);
        return patch ? { ...n, ...patch } : n;
      }));
    // a pitch change remounts the note in another row: keep keyboard focus on it
    requestAnimationFrame(() =>
      rowsRef.current?.querySelector<HTMLElement>(`[data-note-id="${note.id}"]`)?.focus(),
    );
  };

  // Tool letters and Ctrl+A while focus is inside the piano roll
  const onRollKey = (e: React.KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input, select, textarea')) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      setTool('select');
      setSelected(new Set(notes.filter((n) => n.step >= barOffset && n.step < barOffset + STEPS).map((n) => n.id)));
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const hit = tools.find((t) => t.key.toLowerCase() === e.key.toLowerCase());
    if (hit) {
      e.preventDefault();
      e.stopPropagation();
      setTool(hit.id);
    } else if (e.key === 'Escape' && selected.size) {
      e.stopPropagation();
      setSelected(new Set());
    }
  };

  // A drag draws a ramp: steps the pointer skipped between two samples get interpolated values
  const setVelocityAt = (e: React.PointerEvent<HTMLDivElement>, fresh = false) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const local = Math.max(0, Math.min(STEPS - 1, Math.floor(((e.clientX - rect.left) / rect.width) * STEPS)));
    const step = barOffset + local;
    const velocity = Math.round(Math.max(0.05, Math.min(1, 1 - (e.clientY - rect.top) / rect.height)) * 100) / 100;
    const prev = fresh ? null : lastVelRef.current;
    lastVelRef.current = { step, velocity };
    const ramp = prev ? rampVelocities(prev.step, prev.velocity, step, velocity) : new Map([[step, velocity]]);
    useHintStore.getState().setHint({ label: tr('Note velocity'), value: `${Math.round(velocity * 100)}%`, shortcut: tr('Drag across notes to draw a ramp'), tone: 'active' });
    const at = (n: MelodicNote) => Math.floor(n.step + EPS);
    if (!notes.some((n) => ramp.has(at(n)))) return;
    onChangeNotes((all) => all.map((n) => (ramp.has(at(n)) ? { ...n, velocity: ramp.get(at(n)) } : n)));
  };

  const onDragMove = (e: React.PointerEvent) => {
    if (marquee) {
      setMarquee({ ...marquee, x1: e.clientX, y1: e.clientY });
      return;
    }
    const drag = dragRef.current;
    if (!drag) return;
    const dSteps = Math.round((e.clientX - drag.startX) / drag.stepWidth / unit) * unit;
    const dRows = Math.round((e.clientY - drag.startY) / rowHeight);
    if (drag.group) {
      if (dSteps === 0 && dRows === 0 && !drag.moved) return;
      drag.moved = true;
      const lo = Math.min(...drag.group.map((g) => g.step - barOffset));
      const hi = Math.max(...drag.group.map((g) => g.step - barOffset + g.length));
      const ds = Math.max(-lo, Math.min(STEPS - hi, dSteps));
      const byId = new Map(drag.group.map((g) => [g.id, g]));
      onChangeNotes((prev) => prev.map((n) => {
          const g = byId.get(n.id);
          return g ? { ...n, step: roundStep(g.step + ds), pitch: pitchName(g.midi - dRows) } : n;
        }));
      return;
    }
    if (drag.mode === 'resize') {
      const length = resized({ step: drag.origStep }, drag.origLen + dSteps);
      const ids = new Set([drag.noteId, ...(drag.siblings ?? [])]);
      onChangeNotes((prev) => prev.map((n) => (ids.has(n.id) && n.length !== length ? { ...n, length } : n)));
      return;
    }
    if (dSteps === 0 && dRows === 0 && !drag.moved) return;
    drag.moved = true;
    const step = roundStep(Math.max(barOffset, Math.min(barOffset + STEPS - drag.origLen, drag.origStep + dSteps)));
    const row = pitchRows[Math.max(0, Math.min(pitchRows.length - 1, drag.origRow + dRows))];
    const current = notes.find((n) => n.id === drag.noteId);
    if (!current || !row || (current.step === step && current.pitch === row.pitch)) return;
    if (current.pitch !== row.pitch) auditionPitch(row.pitch);
    onChangeNotes((prev) => prev.map((n) => (n.id === drag.noteId ? { ...n, step, pitch: row.pitch } : n)));
  };

  const endDrag = () => {
    if (marquee) {
      const box = {
        left: Math.min(marquee.x0, marquee.x1),
        right: Math.max(marquee.x0, marquee.x1),
        top: Math.min(marquee.y0, marquee.y1),
        bottom: Math.max(marquee.y0, marquee.y1),
      };
      const hits = [...(rowsRef.current?.querySelectorAll<HTMLElement>('[data-note-id]') ?? [])]
        .filter((el) => {
          const r = el.getBoundingClientRect();
          return r.left < box.right && r.right > box.left && r.top < box.bottom && r.bottom > box.top;
        })
        .map((el) => el.dataset.noteId!);
      setSelected((prev) => new Set([...prev, ...hits]));
      setMarquee(null);
      return;
    }
    const drag = dragRef.current;
    dragRef.current = null;
    // Stretching or clicking a note picks up its length for the next one
    const note = drag && notes.find((n) => n.id === drag.noteId);
    if (note && (drag.mode === 'resize' || !drag.moved)) lastLenRef.current = note.length;
  };


  const runNoteTool = (tool: NoteTool) => {
    const hint = useHintStore.getState().setHint;
    const label = tr(NOTE_TOOLS.find((t) => t.id === tool)!.label);
    const scale = rootPc < 0 ? undefined : new Set((SCALE_INTERVALS[scaleMode] ?? SCALE_INTERVALS.minor).map((i) => (rootPc + i) % 12));
    const result = applyNoteTool(notes, selected, tool, { barSteps: STEPS, bars, wholeSteps: !snappable, scale });
    if ('error' in result) {
      const why = {
        'too-long': tr('Not enough bars: notes would end after the Clip. Make the Grid longer or select fewer notes'),
        'too-fine': tr('The notes would get shorter than one step'),
        overlap: tr('Notes of the same pitch would overlap. Select more or fewer notes'),
        'no-scale': tr('Pick a scale next to Scale first'),
      }[result.error];
      hint({ label, shortcut: why, tone: 'warn' });
      return;
    }
    onChangeNotes(() => result.notes);
    const notice = result.shortened
      ? tr('{0} notes were shortened at a bar line', result.shortened)
      : result.merged
        ? tr('{0} notes now sounded the same and were merged', result.merged)
        : selected.size ? tr('Selected notes') : tr('All notes');
    hint({ label, shortcut: notice, tone: result.shortened || result.merged ? 'warn' : 'active' });
  };
  // The command palette runs these from outside the roll
  const runRef = useRef(runNoteTool);
  runRef.current = runNoteTool;
  useEffect(() => {
    const onTool = (e: Event) => {
      // Not while a Variation is only being tried out
      if (scrollRef.current?.closest('[inert]')) return;
      e.preventDefault();
      runRef.current((e as CustomEvent<NoteTool>).detail);
    };
    window.addEventListener(NOTE_TOOL_EVENT, onTool);
    return () => window.removeEventListener(NOTE_TOOL_EVENT, onTool);
  }, []);

  // The playhead arrives in whole steps: light the column it falls in
  const isPlaying = (cell: Cell) => activeStep !== null && activeStep > cell.start - EPS && activeStep < cell.start + cell.length - EPS;

  const handleClear = () => {
    const barEnd = barOffset + STEPS;
    onChangeNotes((prev) => prev.filter((n) => n.step < barOffset || n.step >= barEnd));
  };

  const notesByPitch = useMemo(() => {
    const map = new Map<string, MelodicNote[]>();
    const barEnd = barOffset + STEPS;
    for (const note of notes) {
      if (note.step < barOffset || note.step >= barEnd) continue;
      const list = map.get(note.pitch) ?? [];
      list.push(note);
      map.set(note.pitch, list);
    }
    return map;
  }, [notes, barOffset]);

  const ghostsByPitch = useMemo(() => {
    const map = new Map<string, GhostNote[]>();
    for (const g of ghosts ?? []) {
      const midi = noteMidi(g.pitch);
      if (midi === null) continue;
      const key = pitchName(midi);
      const list = map.get(key) ?? [];
      list.push(g);
      map.set(key, list);
    }
    return map;
  }, [ghosts]);

  return (
    <div className="flex-1 flex flex-col min-h-[320px] overflow-hidden select-none" onKeyDown={onRollKey}>
      {/* Toolbar */}
      <div className="shrink-0 px-3 py-1.5 bg-[var(--surface-1)] border-b border-transparent flex flex-wrap items-center justify-between gap-2 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <RollSelect
            label={tr('Tool')}
            value={tool}
            onChange={(v) => {
              setTool(v as Tool);
              // Back to the notes, so the tool letters work straight away
              scrollRef.current?.focus({ preventScroll: true });
            }}
          >
            {tools.map((t) => (
              <option key={t.id} value={t.id} title={tr(t.hint)} className={OPTION}>
                {`${tr(t.label)} (${t.key})`}
              </option>
            ))}
          </RollSelect>
          {snappable && (
            <RollSelect
              label={tr('Step')}
              value={`${snapValue}:${snapFeel}`}
              onChange={(v) => {
                const [value, feel] = v.split(':');
                pickSnap(Number(value) as NoteValue, feel as StepFeel);
              }}
            >
              {FEEL_IDS.map((feel) => (
                <optgroup key={feel} label={feel[0].toUpperCase() + feel.slice(1)}>
                  {NOTE_VALUES.filter((v) => v > 1 || feel === 'straight').map((v) => (
                    <option key={v} value={`${v}:${feel}`} className={OPTION}>
                      {tr(describeResolution(resolutionOf(v, feel)).label)}
                    </option>
                  ))}
                </optgroup>
              ))}
            </RollSelect>
          )}
          {tool === 'chord' && (
            <select
              aria-label={tr('Chord type')}
              value={effectiveChord}
              onChange={(e) => setChordType(e.target.value as typeof chordType)}
              className="studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-amber-300 focus:outline-none focus:border-amber-400/70 cursor-pointer"
            >
              {rootPc >= 0 && (
                <optgroup label={tr('In {0} {1}', scaleRoot, scaleMode)}>
                  <option value="scale3" className="bg-[var(--surface-2)] text-zinc-100">
                    {tr('Scale triad')}
                  </option>
                  <option value="scale4" className="bg-[var(--surface-2)] text-zinc-100">
                    {tr('Scale 7th')}
                  </option>
                </optgroup>
              )}
              <optgroup label={tr('Fixed')}>
                {CHORD_TYPES.map((c) => (
                  <option key={c.id} value={c.id} className="bg-[var(--surface-2)] text-zinc-100">
                    {tr(c.label)}
                  </option>
                ))}
              </optgroup>
            </select>
          )}
          {tool === 'chord' && (
            <select
              aria-label={tr('Chord inversion')}
              value={effectiveInversion}
              onChange={(e) => setInversion(Number(e.target.value))}
              className="studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-amber-300 focus:outline-none focus:border-amber-400/70 cursor-pointer"
            >
              {INVERSION_LABELS.slice(0, chordSize).map((label, i) => (
                <option key={label} value={i} className="bg-[var(--surface-2)] text-zinc-100">
                  {label}
                </option>
              ))}
            </select>
          )}
          {tool === 'chord' && rootPc >= 0 && (
            <div className="flex items-center gap-1">
              <input
                aria-label={tr('Chord progression')}
                list="chord-progression-presets"
                value={progressionText}
                onChange={(e) => setProgressionText(e.target.value)}
                onKeyDown={(e) => {
                  e.stopPropagation();
                  if (e.key === 'Enter') stampProgression();
                }}
                spellCheck={false}
                placeholder={tr('I*2 V vi IV')}
                className="studio-well border border-white/10 rounded px-1.5 py-0.5 w-28 text-[11px] font-mono text-amber-300 focus:outline-none focus:border-amber-400/70"
              />
              <select
                aria-label={tr('Progression root octave')}
                value={effectiveTonic ?? ''}
                onChange={(e) => setProgressionTonic(Number(e.target.value))}
                title={tr('Octave of the progression\'s tonic')}
                className="studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-amber-300 focus:outline-none focus:border-amber-400/70 cursor-pointer"
              >
                {tonicOptions.map((m) => (
                  <option key={m} value={m} className="bg-[var(--surface-2)] text-zinc-100">
                    {tr('Root {0}', pitchName(m).toUpperCase())}
                  </option>
                ))}
              </select>
              <datalist id="chord-progression-presets">
                {PROGRESSION_PRESETS.map((p) => (
                  <option key={p} value={p} />
                ))}
              </datalist>
              {bars > 1 && (
                <select
                  aria-label={tr('Progression span')}
                  value={spanAll ? 'clip' : 'bar'}
                  onChange={(e) => setSpanClip(e.target.value === 'clip')}
                  title={tr('Spread the progression over the visible bar or the whole clip')}
                  className="studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-amber-300 focus:outline-none focus:border-amber-400/70 cursor-pointer"
                >
                  <option value="bar" className="bg-[var(--surface-2)] text-zinc-100">
                    {tr('This bar')}
                  </option>
                  <option value="clip" className="bg-[var(--surface-2)] text-zinc-100">
                    {tr('All {0} bars', bars)}
                  </option>
                </select>
              )}
              <button
                type="button"
                onClick={stampProgression}
                title={tr('Stamp this progression across {0} (Enter). Add *2 to give a chord twice the length, e.g. I*2 V vi IV', spanAll ? tr('the whole clip') : tr('the visible bar'))}
                className="px-2 py-1 rounded text-[11px] font-semibold text-zinc-950 bg-amber-400 hover:bg-amber-300 cursor-pointer"
              >
                {spanAll ? tr('Stamp clip') : tr('Stamp bar')}
              </button>
              <label className="flex items-center gap-1 text-[11px] font-semibold text-zinc-400 cursor-pointer">
                <input
                  type="checkbox"
                  aria-label={spanAll ? tr('Replace clip contents') : tr('Replace bar contents')}
                  checked={replaceBar}
                  onChange={(e) => setReplaceBar(e.target.checked)}
                  className="cursor-pointer"
                />
                {tr('Replace')}
              </label>
            </div>
          )}
          <RollSelect
            label={tr('Change')}
            value=""
            onChange={(v) => {
              runNoteTool(v as NoteTool);
              scrollRef.current?.focus({ preventScroll: true });
            }}
          >
            <option value="" disabled className={OPTION}>
              {selected.size ? tr('Selected notes') : tr('All notes')}
            </option>
            {NOTE_TOOLS.map((t) => (
              <option key={t.id} value={t.id} disabled={t.id === 'scale' && rootPc < 0} className={OPTION}>
                {tr(t.label)}
              </option>
            ))}
          </RollSelect>
          <RollSelect label={tr('Range')} value={baseOctave} onChange={(v) => setBaseOctave(Number(v))}>
            {Array.from({ length: MAX_BASE_OCTAVE - MIN_BASE_OCTAVE + 1 }, (_, i) => MIN_BASE_OCTAVE + i).map((o) => (
              <option key={o} value={o} className={OPTION}>
                {`C${o}–B${o + VISIBLE_OCTAVES - 1}`}
              </option>
            ))}
          </RollSelect>
          <RollSelect label={tr('Rows')} value={rowHeight} onChange={(v) => applyRowHeight(Number(v))}>
            {ROW_HEIGHTS.map((h, i) => (
              <option key={h} value={h} className={OPTION}>
                {tr(ROW_LABELS[i])}
              </option>
            ))}
          </RollSelect>

          {/* Scale Highlight selector */}
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold text-zinc-400">
              {tr('Scale')}
            </span>
            <select
              aria-label={tr('Scale highlight root')}
              value={scaleRoot}
              onChange={(e) => setScaleRoot(e.target.value)}
              className="studio-well border border-white/10 rounded px-1.5 py-0.5 text-[11px] font-mono text-zinc-200 focus:outline-none focus:border-amber-400/70 cursor-pointer"
            >
              <option value="off" className="bg-[var(--surface-2)]">{tr('Off')}</option>
              {ROOT_LABELS.map((r) => (
                <option key={r.label} value={r.label} className="bg-[var(--surface-2)]">
                  {r.label}
                </option>
              ))}
            </select>
            {scaleRoot !== 'off' && (
              <select
                aria-label={tr('Scale highlight mode')}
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
          {preview !== undefined && (
          <code
            title={preview || tr('Empty clip')}
            className="font-mono text-[11px] text-sky-200 studio-well border border-transparent rounded px-1.5 py-0.5 max-w-[320px] truncate"
          >
            {preview ? `note("${preview}")` : tr('empty')}
          </code>
          )}
          <span title={tr(tools.find((t) => t.id === tool)?.hint ?? '')} className="min-w-0 truncate text-[11px] text-zinc-500">
            {tr(tools.find((t) => t.id === tool)?.hint ?? '')}. {tr('Right-click or right-drag erases notes.')}
          </span>
          <button
            type="button"
            onClick={handleClear}
            className="studio-btn px-2 py-1 rounded text-[11px] font-medium text-zinc-300 hover:text-rose-200 cursor-pointer"
          >
            {tr('Clear')}
          </button>
        </div>
      </div>

      {/* Piano Roll Grid */}
      <div ref={scrollRef} tabIndex={-1} className="screen flex-1 overflow-auto outline-none">
        <div className="flex flex-col" style={{ minWidth: Math.max(580, 56 + cells.length * 16) }}>
          {/* Sticky step numbers header */}
          <div className="sticky top-0 z-20 flex bg-[var(--surface-1)] border-b border-transparent">
            <div className="w-14 shrink-0 border-r border-transparent px-2 py-1 text-[11px] text-zinc-500">
              {tr('Key')}
            </div>
            <div
              ref={gridAreaRef}
              className="flex-1 grid"
              style={{ gridTemplateColumns: columns }}
            >
              {cells.map((cell, stepIdx) => {
                const isPlayhead = isPlaying(cell);
                const isBeatStart = opensBeat(stepIdx);
                return (
                  <div
                    key={stepIdx}
                    className={`text-center font-mono text-[11px] py-1 border-r border-transparent tabular-nums ${
                      isPlayhead
                        ? 'bg-amber-500/25 text-amber-200 font-bold'
                        : isBeatStart
                          ? 'text-zinc-300'
                          : 'text-zinc-500'
                    }`}
                  >
                    {cells.length <= 32 || isBeatStart ? stepIdx + 1 : ''}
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
            // Right button erases; Shift+Right-Click keeps the browser's own menu
            onContextMenu={(e) => !e.shiftKey && e.preventDefault()}
          >
            {marquee && (
              <div
                aria-hidden
                className="fixed z-30 border border-amber-400 bg-amber-400/12 pointer-events-none"
                style={{
                  left: Math.min(marquee.x0, marquee.x1),
                  top: Math.min(marquee.y0, marquee.y1),
                  width: Math.abs(marquee.x1 - marquee.x0),
                  height: Math.abs(marquee.y1 - marquee.y0),
                }}
              />
            )}
            {pitchRows.map((row) => {
              const rowNotes = notesByPitch.get(row.pitch) ?? [];
              const inScale = inScaleSet ? inScaleSet.has(row.pc) : true;
              const isRoot = row.pc === rootPc;

              return (
                <div
                  key={row.pitch}
                  className="flex border-b border-white/[0.045]"
                  style={{ height: rowHeight }}
                >
                  {/* Piano key label (click to audition pitch) */}
                  <button
                    type="button"
                    aria-label={tr('Audition {0}', row.label)}
                    onClick={() => auditionPitch(row.pitch)}
                    title={tr('Click to audition {0}', row.label)}
                    className={`w-14 shrink-0 border-r border-transparent px-2 flex items-center justify-between font-mono text-[11px] cursor-pointer transition-colors hover:bg-amber-500/20 hover:text-white ${
                      row.isBlack
                        ? 'bg-[var(--pr-key-black,#0e1015)] text-zinc-500'
                        : 'bg-[var(--pr-key-white,#1c2028)] text-[var(--pr-key-ink,var(--color-zinc-200))]'
                    } ${!inScale ? 'opacity-45' : ''}`}
                  >
                    {showLabels && <span>{row.label}</span>}
                    {isRoot && (
                      <span
                        className="w-1.5 h-1.5 rounded-full bg-amber-400"
                        title={tr('Scale root')}
                      />
                    )}
                  </button>

                  {/* Step cells + positioned note bars */}
                  <div className="flex-1 relative">
                    <div
                      className="absolute inset-0 grid"
                      style={{ gridTemplateColumns: columns }}
                    >
                      {cells.map((cell, stepIdx) => {
                        const isPlayhead = isPlaying(cell);
                        const beatAlt = beatOf(cell) % 2 === 1;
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
                            aria-label={tr('{0} step {1}', row.label, stepIdx + 1)}
                            onPointerDown={(e) => beginDraw(e, row.pitch, cell)}
                            onPointerEnter={() => paintingRef.current && addNote(row.pitch, cell)}
                            // keyboard activation only (detail 0); pointer presses draw via onPointerDown
                            onClick={(e) => e.detail === 0 && handleCellClick(row.pitch, cell)}
                            className={`h-full border-r cursor-pointer touch-none transition-colors hover:bg-amber-400/12 ${
                              opensBeat(stepIdx + 1)
                                ? 'border-transparent'
                                : 'border-white/[0.045]'
                            } ${bgClass}`}
                          />
                        );
                      })}
                    </div>

                    {/* Ghost notes of other tracks: faint, below the clip's own notes, never hit */}
                    {(ghostsByPitch.get(row.pitch) ?? []).map((g) => (
                      <div
                        key={g.id}
                        aria-hidden
                        data-ghost-note
                        className="absolute top-0.5 bottom-0.5 rounded-[3px] pointer-events-none"
                        style={{
                          left: `calc(${(g.step / STEPS) * 100}% + 1px)`,
                          width: `calc(${(g.length / STEPS) * 100}% - 2px)`,
                          backgroundColor: g.color,
                          opacity: 0.15,
                        }}
                      />
                    ))}

                    {/* Active notes on this pitch row */}
                    {rowNotes.map((note) => {
                      const localStep = note.step - barOffset;
                      // A strummed note is drawn where it sounds
                      const late = Math.max(0, Math.min(note.offset ?? 0, note.length - 0.25)) || 0;
                      const leftPct = ((localStep + late) / STEPS) * 100;
                      const widthPct = ((note.length - late) / STEPS) * 100;
                      const isSounding =
                        activeStep !== null &&
                        activeStep >= localStep &&
                        activeStep < localStep + note.length;

                      return (
                        <div
                          key={note.id}
                          onPointerDown={(e) => {
                            if (e.button === 2) {
                              erasingRef.current = true;
                              handleDeleteNote(note.id);
                              return;
                            }
                            if (e.button !== 0) return;
                            if (tool === 'slice') return sliceNote(e, note);
                            if (tool === 'select' && (e.shiftKey || !selected.has(note.id))) {
                              setSelected((prev) => {
                                const next = new Set(e.shiftKey ? prev : []);
                                if (e.shiftKey && next.has(note.id)) next.delete(note.id);
                                else next.add(note.id);
                                return next;
                              });
                              if (e.shiftKey) return;
                            }
                            startDrag(e, 'move', note);
                          }}
                          onPointerEnter={(e) => {
                            if (e.buttons === 0) erasingRef.current = false;
                            else if (erasingRef.current) handleDeleteNote(note.id);
                          }}
                          tabIndex={0}
                          data-note-id={note.id}
                          role="button"
                          aria-label={tr('{0} at step {1}, {2} steps, velocity {3}%. Arrows move, Shift plus arrows change length, Alt plus up or down changes velocity, Delete removes.', row.label, readable(localStep + 1), readable(note.length), Math.round((note.velocity ?? 1) * 100))}
                          onKeyDown={(e) => onNoteKey(e, note)}
                          style={{
                            opacity: 0.45 + 0.55 * (note.velocity ?? 1),
                            left: `calc(${leftPct}% + 1px)`,
                            width: `calc(${widthPct}% - 2px)`,
                            backgroundColor: track.color,
                            boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.32)',
                          }}
                          title={tr('{0}, step {1}, {2} steps, velocity {3}%. Drag to move, right-click or right-drag to erase, drag the right edge to resize.', row.label, readable(localStep + 1), readable(note.length), Math.round((note.velocity ?? 1) * 100))}
                          className={`absolute top-0.5 bottom-0.5 rounded-[3px] border flex items-center justify-between px-1.5 text-[11px] font-mono font-bold text-zinc-950 touch-none z-10 overflow-hidden focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-amber-400 ${tool === 'slice' ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'} ${
                            selected.has(note.id) ? 'border-amber-400 ring-2 ring-amber-400' : isSounding ? 'border-white' : 'border-black/30'
                          }`}
                        >
                          {showLabels && (
                            <span className="truncate pointer-events-none">
                              {row.label}
                            </span>
                          )}
                          {/* Right edge resize handle */}
                          <div
                            role="slider"
                            aria-label={tr('Resize {0} note length', row.label)}
                            aria-valuemin={readable(Math.min(unit, STEPS - localStep))}
                            aria-valuemax={readable(STEPS - localStep)}
                            aria-valuenow={readable(note.length)}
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
          {showVelocity && (
          <div className="sticky bottom-0 z-20 flex h-16 bg-[var(--surface-1)] border-t border-white/10">
            <div className="w-14 shrink-0 px-2 py-1 text-[11px] text-zinc-500">{tr('Velocity')}</div>
            <div
              role="group"
              aria-label={tr('Note velocity. Drag over a note\'s start to set it.')}
              className="flex-1 relative cursor-ns-resize touch-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture(e.pointerId);
                setVelocityAt(e, true);
              }}
              onPointerMove={(e) => e.buttons === 1 && setVelocityAt(e)}
              {...hintProps(tr('Note velocity'), { shortcut: tr('Drag across notes to draw a ramp') })}
            >
              {notes
                .filter((n) => n.step >= barOffset && n.step < barOffset + STEPS)
                .map((n) => (
                  <div
                    key={n.id}
                    className="absolute bottom-1 w-[3px] -ml-px pointer-events-none"
                    style={{
                      left: `calc(${((n.step - barOffset + Math.min(0.5, n.length / 2)) / STEPS) * 100}%)`,
                      height: `calc(${(n.velocity ?? 1) * 100}% - 8px)`,
                      backgroundColor: track.color,
                    }}
                  />
                ))}
            </div>
          </div>
          )}
        </div>
      </div>
    </div>
  );
};
