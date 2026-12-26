import { expect, it } from 'vitest';
import type { MidiSong } from '../compiler/importMidi';
import { useProjectStore } from './useProjectStore';

const song = (bpm: number): MidiSong => ({
  bpm,
  beatsPerBar: 4,
  beatUnit: 4,
  parts: [{ name: 'Lead', channel: 0, program: 81, notes: [{ start: 0, length: 1, key: 60, velocity: 0.8 }] }],
  lost: [],
});
const store = () => useProjectStore.getState();

it('says at what tempo a Live Set plays that is too fast, and advises an empty project only when one would help', () => {
  store().newEmptyProject();
  store().importMidi(song(250));
  expect(store().project.bpm).toBe(240);
  expect(store().importNotes).toEqual(['The Live Set has 250 BPM. Tempos from 30 to 240 BPM are possible, so it plays at 240']);

  store().importMidi(song(100));
  expect(store().importNotes).toEqual(['The open project keeps its tempo; the Live Set has 100 BPM. Import into an empty project to take it over']);

  store().newEmptyProject();
  store().importMidi(song(100));
  expect(store().importNotes).toEqual([]);
});
