import { describe, expect, it } from 'vitest';
import { emptyProject } from '../store/presets';
import { compileProject } from './compileProject';
import { addMidiToProject, parseMidi, programSound } from './importMidi';
import { signatureLabel } from './timeSignature';

const u32 = (n: number) => [n >>> 24, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (id: string, body: number[]) => [...[...id].map((c) => c.charCodeAt(0)), ...u32(body.length), ...body];
const file = (...tracks: number[][]) => new Uint8Array([...chunk('MThd', [0, 1, 0, tracks.length, 0, 96]), ...tracks.flatMap((t) => chunk('MTrk', t))]);
const END = [0, 0xff, 0x2f, 0];

const song = file(
  // 100 BPM, 3/4 written as 6/8
  [0, 0xff, 0x51, 3, 0x09, 0x27, 0xc0, 0, 0xff, 0x58, 4, 4, 2, 24, 8, ...END],
  // "Bass" on program 33: c2 for a beat, then eb2 with running status and a zero-velocity note off, in bar 6
  [0, 0xff, 0x03, 4, 0x42, 0x61, 0x73, 0x73, 0, 0xc0, 33, 0, 0x90, 36, 127, 96, 36, 0, 0x8e, 0x00, 39, 64, 48, 39, 0, ...END],
  // Drums: kick, then a triplet of closed hats
  [0, 0x99, 36, 100, 0, 42, 100, 32, 42, 100, 32, 42, 100, 32, 0x89, 36, 0, 0, 42, 0, 0, 42, 0, 0, 42, 0, ...END],
);
let id = 0;
const makeId = (p: string) => `${p}${++id}`;

describe('MIDI import', () => {
  it('reads tempo, time signature, names, programs, running status and two-byte times', () => {
    const midi = parseMidi(song);
    expect(midi.bpm).toBeCloseTo(100, 1);
    expect(midi.beatsPerBar).toBe(4);
    expect(midi.parts.map((p) => [p.name, p.channel, p.program, p.notes.length])).toEqual([['Bass', 0, 33, 2], ['', 9, 0, 4]]);
    expect(midi.parts[0].notes[1]).toMatchObject({ start: 1 + 1792 / 96, length: 0.5, key: 39 });
  });

  it('makes editable clips that compile and keep pitch, time and kit', () => {
    const doc = addMidiToProject(emptyProject(), parseMidi(song), makeId);
    const [bass, drums] = doc.tracks;
    expect(doc).toMatchObject({ bpm: 100, beatsPerCycle: 4, loopEnd: 5 });
    expect(bass.nodes[0].params.synth).toBe('gm_electric_bass_finger');
    expect(bass.clips.map((c) => [c.startBar, c.lengthBars, c.grid!.notes.map((n) => [n.pitch, n.step, n.length])])).toEqual([
      [0, 1, [['c2', 0, 4]]],
      [4, 1, [['eb2', 14 + 16 / 24, 1 + 8 / 24]]],
    ]);
    expect(drums.clips[0].grid).toMatchObject({ stepsPerBar: 12, drumLanes: [{ sound: 'bd', steps: [0] }, { sound: 'hh', steps: [0, 1, 2] }] });
    expect(compileProject(doc).warnings).toEqual([]);
  });

  it('keeps the written time signature, also one the transport does not offer', () => {
    const signed = (numerator: number, power: number) =>
      addMidiToProject(emptyProject(), parseMidi(file([0, 0xff, 0x58, 4, numerator, power, 24, 8, ...END], [0, 0x90, 60, 100, 96, 0x80, 60, 0, ...END])), makeId);
    expect(signatureLabel(signed(6, 3))).toBe('6/8');
    expect(signatureLabel(signed(3, 2))).toBe('3/4');
    expect(signatureLabel(signed(11, 3))).toBe('11/8');
    expect(signatureLabel(signed(0, 3))).toBe('4/4');
  });

  it('adds to a project that has tracks without touching its tempo or loop', () => {
    const once = addMidiToProject(emptyProject(), parseMidi(song), makeId);
    const twice = addMidiToProject({ ...once, bpm: 90, loopEnd: 2 }, parseMidi(song), makeId);
    expect(twice).toMatchObject({ bpm: 90, loopEnd: 2 });
    expect(twice.tracks).toHaveLength(4);
    expect(new Set(twice.tracks.map((t) => t.orbit)).size).toBe(4);
  });

  it('knows all 128 programs and rejects files it cannot read', () => {
    expect(programSound(0)).toBe('gm_piano');
    expect(programSound(24)).toBe('gm_acoustic_guitar_nylon');
    expect(programSound(80)).toBe('gm_lead_1_square');
    expect(programSound(127)).toBe('gm_gunshot');
    expect(() => parseMidi(new Uint8Array([1, 2, 3]))).toThrow('Not a MIDI file');
    expect(() => parseMidi(song.slice(0, 70))).toThrow();
  });
});
