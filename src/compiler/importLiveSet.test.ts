import { describe, expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { emptyProject } from '../store/presets';
import { compileProject } from './compileProject';
import { parseLiveSet } from './importLiveSet';
import { addMidiToProject } from './importMidi';
import type { LiveFolder } from './liveFiles';

// The shape of a Set saved by Live 11, without what the import does not read
const v = (tag: string, value: string | number | boolean) => `<${tag} Value="${value}" />`;
const manual = (tag: string, value: string | number | boolean) => `<${tag}><LomId Value="0" />${v('Manual', value)}</${tag}>`;
const note = (time: number, length: number, on = true) => `<MidiNoteEvent Time="${time}" Duration="${length}" Velocity="127" IsEnabled="${on}" NoteId="1" />`;
const clip = (c: { start?: number; end?: number; loop?: [number, number]; from?: number; loops?: boolean; key?: number; notes: string; off?: boolean }) =>
  `<MidiClip Id="0" Time="${c.start ?? 0}">${v('CurrentStart', c.start ?? 0)}${v('CurrentEnd', c.end ?? 4)}<Loop>${v('LoopStart', c.loop?.[0] ?? 0)}${v('LoopEnd', c.loop?.[1] ?? 4)}${v('StartRelative', c.from ?? 0)}${v('LoopOn', c.loops ?? true)}</Loop>${v('Disabled', c.off ?? false)}<Notes><KeyTracks><KeyTrack Id="0"><Notes>${c.notes}</Notes>${v('MidiKey', c.key ?? 60)}</KeyTrack></KeyTracks></Notes></MidiClip>`;
const track = (t: { name: string; arranged?: string; slots?: Array<string | null>; devices?: string; gain?: number; pan?: number; on?: boolean; group?: number }) =>
  `<MidiTrack Id="9"><Name>${v('EffectiveName', t.name)}</Name>${v('TrackGroupId', t.group ?? -1)}<DeviceChain><Mixer>${manual('Volume', t.gain ?? 1)}${manual('Pan', t.pan ?? 0)}${manual('Speaker', t.on ?? true)}</Mixer><MainSequencer><ClipSlotList>${(t.slots ?? []).map((s, i) => `<ClipSlot Id="${i}"><ClipSlot>${s ? `<Value>${s}</Value>` : '<Value />'}</ClipSlot></ClipSlot>`).join('')}</ClipSlotList><ClipTimeable><ArrangerAutomation><Events>${t.arranged ?? ''}</Events></ArrangerAutomation></ClipTimeable></MainSequencer><DeviceChain><Devices>${t.devices ?? ''}</Devices></DeviceChain></DeviceChain></MidiTrack>`;
const liveSet = (tracks: string, { bpm = 126, signature = 201, master = 'MasterTrack' } = {}) =>
  new Uint8Array(gzipSync(`<?xml version="1.0" encoding="UTF-8"?>\n<Ableton Creator="Ableton Live 11.3.3"><LiveSet><Tracks>${tracks}</Tracks><${master}><DeviceChain><Mixer>${manual('TimeSignature', signature)}${manual('Tempo', bpm)}</Mixer></DeviceChain></${master}></LiveSet></Ableton>`));

// Live 11 writes the absolute Path too; the import must never carry it along
const fileRef = (rel: string, size: number) => `<FileRef><RelativePathType Value="3" /><RelativePath Value="${rel}" /><Path Value="/Users/someone/${rel}" /><OriginalFileSize Value="${size}" /></FileRef>`;
// Live 9/10 shape
const legacyRef = (dirs: string[], name: string, size: number) =>
  `<FileRef><RelativePath>${dirs.map((d) => `<RelativePathElement Id="1" Dir="${d}" />`).join('')}</RelativePath><Name Value="${name}" /><SearchHint><FileSize Value="${size}" /></SearchHint></FileRef>`;
const simplerOf = (...refs: string[]) => `<OriginalSimpler><Player><MultiSampleMap><SampleParts>${refs.map((r) => `<MultiSamplePart><SampleRef>${r}</SampleRef></MultiSamplePart>`).join('')}</SampleParts></MultiSampleMap></Player></OriginalSimpler>`;
const audioClip = (ref: string, disabled = false) => `<AudioClip Id="0">${v('Disabled', disabled)}<SampleRef>${ref}</SampleRef></AudioClip>`;
const audioTrack = (inner: string) => `<AudioTrack Id="3"><DeviceChain><MainSequencer><Sample><ArrangerAutomation><Events>${inner}</Events></ArrangerAutomation></Sample></MainSequencer></DeviceChain></AudioTrack>`;
const lead = (devices: string) => track({ name: 'Lead', devices, arranged: clip({ notes: note(0, 1) }) });
const folder = (...paths: string[]): LiveFolder => ({ setPath: 'P/Song.als', files: paths.map((path) => ({ path, size: 10 })) });
const NOT_FOUND = 'Sound files not found in the project folder. Collect All and Save in Live, then import again: ';

let id = 0;
const makeId = (p: string) => `${p}${++id}`;

describe('Live Set import', () => {
  it('writes out loops in the Arrangement, from the clip’s own start point to its end', async () => {
    const song = await parseLiveSet(liveSet(track({ name: '1-Deep Bass', arranged: clip({ start: 4, end: 10, loop: [0, 4], from: 2, notes: note(0, 1) + note(3, 2) + note(1, 1, false) }) })));
    expect(song).toMatchObject({ bpm: 126, beatsPerBar: 4, beatUnit: 4 });
    // Starts at beat 2 of the loop: its last note first, cut where the loop ends, then the whole loop once
    expect(song.parts[0].notes.map((n) => [n.start, n.length, n.velocity])).toEqual([[5, 1, 1], [6, 1, 1], [9, 1, 1]]);
    expect(song.parts[0]).toMatchObject({ name: 'Deep Bass', program: 38 });
  });

  it('brings tempo, 6/8, mixer and group levels, also from Live 12’s renamed master, and compiles', async () => {
    const group = `<GroupTrack Id="7"><DeviceChain><Mixer>${manual('Volume', 0.5)}${manual('Speaker', false)}</Mixer></DeviceChain></GroupTrack>`;
    const song = await parseLiveSet(liveSet(group + track({ name: 'A &amp; B', gain: 0.5, pan: -1, group: 7, arranged: clip({ notes: note(0, 1) }) }), { signature: 302, bpm: 90, master: 'MainTrack' }));
    const doc = addMidiToProject(emptyProject(), song, makeId);
    expect(doc).toMatchObject({ bpm: 90, beatsPerCycle: 3, beatUnit: 8 });
    expect(doc.tracks[0]).toMatchObject({ name: 'A & B', mixer: { gain: 0.25, pan: 0, muted: true } });
    expect(compileProject(doc).warnings).toEqual([]);
  });

  it('plays drum pads by their name, not by where they sit in the rack', async () => {
    const pad = (name: string, key: number) => `<DrumBranch><Name>${v('EffectiveName', name)}</Name><BranchInfo>${v('ReceivingNote', 128 - key)}</BranchInfo></DrumBranch>`;
    const devices = `<DrumGroupDevice><Branches>${pad('Clap 808', 60)}${pad('Mystery', 36)}</Branches></DrumGroupDevice>`;
    const song = await parseLiveSet(liveSet(track({ name: 'Kit', devices, arranged: clip({ key: 60, notes: note(0, 1) }) + clip({ key: 36, notes: note(1, 1) }) })));
    const doc = addMidiToProject(emptyProject(), song, makeId);
    expect(doc.tracks[0].clips[0].grid!.drumLanes.map((l) => l.sound)).toEqual(['cp', 'bd']);
  });

  it('plays a one-shot drum sample outside a rack as a drum, but not a melody of that name', async () => {
    const song = await parseLiveSet(liveSet(track({ name: 'clap asian jazz', arranged: clip({ notes: note(2, 0.5) }) }) + track({ name: 'Snap Lead', arranged: clip({ notes: note(0, 1) }) + clip({ key: 62, notes: note(1, 1) }) })));
    expect(song.parts.map((p) => [p.channel, p.notes.map((n) => n.key)])).toEqual([[9, [39]], [0, [60, 62]]]);
  });

  it('lays Session scenes one after another when the Arrangement is empty', async () => {
    const song = await parseLiveSet(liveSet(track({ name: 'Lead', slots: [clip({ notes: note(0, 1) }), null, clip({ notes: note(1, 1) })] }) + track({ name: 'Pad', slots: [clip({ loop: [0, 8], notes: note(4, 1) })] })));
    expect(song.parts.map((p) => p.notes.map((n) => n.start))).toEqual([[0, 4, 9], [4]]);
    expect(song.lost).toContain('The Arrangement was empty, so its scenes were placed one after another: 2');
  });

  it('says what was left out', async () => {
    const song = await parseLiveSet(liveSet(track({ name: 'Lead', arranged: clip({ notes: note(0, 1) }) + clip({ start: 4, end: 8, off: true, notes: note(0, 1) }), slots: [clip({ notes: note(0, 1) })] }) + '<AudioTrack Id="3"><AudioClip Id="0" /></AudioTrack>'));
    expect(song.parts[0].notes).toHaveLength(1);
    expect(song.lost).toEqual([
      'Session clips left out, because the Arrangement has notes: 1',
      'Audio clips left out, because a Live Set only points to the sound files: 1',
      "Live's instruments stay in Live. Similar sounds play instead on: Lead",
      'Effects, sends and automation were not taken along',
    ]);
  });

  it('leaves unused takes out of the count, and names tracks whose notes a MIDI effect changes', async () => {
    const effect = (on: boolean) => `<MidiArpeggiator>${manual('On', on)}</MidiArpeggiator>`;
    const notes = clip({ notes: note(0, 1) });
    const take = '<AudioTrack Id="3"><TakeLanes><TakeLanes><TakeLane Id="0"><AudioClip Id="0" /></TakeLane></TakeLanes></TakeLanes></AudioTrack>';
    const song = await parseLiveSet(liveSet(track({ name: 'Arp', devices: effect(true), arranged: notes }) + track({ name: 'Plain', devices: effect(false), arranged: notes }) + take));
    expect(song.lost!.filter((l) => l.startsWith('Audio'))).toEqual([]);
    expect(song.lost).toContain('MIDI effects such as an arpeggiator change the notes in Live; here they play as written on: Arp');
  });

  it('turns away other files, and ends on a loop that would repeat without end', async () => {
    await expect(parseLiveSet(new Uint8Array([1, 2, 3]))).rejects.toThrow('Not an Ableton Live Set');
    await expect(parseLiveSet(new Uint8Array(gzipSync('<html></html>')))).rejects.toThrow('Not an Ableton Live Set');
    const song = await parseLiveSet(liveSet(track({ name: 'X', arranged: clip({ end: 1e12, loop: [0, 0.02], notes: note(3, 1) }) })));
    expect(song.parts).toEqual([]);
  });

  it('names the files the Set uses and lists those not found by name only', async () => {
    const audio = audioTrack(audioClip(legacyRef(['Samples', 'Recorded'], 'vox.wav', 20)));
    const song = await parseLiveSet(liveSet(lead(simplerOf(fileRef('Samples/Imported/lead.wav', 10))) + audio), folder('P/Samples/Imported/lead.wav'));
    expect(song.files).toEqual(['P/Samples/Imported/lead.wav']);
    expect(song.lost).toContain(NOT_FOUND + 'vox.wav');
    expect(JSON.stringify(song)).not.toContain('/Users/');
  });

  it('stores a file used twice once, and leaves out takes, frozen copies and disabled clips', async () => {
    const vox = legacyRef(['Samples'], 'vox.wav', 20);
    const lane = `<TakeLanes><TakeLanes><TakeLane Id="0"><AudioClip Id="0">${v('Disabled', false)}<SampleRef>${vox}</SampleRef></AudioClip></TakeLane></TakeLanes></TakeLanes>`;
    const frozen = `<DeviceChain><FreezeSequencer><SampleRef>${vox}</SampleRef></FreezeSequencer></DeviceChain>`;
    const rest = `<AudioTrack Id="4">${frozen}${lane}</AudioTrack>` + audioTrack(audioClip(vox, true));
    const song = await parseLiveSet(liveSet(lead(simplerOf(fileRef('Samples/Imported/lead.wav', 10))) + lead(simplerOf(fileRef('Samples/Imported/lead.wav', 10))) + rest), folder('P/Samples/Imported/lead.wav'));
    expect(song.files).toEqual(['P/Samples/Imported/lead.wav']);
    expect(song.lost!.join('\n')).not.toContain('vox.wav');
  });

  it('shortens a long list of missing files', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `s${i}.wav`);
    const song = await parseLiveSet(liveSet(lead(simplerOf(...names.map((n) => fileRef(`Samples/${n}`, 1))))), folder());
    expect(song.lost).toContain(`${NOT_FOUND}${names.slice(0, 10).join(', ')} and 2 more`);
  });

  it('says the project folder would bring the sounds when only the .als was opened', async () => {
    const song = await parseLiveSet(liveSet(lead(simplerOf(fileRef('Samples/Imported/lead.wav', 10)))));
    expect(song.files).toBeUndefined();
    expect(song.lost).toContain('This Live Set plays sound files. Open its whole project folder to see which are missing');
  });

  it('keeps today’s result for a Set without sound files', async () => {
    const song = await parseLiveSet(liveSet(lead('')));
    expect(song.lost!.join('\n')).not.toContain('sound files');
  });
});

describe('Live folder samples', () => {
  // Live 11's Simpler: 1000 frames long, played from a quarter in, one octave-and-a-bit tuning
  const part = (file: string, extra = '') =>
    `<MultiSamplePart>${v('RootKey', 48)}${v('Detune', 0)}${v('SampleStart', 250)}${v('SampleEnd', 1000)}<SampleRef>${fileRef(file, 10)}${v('DefaultDuration', 1000)}</SampleRef>${extra}</MultiSamplePart>`;
  const simpler = (file: string, { mode = 0, transpose = 0, volume = -6 } = {}) =>
    `<OriginalSimpler><Player><MultiSampleMap><SampleParts>${part(file)}</SampleParts></MultiSampleMap></Player><Pitch>${manual('TransposeKey', transpose)}</Pitch><VolumeAndPan>${manual('Volume', volume)}<Envelope>${manual('AttackTime', 2)}${manual('DecayTime', 100)}${manual('SustainLevel', 0.5)}${manual('ReleaseTime', 250)}</Envelope></VolumeAndPan><Globals>${v('PlaybackMode', mode)}</Globals></OriginalSimpler>`;
  /** As the app does: every sample's audio was read. */
  const load = async (tracks: string, ...paths: string[]) => {
    const song = await parseLiveSet(liveSet(tracks), folder(...paths));
    song.samples!.forEach((s, i) => Object.assign(s, { file: new Blob(), id: `smp${i}` }));
    return { song, doc: addMidiToProject(emptyProject(), song, makeId) };
  };

  it('plays a Simpler with its own sample, tuned, trimmed and shaped as in Live, keeping the written notes', async () => {
    const { song, doc } = await load(lead(simpler('Samples/My Pluck.wav', { transpose: 2 })), 'P/Samples/My Pluck.wav');
    expect(doc.customSamples).toEqual([{ id: 'smp0', kind: 'file', name: 'my_pluck', fileName: 'My Pluck.wav', root: 46 }]);
    const code = compileProject(doc).cleanCode;
    expect(code).toContain(`.s('my_pluck')`);
    expect(code).toContain('c4');
    expect(code).toContain('.begin(0.25)');
    expect(code).toContain('.adsr("0.002:0.1:0.5:0.25")');
    expect(doc.tracks[0].mixer.gain).toBeCloseTo(10 ** (-6 / 20));
    expect(song.lost!.join()).not.toContain('Similar sounds');
  });

  it('lets a one-shot ring out', async () => {
    const { doc } = await load(lead(simpler('a.wav', { mode: 1 })), 'P/a.wav');
    expect(doc.tracks[0].nodes.map((n) => n.type)).not.toContain('envelope');
  });

  it('gives each Drum Rack pad its own sample, choke group and level', async () => {
    const pad = (name: string, key: number, file: string) =>
      `<DrumBranch><Name>${v('EffectiveName', name)}</Name><BranchInfo>${v('ReceivingNote', 128 - key)}${v('ChokeGroup', 1)}</BranchInfo><DeviceChain>${simpler(file)}</DeviceChain></DrumBranch>`;
    const devices = `<DrumGroupDevice><Branches>${pad('Kick', 36, 'x/kick.wav')}${pad('Kick 2', 35, 'y/kick.wav')}</Branches></DrumGroupDevice>`;
    const { doc } = await load(track({ name: 'Kit', devices, arranged: clip({ key: 36, notes: note(0, 1) }) + clip({ key: 35, notes: note(1, 1) }) }), 'P/x/kick.wav', 'P/y/kick.wav');
    const lanes = doc.tracks[0].clips[0].grid!.drumLanes;
    expect(lanes.map((l) => l.sound).sort()).toEqual(['kick', 'kick_2']);
    expect(lanes[0]).toMatchObject({ ownSound: true, cut: 1, begin: 0.25, gain: 0.5 });
    // Pad root 48 is an octave below Live's middle C: at C2 it plays an octave up
    expect(doc.customSamples![0]).toMatchObject({ root: 24 });
    expect(compileProject(doc).cleanCode).toContain('.begin(0.25).cut(1)');
  });

  it('keeps the stand-in sound when the audio could not be read', async () => {
    const song = await parseLiveSet(liveSet(lead(simpler('a.wav'))), folder('P/a.wav'));
    const doc = addMidiToProject(emptyProject(), song, makeId);
    expect(doc.customSamples ?? []).toEqual([]);
    expect(compileProject(doc).cleanCode).toContain('gm_');
  });
});

describe('Live folder audio clips', () => {
  const marker = (sec: number, beat: number) => `<WarpMarker Id="0" SecTime="${sec}" BeatTime="${beat}" />`;
  const audio = (c: { start?: number; end?: number; loop: [number, number]; loops?: boolean; warp?: string[]; mode?: number; pitch?: number; file?: string }) =>
    `<AudioClip Id="0">${v('CurrentStart', c.start ?? 0)}${v('CurrentEnd', c.end ?? 4)}<Loop>${v('LoopStart', c.loop[0])}${v('LoopEnd', c.loop[1])}${v('StartRelative', 0)}${v('LoopOn', c.loops ?? false)}</Loop>${v('Disabled', false)}${v('IsWarped', !!c.warp)}${v('WarpMode', c.mode ?? 4)}<WarpMarkers>${(c.warp ?? []).join('')}</WarpMarkers>${v('PitchCoarse', c.pitch ?? 0)}${v('PitchFine', 0)}${v('SampleVolume', 0.5)}<SampleRef>${fileRef(c.file ?? 'a.wav', 10)}</SampleRef></AudioClip>`;
  /** The project is at 120 BPM: one bar of 4/4 lasts two seconds. The file lasts ten. */
  const load = async (clips: string) => {
    const song = await parseLiveSet(liveSet(audioTrack(clips), { bpm: 120 }), folder('P/a.wav'));
    song.samples?.forEach((s, i) => Object.assign(s, { file: new Blob(), id: `smp${i}`, seconds: 10 }));
    const doc = addMidiToProject(emptyProject(), song, makeId);
    return { song, doc, code: compileProject(doc).cleanCode };
  };

  it('places an unwarped clip off the bar line, one event per bar at its own place in the file', async () => {
    const { doc, code } = await load(audio({ start: 2, end: 8, loop: [1, 4] }));
    expect(doc.tracks[0].clips).toMatchObject([{ mode: 'audio', startBar: 0, lengthBars: 2, regions: [{ sample: 'a', at: 0.5, start: 1, seconds: 3, gain: 0.5 }] }]);
    expect(code).toContain('cat(s("a").begin(0.1).end(0.2).attack(0.01).release(0.01).postgain(0.5).compress(0.5, 1), s("a").begin(0.2).end(0.4).attack(0.01).release(0.01).postgain(0.5))');
  });

  it('lets an unwarped pitch change the speed', async () => {
    const { code } = await load(audio({ loop: [0, 2], pitch: 12 }));
    // Twice as fast: two seconds of file in half a bar
    expect(code).toContain('s("a").begin(0).end(0.2).attack(0.01).release(0.01).speed(2).postgain(0.5).compress(0, 0.5)');
  });

  it('stretches a warped clip to the tempo, keeps its pitch, and repeats its loop', async () => {
    // Four beats in one second of file: 240 BPM, so half speed at 120
    const clips = audio({ end: 8, loop: [0, 4], loops: true, warp: [marker(0, 0), marker(1, 4)] });
    const { code, doc, song } = await load(clips);
    expect(doc.tracks[0].clips[0].regions).toHaveLength(2);
    expect(code).toContain('cat(s("a").begin(0).end(0.1).attack(0.025).release(0.04).speed(0.5).stretch(1).postgain(0.5), s("a").begin(0).end(0.1).attack(0.025).release(0.04).speed(0.5).stretch(1).postgain(0.5))');
    expect(song.lost!.join()).not.toContain('unevenly');
  });

  it('lets Re-Pitch move the pitch with the speed, and names unevenly warped clips', async () => {
    const { code, song } = await load(audio({ loop: [0, 4], mode: 3, warp: [marker(0, 0), marker(1, 4)] }));
    expect(code).toContain('.speed(0.5)');
    expect(code).not.toContain('stretch');
    const uneven = await load(audio({ loop: [0, 4], warp: [marker(0, 0), marker(1, 2), marker(3, 4)] }));
    expect(uneven.song.lost).toContain('Stretched unevenly in Live, so timing may drift on: Track 1'.replace('Track', 'Audio'));
    expect(song.lost!.join()).not.toContain('Audio clips');
  });

  it('puts clips that share a bar into one Clip and keeps others apart', async () => {
    const { doc } = await load(audio({ start: 0, end: 1, loop: [0, 0.5] }) + audio({ start: 2, end: 3, loop: [1, 1.5] }) + audio({ start: 8, end: 9, loop: [0, 0.5] }));
    expect(doc.tracks[0].clips.map((c) => [c.startBar, c.lengthBars, c.regions!.length])).toEqual([[0, 1, 2], [2, 1, 1]]);
    expect(compileProject(doc).warnings).toEqual([]);
  });

  it('keeps what a Project file claims from reaching the code', async () => {
    const { doc } = await load(audio({ loop: [0, 2] }));
    Object.assign(doc.tracks[0].clips[0].regions![0], { sample: 'a");alert(1)//' });
    expect(compileProject(doc).cleanCode).not.toContain('alert');
  });
});
