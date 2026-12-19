import { describe, expect, it } from 'vitest';
import { firstToken, voiceLabel } from './instruments';

describe('voiceLabel', () => {
  it('turns sound ids into readable names', () => {
    expect(voiceLabel('sawtooth')).toBe('Sawtooth');
    expect(voiceLabel('gm_acoustic_bass')).toBe('Acoustic bass');
    expect(voiceLabel('gm_synth_bass_1')).toBe('Synth bass 1');
    expect(voiceLabel('gm_epiano1')).toBe('Epiano 1');
    expect(voiceLabel('wt_digital')).toBe('Digital');
    expect(voiceLabel('white')).toBe('White noise');
  });
});

describe('firstToken', () => {
  it('finds the first note or sample, skipping rests and modifiers', () => {
    expect(firstToken('c3 eb3 g3')).toBe('c3');
    expect(firstToken('~ [bd*2, hh] sd')).toBe('bd');
    expect(firstToken('<[c3,eb3] f3>')).toBe('c3');
    expect(firstToken('sd:3 ~')).toBe('sd');
    expect(firstToken('  ~ - ')).toBe('');
  });
});
