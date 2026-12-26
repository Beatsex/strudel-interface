import { sampleMatcher, namesList, type LiveFolder, type SampleRef } from './liveFiles';
import type { AudioHit, MidiPart, MidiSong, SamplePlay, SongSample } from './importMidi';

interface Tag {
  name: string;
  attrs: string;
  children: Tag[];
}

/** A Live Set unpacks to 10 to 30 times its size; more than this is no song. */
const MAX_BYTES = 300_000_000;
/** Far above any real part; a damaged loop length would otherwise repeat a clip without end. */
const MAX_NOTES = 100_000;
/** The same for the repeats of an audio loop. */
const MAX_REPEATS = 4096;

async function unzip(bytes: Uint8Array<ArrayBuffer>): Promise<string> {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
  const decoder = new TextDecoder();
  let text = '';
  let size = 0;
  for (let next = await reader.read(); !next.done; next = await reader.read()) {
    size += next.value.length;
    if (size > MAX_BYTES) throw new Error('The Live Set is too large');
    text += decoder.decode(next.value, { stream: true });
  }
  return text + decoder.decode();
}

/** Tags and attributes only: Live keeps every value in a `Value` attribute. Works without a browser's DOMParser. */
function readTags(xml: string): Tag {
  const root: Tag = { name: '', attrs: '', children: [] };
  const open = [root];
  for (const [, close, name, attrs, single] of xml.matchAll(/<(\/?)([A-Za-z][\w.:-]*)((?:\s+[\w.:-]+="[^"]*")*)\s*(\/?)>/g)) {
    if (close) {
      if (open.length > 1) open.pop();
      continue;
    }
    const tag: Tag = { name, attrs, children: [] };
    open[open.length - 1].children.push(tag);
    if (!single) open.push(tag);
  }
  return root;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const attr = (tag: Tag | undefined, name: string): string | undefined =>
  tag && new RegExp(`\\s${name}="([^"]*)"`).exec(tag.attrs)?.[1].replace(/&(?:#x([\da-f]+)|#(\d+)|(\w+));/gi, (all, hex, dec, word) => {
    if (word) return ENTITIES[word] ?? all;
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
/** The tag at a path of direct children. */
const at = (tag: Tag | undefined, path: string): Tag | undefined => path.split('/').reduce<Tag | undefined>((t, name) => t?.children.find((c) => c.name === name), tag);
const value = (tag: Tag | undefined, path: string): string | undefined => attr(at(tag, path), 'Value');
const num = (tag: Tag | undefined, path: string, fallback: number): number => {
  const v = Number(value(tag, path) ?? NaN);
  return Number.isFinite(v) ? v : fallback;
};
/** Every tag of that name below this one. */
function all(tag: Tag | undefined, name: string): Tag[] {
  const found: Tag[] = [];
  const queue = [...(tag?.children ?? [])].reverse();
  for (let t = queue.pop(); t; t = queue.pop()) {
    if (t.name === name) found.push(t);
    for (let i = t.children.length - 1; i >= 0; i--) queue.push(t.children[i]);
  }
  return found;
}

/** The relative path, name and size of a `SampleRef`'s file. */
function fileRefOf(tag: Tag): SampleRef | undefined {
  const file = at(tag, 'FileRef');
  if (!file) return undefined;
  const rel = at(file, 'RelativePath');
  const dirs = (rel?.children ?? []).filter((c) => c.name === 'RelativePathElement').map((c) => attr(c, 'Dir') ?? '');
  const legacyName = value(file, 'Name');
  const outside = ['1', '5'].includes(value(file, 'RelativePathType') ?? '');
  const path = attr(rel, 'Value') ?? (legacyName ? [...dirs, legacyName].filter(Boolean).join('/') : undefined);
  const name = path?.split('/').pop() || legacyName;
  const size = Number(value(file, 'OriginalFileSize') ?? value(file, 'SearchHint/FileSize') ?? NaN);
  return name ? { name, ...(path && !outside ? { relativePath: path } : {}), ...(Number.isFinite(size) ? { size } : {}) } : undefined;
}

/** A Simpler or Sampler below `tag`: its first sample and how Live plays it. Shapes as Live 11 saves them. */
function simplerOf(tag: Tag | undefined) {
  const part = all(tag, 'MultiSamplePart')[0];
  const sampleRef = part && at(part, 'SampleRef');
  const ref = sampleRef && fileRefOf(sampleRef);
  if (!part || !sampleRef || !ref) return undefined;
  const device = all(tag, 'OriginalSimpler')[0] ?? all(tag, 'MultiSampler')[0];
  const first = (name: string) => all(device, name)[0];
  const manual = (name: string, fallback: number) => num(first(name), 'Manual', fallback);
  const frames = num(sampleRef, 'DefaultDuration', 0);
  const fraction = (path: string, fallback: number) => (frames > 0 ? Math.min(1, Math.max(0, num(part, path, fallback * frames) / frames)) : fallback);
  const begin = fraction('SampleStart', 0);
  const end = fraction('SampleEnd', 1);
  const loop = num(part, 'SustainLoop/Mode', 0) > 0 ? { begin: fraction('SustainLoop/Start', 0), end: fraction('SustainLoop/End', 1) } : undefined;
  // Live's transpose raises the sound, which is the same as a lower root; cents become a speed
  const root = Math.min(127, Math.max(0, Math.round(num(part, 'RootKey', 60) - manual('TransposeKey', 0))));
  const cents = manual('TransposeFine', 0) + num(part, 'Detune', 0);
  const envelope = first('Envelope') ?? device;
  const ms = (name: string, fallback: number) => Math.round(num(all(envelope, name)[0], 'Manual', fallback)) / 1000;
  const volume = all(first('VolumeAndPan'), 'Volume')[0];
  // Mode 1 is One-Shot: it plays to its end. Classic (0) sounds while the note is held
  const held = value(first('Globals'), 'PlaybackMode') !== '1';
  return {
    ref,
    root,
    several: all(tag, 'MultiSamplePart').length > 1,
    play: {
      gain: Math.min(2, 10 ** (num(volume, 'Manual', 0) / 20)),
      ...(cents ? { speed: Math.round(2 ** (cents / 1200) * 1e5) / 1e5 } : {}),
      ...(begin > 0 ? { begin } : {}),
      ...(end < 1 && end > begin ? { end } : {}),
      ...(loop && loop.end > loop.begin ? { loop } : {}),
      ...(held ? { envelope: { attack: ms('AttackTime', 1), decay: ms('DecayTime', 600), sustain: Math.min(1, Math.max(0, num(all(envelope, 'SustainLevel')[0], 'Manual', 1))), release: ms('ReleaseTime', 50) } } : {}),
    } satisfies Omit<SamplePlay, 'sample'>,
  };
}

/**
 * The sound files a Track points to, in order of first use. Takes, frozen copies and disabled clips are not heard.
 * Live 11 keeps the path in `RelativePath Value`; the Live 9/10 shape (`RelativePathElement Dir` children plus `Name`
 * and `SearchHint/FileSize`) is from memory of real Sets, not from the research note. The absolute `Path` is never read.
 */
function sampleRefs(track: Tag): SampleRef[] {
  const refs: SampleRef[] = [];
  const walk = (tag: Tag) => {
    if (tag.name === 'TakeLanes' || tag.name === 'FreezeSequencer' || (tag.name === 'AudioClip' && value(tag, 'Disabled') === 'true')) return;
    if (tag.name === 'SampleRef' && at(tag, 'FileRef')) {
      const ref = fileRefOf(tag);
      if (ref) refs.push(ref);
      return;
    }
    tag.children.forEach(walk);
  };
  at(track, 'DeviceChain')?.children.forEach(walk);
  return refs;
}
/** What a drum pad is called decides what it plays: racks are rarely laid out like General MIDI. */
const PADS: Array<[RegExp, number]> = [
  [/kick|\bbd\b|bass ?drum/i, 36],
  [/rim|side ?stick/i, 37],
  [/clap|snap/i, 39],
  [/snare|\bsd\b/i, 38],
  [/open|\boh\b/i, 46],
  [/hat|\bhh\b|\bch\b/i, 42],
  [/crash|splash|cymbal/i, 49],
  [/ride/i, 51],
  [/tom.*(low|floor)|(low|floor).*tom/i, 45],
  [/tom.*hi|hi.*tom/i, 50],
  [/tom/i, 47],
  [/tamb/i, 54],
  [/cowbell/i, 56],
  [/shak|maraca/i, 70],
];

/** General MIDI programs for what a Track is called; Live's own instruments cannot be taken along. */
const SOUNDS: Array<[RegExp, number]> = [
  [/bass|\bsub\b|808/i, 38],
  [/guitar/i, 24],
  [/rhodes|e-?piano|electric piano|wurli/i, 4],
  [/piano|keys|grand/i, 0],
  [/organ/i, 16],
  [/string|violin|cello|orchestra/i, 48],
  [/choir|voice|vocal|vox/i, 52],
  [/brass|horn|trumpet/i, 61],
  [/sax/i, 65],
  [/flute/i, 73],
  [/bell|mallet|marimba|vibra|pluck/i, 11],
  [/pad|atmos|ambient/i, 89],
];
const SAW_LEAD = 81;

/** Live's devices that change the notes themselves; only those switched on count. */
const NOTE_DEVICES = ['MidiArpeggiator', 'MidiChord', 'MidiNoteLength', 'MidiPitcher', 'MidiRandom', 'MidiScale', 'MxDeviceMidiEffect'];
const byName = (table: Array<[RegExp, number]>, name: string) => table.find(([re]) => re.test(name))?.[1];

interface LiveClip {
  start: number;
  length: number;
  /** Where in the clip playback begins, and the part that repeats. */
  from: number;
  loop?: { start: number; end: number };
  notes: MidiPart['notes'];
}

function readClip(clip: Tag, inSession: boolean): LiveClip {
  const loop = { start: num(clip, 'Loop/LoopStart', 0), end: num(clip, 'Loop/LoopEnd', 0) };
  const from = loop.start + num(clip, 'Loop/StartRelative', 0);
  const start = inSession ? 0 : num(clip, 'CurrentStart', 0);
  const notes = all(at(clip, 'Notes/KeyTracks'), 'KeyTrack').flatMap((track) => {
    const key = Math.round(num(track, 'MidiKey', -1));
    if (key < 0 || key > 127) return [];
    return all(track, 'MidiNoteEvent')
      .filter((n) => attr(n, 'IsEnabled') !== 'false')
      .map((n) => ({ start: Number(attr(n, 'Time')), length: Number(attr(n, 'Duration')), key, velocity: Math.min(1, Math.max(0, Number(attr(n, 'Velocity') ?? 100) / 127)) }))
      .filter((n) => Number.isFinite(n.start) && n.length > 0 && Number.isFinite(n.velocity));
  });
  const loops = value(clip, 'Loop/LoopOn') === 'true' && loop.end - loop.start > 0.01;
  return { start, length: inSession ? loop.end - loop.start : num(clip, 'CurrentEnd', 0) - start, from, loop: loops ? loop : undefined, notes };
}

/** The clip's notes on the song's time line, its loop written out, cut at the clip's end. */
function play(clip: LiveClip, start: number, length: number): MidiPart['notes'] {
  const out: MidiPart['notes'] = [];
  let from = clip.from;
  for (let done = 0, rounds = 0; done < length && rounds < MAX_NOTES && out.length < MAX_NOTES; rounds++) {
    const until = clip.loop && from < clip.loop.end ? clip.loop.end : Infinity;
    const span = Math.min(length - done, until - from);
    for (const n of clip.notes) {
      if (n.start < from || n.start >= from + span) continue;
      out.push({ ...n, start: start + done + n.start - from, length: Math.min(n.length, from + span - n.start) });
    }
    done += span;
    from = clip.loop?.start ?? from;
  }
  return out;
}

/** The slots' clips of one Track by scene; undefined where a slot is empty. */
const sessionClips = (track: Tag): Array<LiveClip | undefined> =>
  (at(track, 'DeviceChain/MainSequencer/ClipSlotList')?.children ?? []).map((slot) => {
    const clip = at(slot, 'ClipSlot/Value/MidiClip');
    return clip && value(clip, 'Disabled') !== 'true' ? readClip(clip, true) : undefined;
  });

/** Seconds into the file at a beat of the clip, between its warp markers and on beyond them. */
function warp(markers: Array<{ beat: number; sec: number }>): (beat: number) => number {
  return (beat) => {
    let i = 1;
    while (i < markers.length - 1 && beat > markers[i].beat) i++;
    const [a, b] = [markers[i - 1], markers[i]];
    return a.sec + ((beat - a.beat) * (b.sec - a.sec)) / (b.beat - a.beat);
  };
}

/**
 * Where an audio clip plays from in its file, loop by loop, from `start` (quarter notes). Unwarped clips keep their
 * loop fields in seconds, warped ones in beats. A Session clip has no place of its own and lasts as long as its loop.
 */
function readAudio(clip: Tag, start: number, bpm: number, inSession: boolean): { hits: Omit<AudioHit, 'sample' | 'group'>[]; uneven: boolean } {
  const loopStart = num(clip, 'Loop/LoopStart', 0);
  const loopEnd = num(clip, 'Loop/LoopEnd', 0);
  const from = loopStart + num(clip, 'Loop/StartRelative', 0);
  const pitch = num(clip, 'PitchCoarse', 0) + num(clip, 'PitchFine', 0) / 100;
  const gain = num(clip, 'SampleVolume', 1);
  const length = inSession ? undefined : num(clip, 'CurrentEnd', 0) - num(clip, 'CurrentStart', 0);
  const shared = { ...(pitch ? { pitch } : {}), ...(gain !== 1 ? { gain } : {}) };

  if (value(clip, 'IsWarped') !== 'true') {
    const perSecond = (bpm / 60) / 2 ** (pitch / 12);
    const beats = Math.min(length ?? Infinity, (loopEnd - from) * perSecond);
    const seconds = beats / perSecond;
    return { hits: seconds > 0 ? [{ beat: start, beats, start: Math.max(0, from), seconds, ...shared }] : [], uneven: false };
  }

  const markers = all(at(clip, 'WarpMarkers'), 'WarpMarker')
    .map((m) => ({ beat: Number(attr(m, 'BeatTime')), sec: Number(attr(m, 'SecTime')) }))
    .filter((m) => Number.isFinite(m.beat) && Number.isFinite(m.sec))
    .sort((a, b) => a.beat - b.beat)
    .filter((m, i, list) => i === 0 || m.beat > list[i - 1].beat);
  if (markers.length < 2) return { hits: [], uneven: false };
  const sec = warp(markers);
  const tempos = markers.slice(1).map((m, i) => (m.sec - markers[i].sec) / (m.beat - markers[i].beat));
  const uneven = Math.max(...tempos) - Math.min(...tempos) > 0.005 * Math.min(...tempos);
  const repitch = value(clip, 'WarpMode') === '3';
  const loops = value(clip, 'Loop/LoopOn') === 'true' && loopEnd - loopStart > 0.01;
  const total = length ?? loopEnd - from;
  const hits: Omit<AudioHit, 'sample' | 'group'>[] = [];
  for (let done = 0, position = from; done < total - 1e-6 && hits.length < MAX_REPEATS; ) {
    const span = Math.min(total - done, loops && position < loopEnd ? loopEnd - position : Infinity);
    const begin = sec(position);
    const beatSeconds = (sec(position + span) - begin) / span;
    if (!(span > 0) || !(beatSeconds > 0)) break;
    // A first marker inside the file can put the clip's start before it: that part is silence
    const skip = Math.max(0, -begin / beatSeconds);
    if (skip < span) hits.push({ beat: start + done + skip, beats: span - skip, start: Math.max(0, begin), beatSeconds, ...(repitch ? { repitch } : {}), ...shared });
    done += span;
    position = loopStart;
  }
  return { hits, uneven };
}

/**
 * Reads the notes of an Ableton Live Set (`.als`, gzipped XML), Live 9 and later. The Arrangement counts; a Set that
 * has only Session clips gets its scenes one after another. `lost` says in plain words what did not come along.
 * Ableton does not document the format: this follows Sets saved by Live 9 and 11.
 */
export async function parseLiveSet(bytes: Uint8Array<ArrayBuffer>, folder?: LiveFolder): Promise<MidiSong> {
  const xml = await unzip(bytes).catch((err) => {
    throw err instanceof Error && err.message.includes('too large') ? err : new Error('Not an Ableton Live Set');
  });
  const set = at(readTags(xml), 'Ableton/LiveSet');
  if (!set) throw new Error('Not an Ableton Live Set');
  // Live 12 renamed the master
  const mixer = at(set, 'MasterTrack/DeviceChain/Mixer') ?? at(set, 'MainTrack/DeviceChain/Mixer');
  const signature = num(mixer, 'TimeSignature/Manual', 201);
  const beatUnit = 2 ** Math.floor(signature / 99);
  const beatsPerBar = (((signature % 99) + 1) * 4) / beatUnit;

  const tracks = at(set, 'Tracks')?.children ?? [];
  const midi = tracks.filter((t) => t.name === 'MidiTrack');
  const arranged = midi.map((t) => all(at(t, 'DeviceChain/MainSequencer/ClipTimeable'), 'MidiClip').filter((c) => value(c, 'Disabled') !== 'true').map((c) => readClip(c, false)));
  const lost: string[] = [];

  const bpm = num(mixer, 'Tempo/Manual', 120);
  // Audio is only read when its files are at hand
  const audioTracks = folder ? tracks.filter((t) => t.name === 'AudioTrack') : [];
  const heard = (c: Tag | undefined): c is Tag => !!c && value(c, 'Disabled') !== 'true';
  let audioClips = audioTracks.map((t) =>
    all(at(t, 'DeviceChain/MainSequencer/Sample'), 'AudioClip').filter(heard).map((clip) => ({ clip, start: num(clip, 'CurrentStart', 0), inSession: false })),
  );

  let songs = arranged.map((clips) => clips.flatMap((c) => play(c, c.start, c.length)));
  if (songs.every((notes) => notes.length === 0) && audioClips.every((clips) => clips.length === 0)) {
    const session = midi.map(sessionClips);
    const audioSlots = audioTracks.map((t) =>
      (at(t, 'DeviceChain/MainSequencer/ClipSlotList')?.children ?? []).map((slot) => {
        const clip = at(slot, 'ClipSlot/Value/AudioClip');
        return heard(clip) ? clip : undefined;
      }),
    );
    audioClips = audioTracks.map(() => []);
    songs = midi.map(() => []);
    let start = 0;
    let scenes = 0;
    for (let scene = 0; scene < Math.max(0, ...session.map((s) => s.length), ...audioSlots.map((s) => s.length)); scene++) {
      const audioLength = (clip: Tag | undefined) => (clip ? Math.max(0, ...readAudio(clip, 0, bpm, true).hits.map((h) => h.beat + h.beats)) : 0);
      const longest = Math.max(0, ...session.map((s) => s[scene]?.length ?? 0), ...audioSlots.map((s) => audioLength(s[scene])));
      if (!(longest > 0)) continue;
      const length = Math.ceil(longest / beatsPerBar - 1e-6) * beatsPerBar;
      session.forEach((s, i) => {
        const clip = s[scene];
        if (clip) songs[i] = songs[i].concat(play(clip, start, length));
      });
      audioSlots.forEach((s, i) => {
        const clip = s[scene];
        if (clip) audioClips[i].push({ clip, start, inSession: true });
      });
      start += length;
      scenes++;
    }
    if (scenes > 0) lost.push(`The Arrangement was empty, so its scenes were placed one after another: ${scenes}`);
  } else {
    const waiting = midi.reduce((sum, t) => sum + sessionClips(t).filter((c) => c?.notes.length).length, 0);
    if (waiting > 0) lost.push(`Session clips left out, because the Arrangement has notes: ${waiting}`);
  }

  // Groups pass their volume and switch on to the Tracks inside
  const levels = (track: Tag | undefined, depth = 0): { gain: number; on: boolean } => {
    if (!track || depth > 16) return { gain: 1, on: true };
    const group = value(track, 'TrackGroupId');
    const outer = levels(group && group !== '-1' ? tracks.find((t) => t.name === 'GroupTrack' && attr(t, 'Id') === group) : undefined, depth + 1);
    const own = at(track, 'DeviceChain/Mixer');
    return { gain: outer.gain * num(own, 'Volume/Manual', 1), on: outer.on && value(own, 'Speaker/Manual') !== 'false' };
  };

  // Only what some part plays becomes a sample, each file once per tuning
  const samples: SongSample[] = [];
  const match = folder && sampleMatcher(folder);
  const several: string[] = [];
  const use = (found: ReturnType<typeof simplerOf>, track: string, tuned: boolean): SamplePlay | undefined => {
    const path = found && match?.(found.ref)?.path;
    if (!found || !path) return undefined;
    // Drum hits carry no pitch and play at C2, so a pad's root is its transposition around it
    const root = tuned ? found.root : 36 + found.root - 60;
    const key = root === 36 ? undefined : root;
    let sample = samples.findIndex((s) => s.path === path && s.root === key);
    if (sample < 0) sample = samples.push({ path, fileName: path.split('/').pop()!, ...(key === undefined ? {} : { root: key }) }) - 1;
    if (found.several && !several.includes(track)) several.push(track);
    return { sample, ...found.play };
  };

  const parts: MidiPart[] = [];
  const replaced: string[] = [];
  const reshaped: string[] = [];
  midi.forEach((track, i) => {
    if (songs[i].length === 0) return;
    const name = (value(track, 'Name/EffectiveName') ?? `Track ${i + 1}`).replace(/^\d+-/, '').trim();
    const pads = all(at(track, 'DeviceChain/DeviceChain'), 'DrumBranch');
    // A clap or kick sample in Simpler is played on one key and has no pads
    const oneShot = new Set(songs[i].map((n) => n.key)).size === 1 ? byName(PADS, name) : undefined;
    const drums = oneShot !== undefined || pads.length > 0 || all(at(track, 'DeviceChain/DeviceChain'), 'DrumGroupDevice').length > 0;
    // Live counts the pad's note backwards from 128
    const padKeys = new Map(pads.map((p) => [128 - num(p, 'BranchInfo/ReceivingNote', 0), byName(PADS, value(p, 'Name/EffectiveName') ?? '')]));
    const { gain, on } = levels(track);

    const devices = at(track, 'DeviceChain/DeviceChain');
    let play: SamplePlay | undefined;
    const padPlays: Record<number, SamplePlay> = {};
    let keys = songs[i];
    if (pads.length > 0) {
      for (const pad of pads) {
        const key = 128 - num(pad, 'BranchInfo/ReceivingNote', 0);
        const found = use(simplerOf(pad), name, false);
        const choke = num(pad, 'BranchInfo/ChokeGroup', 0);
        if (found) padPlays[key] = { ...found, envelope: undefined, ...(choke > 0 ? { cut: choke } : {}) };
      }
    } else {
      play = use(simplerOf(devices), name, !drums);
      if (drums && play) for (const n of songs[i]) padPlays[n.key] = { ...play, envelope: undefined };
    }
    // A pad with its own sample keeps Live's key, so that two kicks stay two lanes
    if (drums) keys = songs[i].map((n) => ({ ...n, key: padPlays[n.key] ? 128 + n.key : (padKeys.get(n.key) ?? oneShot ?? n.key) }));
    const padByLane = Object.fromEntries(Object.entries(padPlays).map(([key, p]) => [128 + Number(key), p]));
    if (!drums && !play) replaced.push(name);
    if (NOTE_DEVICES.some((d) => all(at(track, 'DeviceChain/DeviceChain'), d).some((t) => value(t, 'On/Manual') !== 'false'))) reshaped.push(name);
    parts.push({
      name,
      channel: drums ? 9 : 0,
      program: byName(SOUNDS, name) ?? SAW_LEAD,
      notes: keys,
      ...(play && !drums ? { play } : {}),
      ...(drums && Object.keys(padByLane).length ? { pads: padByLane } : {}),
      mixer: { gain: Math.min(2, Math.max(0, gain)), pan: Math.min(1, Math.max(0, 0.5 + num(track, 'DeviceChain/Mixer/Pan/Manual', 0) / 2)), muted: !on },
    });
  });

  const uneven: string[] = [];
  audioTracks.forEach((track, i) => {
    const name = (value(track, 'Name/EffectiveName') ?? `Audio ${i + 1}`).replace(/^\d+-/, '').trim();
    const hits = audioClips[i].flatMap(({ clip, start, inSession }, group) => {
      const sampleRef = at(clip, 'SampleRef');
      const ref = sampleRef && fileRefOf(sampleRef);
      const path = ref && match?.(ref)?.path;
      if (!path) return [];
      const read = readAudio(clip, start, bpm, inSession);
      if (read.uneven && !uneven.includes(name)) uneven.push(name);
      let sample = samples.findIndex((s) => s.path === path && s.root === undefined);
      if (sample < 0) sample = samples.push({ path, fileName: path.split('/').pop()! }) - 1;
      return read.hits.map((hit) => ({ sample, group, ...hit }));
    });
    if (!hits.length) return;
    const { gain, on } = levels(track);
    parts.push({ name, channel: 9, program: 0, notes: [], audio: hits, mixer: { gain: Math.min(2, Math.max(0, gain)), pan: Math.min(1, Math.max(0, 0.5 + num(track, 'DeviceChain/Mixer/Pan/Manual', 0) / 2)), muted: !on } });
  });
  if (uneven.length > 0) lost.push(`Stretched unevenly in Live, so timing may drift on: ${uneven.join(', ')}`);

  // Recorded takes that were not chosen are not heard in Live either
  const audio = tracks.reduce((sum, t) => sum + all(t, 'AudioClip').length - all(at(t, 'TakeLanes'), 'AudioClip').length, 0);
  if (audio > 0 && !folder) lost.push(`Audio clips left out, because a Live Set only points to the sound files: ${audio}`);
  const refs = tracks.flatMap(sampleRefs);
  const files: string[] = [];
  if (folder) {
    const missing: string[] = [];
    const match = sampleMatcher(folder);
    for (const ref of refs) {
      const found = match(ref)?.path;
      if (found) {
        if (!files.includes(found)) files.push(found);
      } else if (!missing.includes(ref.name)) missing.push(ref.name);
    }
    const { names, more } = namesList(missing);
    if (missing.length > 0) lost.push(`Sound files not found in the project folder. Collect All and Save in Live, then import again: ${names}${more > 0 ? ` and ${more} more` : ''}`);
  } else if (refs.length > 0) {
    lost.push('This Live Set plays sound files. Open its whole project folder to see which are missing');
  }
  if (replaced.length > 0) lost.push(`Live's instruments stay in Live. Similar sounds play instead on: ${replaced.join(', ')}`);
  if (reshaped.length > 0) lost.push(`MIDI effects such as an arpeggiator change the notes in Live; here they play as written on: ${reshaped.join(', ')}`);
  if (several.length > 0) lost.push(`Only the first sample of each multi-sample instrument is used on: ${several.join(', ')}`);
  lost.push('Effects, sends and automation were not taken along');
  return { bpm, beatsPerBar, beatUnit, parts, lost, ...(folder ? { files, samples } : {}) };
}
