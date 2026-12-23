import { describe, expect, it } from 'vitest';
import { NODE_TEMPLATES, type PatchNode, type PatchNodeType } from '../../types/project';
import { duplicateFx, duplicateFxNotice, firstToken, SYNTH_SOUNDS, voiceControls, voiceLabel } from './instruments';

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

describe('duplicateFx', () => {
  const node = (id: string, type: PatchNodeType, params = {}, bypassed = false): PatchNode => ({
    id,
    type,
    label: NODE_TEMPLATES[type].label,
    position: { x: 0, y: 0 },
    params,
    bypassed,
  });
  it('flags a second single-use effect but not stacks or sources', () => {
    const nodes = [node('r', 'reverb'), node('s', 'notePattern')];
    expect(duplicateFx(nodes, 'reverb')?.id).toBe('r');
    expect(duplicateFx(nodes, 'delay')).toBeUndefined();
    expect(duplicateFx(nodes, 'notePattern')).toBeUndefined();
    expect(duplicateFx(nodes, 'stack')).toBeUndefined();
  });
  it('ignores bypassed modules, and a high-pass next to a low-pass', () => {
    expect(duplicateFx([node('r', 'reverb', {}, true)], 'reverb')).toBeUndefined();
    expect(duplicateFx([node('f', 'filter', { filterType: 'hpf' })], 'filter')).toBeUndefined();
    expect(duplicateFx([node('f', 'filter', { filterType: 'lpf' })], 'filter')?.id).toBe('f');
  });
  it('words a notice naming the module in the way', () => {
    expect(duplicateFxNotice(node('r', 'reverb'), 'reverb')).toContain('overwrites the first');
  });
});

describe('voiceControls', () => {
  it('offers every control a starting sound sets', () => {
    for (const { label, params: p } of SYNTH_SOUNDS) {
      const has = voiceControls(p.waveform!);
      if (p.fm) expect(has, label).toContain('fm');
      if (p.noise) expect(has, label).toContain('noise');
      if (p.vibmod) expect(has, label).toContain('vibrato');
      if (p.penv) expect(has, label).toContain('pitch');
      if (p.partials) expect(has, label).toContain('partials');
      if (p.detune) expect(has, label).toContain('unison');
    }
    expect(voiceControls('white')).toEqual([]);
  });
});
