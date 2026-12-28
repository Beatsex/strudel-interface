import { describe, expect, it } from 'vitest';
import { storeZip } from '../platform/zip';
import { midiFile, notesOf, type ExportHap } from './exportMidi';
import { parseMidi } from './importMidi';

const hap = (begin: number, duration: number, value: unknown): ExportHap => ({
  whole: { begin }, duration, value, hasOnset: () => true,
});

describe('MIDI export', () => {
  it('writes a file that opens with the tempo, signature, track names, notes and drums', () => {
    const { notes, skipped } = notesOf(
      [hap(0, 0.5, { note: 'c3', velocity: 0.5 }), hap(0.5, 0.25, { note: 64 }), hap(0, 0.25, { s: 'sd' }), hap(0, 1, { s: 'my recording' })],
      3,
    );
    expect(skipped).toBe(1);
    expect(notes.map((n) => [n.start, n.length, n.key, n.drum])).toEqual([[0, 1.5, 48, false], [1.5, 0.75, 64, false], [0, 0.75, 38, true]]);
    const song = parseMidi(midiFile({ bpm: 90, beats: 6, beatUnit: 8, parts: [{ name: 'Bäss', notes }] }));
    expect(song.bpm).toBeCloseTo(90, 3);
    expect([song.beatsPerBar, song.beatUnit]).toEqual([3, 8]);
    expect([...song.parts].sort((a, b) => a.channel - b.channel).map((p) => [p.name, p.channel, p.notes.map((n) => [n.start, n.length, n.key])])).toEqual([
      ['Bäss', 0, [[0, 1.5, 48], [1.5, 0.75, 64]]],
      ['Bäss', 9, [[0, 0.75, 38]]],
    ]);
  });

  it('ends a held note where the same key is struck again', () => {
    const note = (start: number, length: number) => ({ start, length, key: 60, velocity: 100, drum: false });
    const song = parseMidi(midiFile({ bpm: 120, beats: 4, beatUnit: 4, parts: [{ name: 'a', notes: [note(0, 4), note(1, 1), note(1, 1)] }] }));
    expect(song.parts[0].notes.map((n) => [n.start, n.length])).toEqual([[0, 1], [1, 1]]);
  });
});

describe('ZIP', () => {
  it('lists every file with its checksum and place', () => {
    const data = new TextEncoder().encode('123456789');
    const bytes = new Uint8Array(storeZip([{ name: 'a.wav', data }, { name: 'b.wav', data }]).flatMap((p) => [...p]));
    const view = new DataView(bytes.buffer);
    const end = bytes.length - 22;
    expect(view.getUint32(end, true)).toBe(0x06054b50);
    expect(view.getUint16(end + 10, true)).toBe(2);
    const directory = view.getUint32(end + 16, true);
    // The check value of CRC-32
    expect(view.getUint32(directory + 16, true)).toBe(0xcbf43926);
    const second = view.getUint32(directory + 46 + 5 + 42, true);
    expect(view.getUint32(second, true)).toBe(0x04034b50);
  });
});
