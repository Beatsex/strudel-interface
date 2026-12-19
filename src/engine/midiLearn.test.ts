import { describe, expect, it } from 'vitest';
import { assign, ccKey, parseCc, scaleCc, unassign } from './midiLearn';

describe('midiLearn', () => {
  it('parses CC messages on any channel and ignores the rest', () => {
    expect(parseCc([0xb0, 7, 100])).toEqual({ channel: 1, cc: 7, value: 100 });
    expect(parseCc([0xbf, 74, 0])).toEqual({ channel: 16, cc: 74, value: 0 });
    expect(parseCc([0x90, 60, 127])).toBeNull(); // note on
    expect(parseCc([0xf8])).toBeNull(); // clock
  });

  it('scales 0-127 to the control range and snaps to its step', () => {
    expect(scaleCc(0, 0, 1.4, 0.01)).toBe(0);
    expect(scaleCc(127, 0, 1.4, 0.01)).toBe(1.4);
    expect(scaleCc(64, 0, 1, 0.02)).toBe(0.5);
    expect(scaleCc(127, 20, 20000, 1)).toBe(20000);
    expect(scaleCc(200, 0, 1, 0.01)).toBe(1);
  });

  it('keeps one control per CC and one CC per control', () => {
    let map = assign({}, ccKey({ channel: 1, cc: 7 }), 'mixer:a:gain');
    map = assign(map, '1:8', 'mixer:a:gain'); // relearn moves it
    expect(map).toEqual({ '1:8': 'mixer:a:gain' });
    map = assign(map, '1:8', 'mixer:b:gain'); // CC taken over
    expect(map).toEqual({ '1:8': 'mixer:b:gain' });
    expect(unassign(map, 'mixer:b:gain')).toEqual({});
  });
});
