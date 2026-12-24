import { describe, expect, it } from 'vitest';
import { catalogFromSoundMap, filterSounds, packLabel } from './sampleCatalog';

describe('packLabel', () => {
  it('names GitHub packs by owner/repo', () => {
    expect(packLabel('https://raw.githubusercontent.com/tidalcycles/uzu-drumkit/main/')).toBe('tidalcycles/uzu-drumkit');
    expect(packLabel('github:felixroos/dough-samples')).toBe('felixroos/dough-samples');
  });
  it('falls back to host, or local for blobs and missing urls', () => {
    expect(packLabel('https://example.com/samples/')).toBe('example.com');
    expect(packLabel('blob:http://localhost/abc')).toBe('local');
    expect(packLabel(undefined)).toBe('local');
  });
});

describe('catalogFromSoundMap', () => {
  it('keeps samples and wavetables, counts them, skips synths, sorts by name', () => {
    const list = catalogFromSoundMap({
      sawtooth: { data: { type: 'synth' } },
      _base: { data: { type: 'sample', samples: 'https://example.com/' } },
      sd: { data: { type: 'sample', samples: ['a.wav', 'b.wav'], baseUrl: 'github:tidalcycles/uzu-drumkit' } },
      bd: { data: { type: 'sample', samples: ['k.wav'], baseUrl: 'github:tidalcycles/uzu-drumkit' } },
      piano: { data: { type: 'sample', samples: { c3: 'c3.mp3', c4: 'c4.mp3', c5: 'c5.mp3' } } },
      wt_vgame: { data: { type: 'wavetable', samples: ['w.wav'] } },
      my_kick: { data: { type: 'sample', samples: ['blob:http://localhost/x'] } },
    });
    expect(list.map((s) => `${s.name}:${s.count}:${s.pack}`)).toEqual([
      'bd:1:tidalcycles/uzu-drumkit',
      'my_kick:1:local',
      'piano:3:local',
      'sd:2:tidalcycles/uzu-drumkit',
      'wt_vgame:1:local',
    ]);
  });
});

describe('filterSounds', () => {
  const list = [
    { name: 'RolandTR909_bd', count: 4, pack: 'felixroos/dough-samples' },
    { name: 'bd', count: 1, pack: 'tidalcycles/uzu-drumkit' },
    { name: 'hh', count: 2, pack: 'tidalcycles/uzu-drumkit' },
  ];
  it('matches all words against name and pack, ignoring case', () => {
    expect(filterSounds(list, 'BD').map((s) => s.name)).toEqual(['RolandTR909_bd', 'bd']);
    expect(filterSounds(list, '909 bd').map((s) => s.name)).toEqual(['RolandTR909_bd']);
    expect(filterSounds(list, 'uzu').map((s) => s.name)).toEqual(['bd', 'hh']);
    expect(filterSounds(list, '  ')).toHaveLength(3);
  });
});
