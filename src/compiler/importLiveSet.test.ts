import { describe, expect, it } from 'vitest';
import { gzipSync } from 'node:zlib';
import { emptyProject } from '../store/presets';
import { compileProject } from './compileProject';
import { parseLiveSet } from './importLiveSet';
import { addMidiToProject } from './importMidi';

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
});
