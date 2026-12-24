import { describe, expect, it } from 'vitest';
import { parseMeterPreset, useViewStore } from './useViewStore';

describe('meter presets', () => {
  it('fall back to all meters for an unknown id', () => {
    expect(parseMeterPreset('spectrum')).toBe('spectrum');
    expect(parseMeterPreset('gone')).toBe('all');
    expect(parseMeterPreset(null)).toBe('all');
  });

  it('show hidden meters when one is picked', () => {
    useViewStore.setState({ showMiniMeters: false });
    useViewStore.getState().setMeterPreset('stereo');
    expect(useViewStore.getState()).toMatchObject({ meterPreset: 'stereo', showMiniMeters: true });
  });
});
