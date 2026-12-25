import { describe, expect, it } from 'vitest';
import { playableSounds } from './bankFallback';

describe('playableSounds', () => {
  const sounds = { rolandtr808_bd: 1, bd: 1, '9000_cr': 1 };
  it('drops the bank only when it lacks the sound and the plain name exists', () => {
    expect(playableSounds({ s: 'bd', bank: 'RolandTR808' }, sounds)).toEqual({ s: 'bd', bank: 'RolandTR808' });
    expect(playableSounds({ s: '9000_cr', bank: 'RolandTR808', gain: 1 }, sounds)).toEqual({ s: '9000_cr', gain: 1 });
    expect(playableSounds({ s: 'nope', bank: 'RolandTR808' }, sounds)).toEqual({ s: 'nope', bank: 'RolandTR808' });
  });
  it('drops an unknown reverb sound, which would silence the note', () => {
    expect(playableSounds({ s: 'nope', bank: 'x', ir: 'gone', room: 1 }, sounds)).toEqual({ s: 'nope', bank: 'x', room: 1 });
    expect(playableSounds({ s: 'bd', ir: 'sine' }, { sine: { data: { type: 'synth' } } })).toEqual({ s: 'bd' });
    expect(playableSounds({ s: 'bd', ir: 'HALL' }, { hall: { data: { samples: ['x.wav'] } } })).toEqual({ s: 'bd', ir: 'HALL' });
  });
});
