import { create } from 'zustand';
import { compileProject } from '../compiler/compileProject';
import { drumSound, recordNote, trackDrum, voiceProject, type RecordRefusal } from '../compiler/recordNotes';
import { barQuarters, timeSignature } from '../compiler/timeSignature';
import { listenToMidi, parseNote } from '../engine/midiLearn';
import { strudelEngine } from '../engine/strudelEngine';
import { tr } from '../i18n';
import { detectTrackGridKind } from '../types/project';
import { nextEditJoins } from './history';
import { useHintStore } from './useHintStore';
import { makeId, useProjectStore } from './useProjectStore';

/** The computer keys as a piano, by their place on the keyboard: semitones above the octave's C. */
export const PIANO_KEYS: Record<string, number> = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11, KeyK: 12, KeyO: 13, KeyL: 14,
};
/** On a drum Track the home row plays these instead. */
const DRUM_KEYS: Record<string, string> = { KeyA: 'bd', KeyS: 'sd', KeyD: 'hh', KeyF: 'oh', KeyG: 'cp', KeyH: 'lt', KeyJ: 'ht', KeyK: 'cr', KeyL: 'rd' };

interface KeyboardState {
  /** The keys play the selected Track instead of running shortcuts. */
  on: boolean;
  octave: number;
  record: 'off' | 'countin' | 'on';
  metronome: boolean;
  countIn: boolean;
}

export const useKeyboardStore = create<KeyboardState>(() => ({ on: false, octave: 3, record: 'off', metronome: false, countIn: true }));
const set = useKeyboardStore.setState;

interface Held {
  trackId: string;
  note: number | string;
  velocity?: number;
  /** Where in the Arrangement it was struck, in bars; unset when it is not being recorded. */
  start?: number;
}

const held = new Map<string, Held>();
/** The project as the running take left it, so that one take is one undo step. */
let taken: object | null = null;
let playing = false;

/** Where the playhead is, in bars of the Arrangement. */
const arrangementBar = () => {
  const { project } = useProjectStore.getState();
  return (project.loopEnabled ? project.loopStart : 0) + strudelEngine.position();
};

function sound(trackId: string, note: number | string) {
  const { project } = useProjectStore.getState();
  const track = project.tracks.find((t) => t.id === trackId);
  const voice = track && voiceProject(project, track, note);
  if (!voice) return;
  const cps = project.bpm / (60 * barQuarters(project.beatsPerCycle));
  void strudelEngine.playVoice(compileProject(voice).runtimeCode, cps).catch((err) => console.warn('[keyboard]', err));
}

/** A key goes down: `id` names the key, so that letting go finds it again. */
export function noteOn(id: string, note: number | string, velocity?: number) {
  const { project, selectedTrackId } = useProjectStore.getState();
  const track = project.tracks.find((t) => t.id === selectedTrackId);
  if (held.has(id) || !track) return;
  if (typeof note === 'string') note = trackDrum(track, note);
  held.set(id, { trackId: selectedTrackId, note, velocity, start: playing && useKeyboardStore.getState().record === 'on' ? arrangementBar() : undefined });
  sound(selectedTrackId, note);
}

const REFUSALS: Record<RecordRefusal, () => string> = {
  clip: () => tr('This Clip is not a Grid, so nothing is recorded into it. Make it editable in the Clip Editor'),
  range: () => tr('The playhead is outside the Arrangement'),
};

export function noteOff(id: string) {
  const key = held.get(id);
  held.delete(id);
  if (key?.start === undefined) return;
  const { project, selectedClipId, structureVersion } = useProjectStore.getState();
  let end = arrangementBar();
  // Let go after the loop started again: the note ends with its bar
  if (end <= key.start) end = Math.floor(key.start) + 1;
  const result = recordNote(project, key.trackId, { start: key.start, end, note: key.note, velocity: key.velocity }, makeId);
  if ('refused' in result) {
    useHintStore.getState().setHint({ label: tr('Not recorded'), shortcut: REFUSALS[result.refused](), tone: 'warn' });
    return;
  }
  if (result.project === project) return;
  nextEditJoins(project === taken);
  useProjectStore.setState({ project: result.project, selectedClipId, structureVersion: structureVersion + 1 });
  taken = useProjectStore.getState().project;
  nextEditJoins(false);
}

const releaseAll = () => [...held.keys()].forEach(noteOff);

/** A MIDI key on the selected Track: drums go by the General MIDI key, anything else by its pitch. */
function midiNote(data: Uint8Array) {
  const message = parseNote(data);
  if (!message || !useKeyboardStore.getState().on) return;
  const id = `midi:${message.channel}:${message.note}`;
  if (!message.velocity) return noteOff(id);
  const { project, selectedTrackId } = useProjectStore.getState();
  const track = project.tracks.find((t) => t.id === selectedTrackId);
  if (!track) return;
  const note = detectTrackGridKind(track) === 'drums' ? drumSound(message.note) : message.note;
  if (note !== null) noteOn(id, note, Math.round((message.velocity / 127) * 100) / 100);
}

let stopMidi: (() => void) | null = null;

export function toggleKeyboard(on = !useKeyboardStore.getState().on) {
  set({ on });
  if (!on) {
    stopRecording();
    releaseAll();
    stopMidi?.();
    stopMidi = null;
    return;
  }
  // Without MIDI, or with it refused, the computer keys still play
  if (!stopMidi && 'requestMIDIAccess' in navigator) {
    void listenToMidi(midiNote).then(
      (stop) => {
        if (useKeyboardStore.getState().on) stopMidi = stop;
        else stop();
      },
      () => {},
    );
  }
}

/** A computer key while the keyboard is on. Returns false for a key that is not part of it. */
export function computerKey(code: string, down: boolean): boolean {
  if (code === 'KeyZ' || code === 'KeyX') {
    if (down) set(({ octave }) => ({ octave: Math.max(1, Math.min(6, octave + (code === 'KeyZ' ? -1 : 1))) }));
    return true;
  }
  if (!(code in PIANO_KEYS)) return false;
  if (!down) {
    noteOff(code);
    return true;
  }
  const { project, selectedTrackId } = useProjectStore.getState();
  const track = project.tracks.find((t) => t.id === selectedTrackId);
  if (!track) return true;
  if (detectTrackGridKind(track) === 'drums') {
    if (code in DRUM_KEYS) noteOn(code, DRUM_KEYS[code]);
  } else noteOn(code, 12 * (useKeyboardStore.getState().octave + 1) + PIANO_KEYS[code]);
  return true;
}

let countInTimers: number[] = [];

function stopRecording() {
  countInTimers.forEach(clearTimeout);
  countInTimers = [];
  releaseAll();
  taken = null;
  set({ record: 'off' });
}

/** The record button: at once while playing; otherwise playback starts with it, after one bar of clicks if wanted. */
export function toggleNoteRecording(play: () => void) {
  const { record, countIn } = useKeyboardStore.getState();
  if (record !== 'off') return stopRecording();
  if (playing) return set({ record: 'on' });
  set({ record: countIn ? 'countin' : 'on' });
  if (!countIn) return play();
  const { project } = useProjectStore.getState();
  const { beats } = timeSignature(project);
  const beatMs = (barQuarters(project.beatsPerCycle) * 60_000) / project.bpm / beats;
  // Audio may only start from the press itself
  void strudelEngine.unlockAudio().then(() => {
    if (useKeyboardStore.getState().record !== 'countin') return;
    countInTimers = Array.from({ length: beats }, (_, i) => window.setTimeout(() => strudelEngine.click(i === 0), i * beatMs));
    countInTimers.push(
      window.setTimeout(() => {
        set({ record: 'on' });
        play();
      }, beats * beatMs),
    );
  });
}

strudelEngine.subscribeStatus((status) => {
  if (playing && !status.isPlaying && useKeyboardStore.getState().record === 'on') stopRecording();
  playing = status.isPlaying;
});

let lastBeat = -1;
// shortcut: clicks follow the screen's frames, up to about 16 ms late; schedule them in the engine if that is heard
strudelEngine.subscribeTelemetry((frame) => {
  if (!frame.isPlaying || !useKeyboardStore.getState().metronome) {
    lastBeat = -1;
    return;
  }
  const { beats } = timeSignature(useProjectStore.getState().project);
  const beat = Math.floor((frame.cycle % 1) * beats);
  if (beat !== lastBeat) strudelEngine.click(beat === 0);
  lastBeat = beat;
});
