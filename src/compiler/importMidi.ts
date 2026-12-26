import { LANE_SYNTHS, NODE_TEMPLATES, sanitizeSampleName, type AudioRegion, type ClipGrid, type CustomSampleSource, type DrumLane, type MelodicNote, type PatchNode, type ProjectDocument, type TimelineClip, type Track } from '../types/project';
import { createTrack } from '../store/newTrack';
import { roundStep } from './resolution';

interface MidiNote {
  /** Start and length in quarter notes. */
  start: number;
  length: number;
  key: number;
  velocity: number;
}

export interface MidiPart {
  name: string;
  channel: number;
  /** General MIDI program, 0..127. */
  program: number;
  notes: MidiNote[];
  /** The project folder's sample the whole part plays. */
  play?: SamplePlay;
  /** Drum parts: the sample each key plays. */
  pads?: Record<number, SamplePlay>;
  /** An audio track's clips. */
  audio?: AudioHit[];
  /** Level, place and mute, where the file knows them. */
  mixer?: { gain: number; pan: number; muted: boolean };
}

/** An `AudioRegion` as the Set places it: in quarter notes from the song's start, not yet tied to bars or a sample name. */
export interface AudioHit {
  sample: number;
  /** The Live clip it comes from: the repeats of its loop stay in one Clip. */
  group: number;
  beat: number;
  beats: number;
  start: number;
  seconds?: number;
  /** Warped: seconds of the file per quarter note. */
  beatSeconds?: number;
  repitch?: boolean;
  pitch?: number;
  gain?: number;
}

/** A sound file of the project folder that becomes a local sample of the Project. */
export interface SongSample {
  path: string;
  fileName: string;
  /** MIDI note at which the file plays untouched; without one that is C2. */
  root?: number;
  /** Length of the audio, known once it was decoded. */
  seconds?: number;
  /** The audio and the id it is stored under; the pure reader has neither. */
  file?: Blob;
  id?: string;
}

/** How a part or pad plays one of `MidiSong.samples`. */
export interface SamplePlay {
  sample: number;
  gain: number;
  speed?: number;
  begin?: number;
  end?: number;
  loop?: { begin: number; end: number };
  /** Set when the sound stops with its note; times in seconds. */
  envelope?: { attack: number; decay: number; sustain: number; release: number };
  cut?: number;
}

export interface MidiSong {
  samples?: SongSample[];
  bpm: number;
  /** Quarter notes per bar. */
  beatsPerBar: number;
  /** The lower number of the time signature. */
  beatUnit: number;
  parts: MidiPart[];
  /** What the file holds that the song does not, as finished sentences. */
  lost?: string[];
  /** Paths of the project folder's sound files the Set uses, when it was opened with its folder. */
  files?: string[];
}

const DRUM_CHANNEL = 9;

/** Reads a Standard MIDI File. Throws with a readable message when it is not one. */
export function parseMidi(bytes: Uint8Array): MidiSong {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (bytes.length < 14 || text(0, 4) !== 'MThd') throw new Error('Not a MIDI file');
  const division = view.getUint16(12);
  if (division === 0 || division & 0x8000) throw new Error('MIDI files timed in SMPTE frames are not supported');

  let bpm: number | undefined;
  let signature: { beatsPerBar: number; beatUnit: number } | undefined;
  const parts: MidiPart[] = [];
  let at = 8 + view.getUint32(4);

  while (at + 8 <= bytes.length) {
    const isTrack = text(at, at + 4) === 'MTrk';
    const end = Math.min(bytes.length, at + 8 + view.getUint32(at + 4));
    let p = at + 8;
    at = end;
    if (!isTrack) continue;

    const byte = () => {
      if (p >= end) throw new Error('The MIDI file is cut off');
      return bytes[p++];
    };
    const varLength = () => {
      let value = 0;
      for (;;) {
        const b = byte();
        value = value * 128 + (b & 0x7f);
        if (b < 0x80) return value;
      }
    };

    let name = '';
    let tick = 0;
    let status = 0;
    const byChannel = new Map<number, MidiPart>();
    const part = (channel: number) => {
      if (!byChannel.has(channel)) byChannel.set(channel, { name: '', channel, program: 0, notes: [] });
      return byChannel.get(channel)!;
    };
    const held = new Map<number, { tick: number; velocity: number }[]>();

    while (p < end) {
      tick += varLength();
      if (bytes[p] >= 0x80) status = byte();
      if (status === 0xff) {
        const kind = byte();
        const length = varLength();
        const body = p;
        p += length;
        if (p > end) throw new Error('The MIDI file is cut off');
        if (kind === 0x2f) break;
        if (kind === 0x03 && !name) name = new TextDecoder().decode(bytes.subarray(body, p)).trim();
        if (kind === 0x51 && length === 3) bpm ??= 60e6 / Math.max(1, view.getUint32(body - 1) & 0xffffff);
        if (kind === 0x58 && length >= 2 && bytes[body] > 0) {
          const beatUnit = 2 ** bytes[body + 1];
          signature ??= { beatsPerBar: (bytes[body] * 4) / beatUnit, beatUnit };
        }
        continue;
      }
      if (status === 0xf0 || status === 0xf7) {
        p += varLength();
        continue;
      }
      if (status < 0x80 || status > 0xef) throw new Error('The MIDI file is damaged');
      const kind = status >> 4;
      const channel = status & 0x0f;
      const a = byte();
      const b = kind === 0xc || kind === 0xd ? 0 : byte();
      const id = channel * 128 + a;
      if (kind === 0xc) part(channel).program = a;
      if (kind === 0x9 && b > 0) held.set(id, [...(held.get(id) ?? []), { tick, velocity: b / 127 }]);
      if (kind === 0x8 || (kind === 0x9 && b === 0)) {
        const on = held.get(id)?.shift();
        if (on) part(channel).notes.push({ start: on.tick / division, length: (tick - on.tick) / division, key: a, velocity: on.velocity });
      }
    }
    const playing = [...byChannel.values()].filter((t) => t.notes.length > 0);
    for (const t of playing) parts.push({ ...t, name });
  }
  return { bpm: bpm ?? 120, ...(signature ?? { beatsPerBar: 4, beatUnit: 4 }), parts };
}

/** General MIDI percussion keys as the default drum kit names them. */
const DRUM_KEYS: Record<number, string> = {
  35: 'bd', 36: 'bd', 37: 'rim', 38: 'sd', 39: 'cp', 40: 'sd', 41: 'lt', 42: 'hh', 43: 'lt', 44: 'hh', 45: 'lt', 46: 'oh',
  47: 'mt', 48: 'mt', 49: 'cr', 50: 'ht', 51: 'rd', 52: 'cr', 53: 'rd', 54: 'tb', 55: 'cr', 56: 'cb', 57: 'cr', 59: 'rd',
  69: 'sh', 70: 'sh', 75: 'rim', 76: 'rim', 77: 'rim', 82: 'sh',
};

/** Strudel's soundfont for each General MIDI program, in program order. */
const PROGRAMS =
  `piano piano piano piano epiano1 epiano2 harpsichord clavinet celesta glockenspiel music_box vibraphone marimba xylophone tubular_bells dulcimer
  drawbar_organ percussive_organ rock_organ church_organ reed_organ accordion harmonica bandoneon acoustic_guitar_nylon acoustic_guitar_steel electric_guitar_jazz electric_guitar_clean electric_guitar_muted overdriven_guitar distortion_guitar guitar_harmonics
  acoustic_bass electric_bass_finger electric_bass_pick fretless_bass slap_bass_1 slap_bass_2 synth_bass_1 synth_bass_2 violin viola cello contrabass tremolo_strings pizzicato_strings orchestral_harp timpani
  string_ensemble_1 string_ensemble_2 synth_strings_1 synth_strings_2 choir_aahs voice_oohs synth_choir orchestra_hit trumpet trombone tuba muted_trumpet french_horn brass_section synth_brass_1 synth_brass_2
  soprano_sax alto_sax tenor_sax baritone_sax oboe english_horn bassoon clarinet piccolo flute recorder pan_flute blown_bottle shakuhachi whistle ocarina
  lead_1_square lead_2_sawtooth lead_3_calliope lead_4_chiff lead_5_charang lead_6_voice lead_7_fifths lead_8_bass_lead pad_new_age pad_warm pad_poly pad_choir pad_bowed pad_metallic pad_halo pad_sweep
  fx_rain fx_soundtrack fx_crystal fx_atmosphere fx_brightness fx_goblins fx_echoes fx_sci_fi sitar banjo shamisen koto kalimba bagpipe fiddle shanai
  tinkle_bell agogo steel_drums woodblock taiko_drum melodic_tom synth_drum reverse_cymbal guitar_fret_noise breath_noise seashore bird_tweet telephone helicopter applause gunshot`.split(/\s+/);

export const programSound = (program: number): string => `gm_${PROGRAMS[program] ?? 'piano'}`;

// Spelled as the piano roll spells them
const NAMES = ['c', 'c#', 'd', 'eb', 'e', 'f', 'f#', 'g', 'ab', 'a', 'bb', 'b'];
const pitchName = (key: number) => `${NAMES[key % 12]}${Math.floor(key / 12) - 1}`;

const CLIP_BARS = 4;

/** The coarsest steps per bar the notes sit on; loosely played parts fall back to 16ths. */
function gridSteps(positions: number[]): number {
  const offGrid = (steps: number) =>
    positions.reduce((sum, bar) => sum + Math.abs(bar * steps - Math.round(bar * steps)), 0) / positions.length;
  return [16, 12, 24, 32, 48, 64, 96].find((steps) => offGrid(steps) < 0.08) ?? 16;
}

interface PlacedNote extends MidiNote {
  /** Start and length in bars. */
  bar: number;
  bars: number;
}

function clipGrid(kind: ClipGrid['kind'], notes: PlacedNote[], firstBar: number, bars: ClipGrid['bars'], makeId: (p: string) => string, stepsPerBar: number, pads: Record<number, DrumLane> = {}): ClipGrid {
  const last = bars * stepsPerBar;
  const step = (n: PlacedNote) => Math.max(0, Math.min(last - 1, Math.round((n.bar - firstBar) * stepsPerBar)));
  if (kind === 'drums') {
    const lanes = new Map<string, DrumLane>();
    for (const n of notes) {
      const own = pads[n.key];
      // A pad with its own sample gets its own lane, even when two pads share a name
      const sound = own ? `pad ${n.key}` : (DRUM_KEYS[n.key] ?? 'misc');
      if (!lanes.has(sound)) lanes.set(sound, { ...(own ?? { sound }), id: makeId('lane'), steps: [] });
      const lane = lanes.get(sound)!;
      if (!lane.steps.includes(step(n))) lane.steps.push(step(n));
    }
    for (const lane of lanes.values()) lane.steps.sort((a, b) => a - b);
    return { kind, bars, stepsPerBar, drumLanes: [...lanes.values()], notes: [] };
  }
  // Melodic Grids count in 16ths whatever the notes were snapped to
  const toSixteenths = 16 / stepsPerBar;
  const placed = new Map<string, MelodicNote>();
  for (const n of notes) {
    const at = step(n);
    const pitch = pitchName(n.key);
    const length = Math.max(1, Math.min(last - at, Math.round(n.bars * stepsPerBar)));
    placed.set(`${at}:${pitch}`, {
      id: makeId('note'),
      pitch,
      step: roundStep(at * toSixteenths),
      length: roundStep(length * toSixteenths),
      velocity: Math.round(n.velocity * 100) / 100,
    });
  }
  return { kind, bars, stepsPerBar: 16, drumLanes: [], notes: [...placed.values()] };
}

/** An audio part as a Track; clips that share a bar become Regions of one Clip, as Clips are bounded by bars. */
function audioTrack(
  project: ProjectDocument,
  part: MidiPart,
  hits: AudioHit[],
  names: Array<string | undefined>,
  samples: SongSample[],
  beatsPerBar: number,
  makeId: (prefix: string) => string,
): Track | undefined {
  const clips: Array<TimelineClip & { regions: AudioRegion[] }> = [];
  let group = -1;
  for (const { sample, group: from, beat, beats, beatSeconds, ...hit } of [...hits].sort((a, b) => a.beat - b.beat)) {
    const name = names[sample];
    const duration = samples[sample]?.seconds;
    if (!name || !duration) continue;
    const at = Math.max(0, beat / beatsPerBar);
    const startBar = Math.floor(at + 1e-6);
    const endBar = Math.max(startBar + 1, Math.ceil((beat + beats) / beatsPerBar - 1e-6));
    let clip = clips[clips.length - 1];
    if (!clip || (from !== group && startBar >= clip.startBar + clip.lengthBars)) {
      clip = { id: makeId('clip'), name: samples[sample].fileName.replace(/\.[^.]+$/, ''), startBar, lengthBars: endBar - startBar, mode: 'audio', patternOverride: '', rawCode: '', regions: [] };
      clips.push(clip);
    } else clip.lengthBars = Math.max(clip.lengthBars, endBar - clip.startBar);
    group = from;
    clip.regions.push({ sample: name, at: at - clip.startBar, duration, ...hit, ...(beatSeconds ? { bars: beats / beatsPerBar, barSeconds: beatSeconds * beatsPerBar } : {}) });
  }
  if (!clips.length) return undefined;
  const base = createTrack(project, 'drums', makeId);
  const source: PatchNode = { ...base.nodes[0], params: { pattern: clips[0].regions[0].sample, bank: '' } };
  const out = { ...base.nodes.find((n) => n.type === 'trackOut')!, position: { x: 420, y: 130 } };
  return { ...base, name: part.name, nodes: [source, out], edges: [{ id: makeId('e'), source: source.id, target: out.id }], clips, mixer: { ...base.mixer, ...part.mixer } };
}

/**
 * Adds a MIDI song to the Project, one Track per part, as Clips the piano roll and step sequencer can edit.
 * An empty Project also takes over the song's tempo, time signature and length.
 * shortcut: only the first tempo and time signature count; following changes needs a tempo track in the Project.
 */
export function addMidiToProject(project: ProjectDocument, song: MidiSong, makeId: (prefix: string) => string, reserved: Iterable<string> = []): ProjectDocument {
  const empty = project.tracks.length === 0;
  const beatsPerCycle = empty ? song.beatsPerBar : project.beatsPerCycle;
  let next: ProjectDocument = empty
    ? { ...project, bpm: Math.max(30, Math.min(240, Math.round(song.bpm))), beatsPerCycle, beatUnit: song.beatUnit }
    : project;
  let end = 0;

  // A local sample takes the place of a built-in sound of the same name, so no import may use one
  // shortcut: pack names are only known once audio has started (`reserved`); list the default packs here if a clash shows up
  const taken = new Set<string>([...Object.values(DRUM_KEYS), ...LANE_SYNTHS, ...reserved]);
  for (const s of project.customSamples ?? []) if (s.kind === 'file') taken.add(s.name);
  const names = (song.samples ?? []).map((s) => {
    if (!s.file || !s.id) return undefined;
    const stem = sanitizeSampleName(s.fileName);
    let name = stem;
    for (let i = 2; taken.has(name); i++) name = `${stem}_${i}`;
    taken.add(name);
    return name;
  });
  const added: CustomSampleSource[] = (song.samples ?? []).flatMap((s, i) =>
    names[i] ? [{ id: s.id!, kind: 'file' as const, name: names[i]!, fileName: s.fileName, ...(s.root === undefined ? {} : { root: s.root }) }] : []);
  if (added.length) next = { ...next, customSamples: [...(next.customSamples ?? []), ...added] };

  for (const part of song.parts) {
    if (part.audio) {
      const track = audioTrack(next, part, part.audio, names, song.samples ?? [], beatsPerCycle, makeId);
      if (!track) continue;
      end = Math.max(end, ...track.clips.map((c) => c.startBar + c.lengthBars));
      next = { ...next, tracks: [...next.tracks, track] };
      continue;
    }
    const isDrums = part.channel === DRUM_CHANNEL;
    const kind = isDrums ? 'drums' : 'melodic';
    const steps = gridSteps(part.notes.map((n) => n.start / beatsPerCycle));
    // Snap first, so a note played a hair early lands in the bar it was meant for
    const notes: PlacedNote[] = part.notes.map((n) => ({ ...n, bar: Math.round((n.start / beatsPerCycle) * steps) / steps, bars: n.length / beatsPerCycle }));

    const base = createTrack(next, isDrums ? 'drums' : 'synth', makeId);
    const own = part.play && names[part.play.sample];
    const sound = own || programSound(part.program);
    const pads = Object.fromEntries(Object.entries(part.pads ?? {}).flatMap(([key, p]) => {
      const name = names[p.sample];
      if (!name) return [];
      const lane: DrumLane = {
        id: '', sound: name, ownSound: true, steps: [],
        ...(p.gain < 1 ? { gain: Math.round(p.gain * 100) / 100 } : {}),
        ...(p.begin ? { begin: p.begin } : {}),
        ...(p.end !== undefined && p.end < 1 ? { end: p.end } : {}),
        ...(p.cut ? { cut: p.cut } : {}),
      };
      return [[key, lane]];
    }));
    const source: PatchNode = isDrums
      ? { ...base.nodes[0], params: { pattern: 'bd ~ sd ~', bank: '' } }
      : { ...base.nodes[0], label: 'MIDI Notes', params: { ...base.nodes[0].params, synth: sound } };
    const out = base.nodes.find((n) => n.type === 'trackOut')!;

    const blocks = new Map<number, PlacedNote[]>();
    for (const n of notes) {
      const block = Math.floor(n.bar / CLIP_BARS);
      blocks.set(block, [...(blocks.get(block) ?? []), n]);
    }
    const clips: TimelineClip[] = [...blocks.entries()]
      .sort(([a], [b]) => a - b)
      .map(([block, inBlock]) => {
        const startBar = block * CLIP_BARS;
        const used = Math.max(...inBlock.map((n) => Math.floor(n.bar) - startBar + 1));
        const bars = used <= 1 ? 1 : used === 2 ? 2 : CLIP_BARS;
        end = Math.max(end, startBar + bars);
        return {
          id: makeId('clip'),
          name: `Bar ${startBar + 1}`,
          startBar,
          lengthBars: bars,
          mode: 'grid',
          patternOverride: '',
          rawCode: '',
          grid: clipGrid(kind, inBlock, startBar, bars, makeId, steps, pads),
        };
      });

    // A sampled instrument: the start, end and loop of its sample, and Live's envelope, as Modules
    const modules: PatchNode[] = [];
    const add = (type: 'sampler' | 'envelope', params: PatchNode['params']) =>
      modules.push({ id: makeId(type), type, label: NODE_TEMPLATES[type].label, position: { x: 0, y: 130 }, params: { ...NODE_TEMPLATES[type].defaultParams, ...params } });
    const play = own && !isDrums ? part.play! : undefined;
    if (play && (play.begin || (play.end ?? 1) < 1 || play.loop || play.speed || play.cut)) {
      add('sampler', {
        begin: play.begin ?? 0,
        end: play.end ?? 1,
        speed: play.speed ?? 1,
        cutGroup: play.cut ?? 0,
        ...(play.loop ? { loop: true, loopBegin: play.loop.begin, loopEnd: play.loop.end } : {}),
      });
    }
    if (play?.envelope) add('envelope', play.envelope);
    const chain = [source, ...modules, out].map((n, i) => ({ ...n, position: i === 0 ? n.position : { x: 420 + (i - 1) * 300, y: 130 } }));

    const mixer = { ...base.mixer, ...part.mixer };
    if (play) mixer.gain = Math.min(2, mixer.gain * play.gain);

    const track: Track = {
      ...base,
      name: part.name || (isDrums ? base.name : sound.replace(/^gm_/, '').replace(/_/g, ' ')),
      nodes: chain,
      edges: chain.slice(1).map((n, i) => ({ id: makeId('e'), source: chain[i].id, target: n.id })),
      clips,
      mixer,
    };
    next = { ...next, tracks: [...next.tracks, track] };
  }

  const totalBars = Math.max(project.totalBars, end);
  return { ...next, totalBars, ...(empty && end > 0 ? { loopStart: 0, loopEnd: end } : {}) };
}
