import { describe, expect, it } from 'vitest';
import { PANEL_DEFAULTS, parsePanelSizes } from './Splitter';

describe('parsePanelSizes', () => {
  it('falls back to defaults for missing or corrupt storage', () => {
    expect(parsePanelSizes(null)).toEqual(PANEL_DEFAULTS);
    expect(parsePanelSizes('not json')).toEqual(PANEL_DEFAULTS);
    expect(parsePanelSizes('[1,2]')).toEqual(PANEL_DEFAULTS);
  });

  it('keeps valid sizes and rejects invalid ones per panel', () => {
    const sizes = parsePanelSizes(JSON.stringify({ arrangement: 410.6, mixer: -5, code: 'wide', extra: 9 }));
    expect(sizes).toEqual({ arrangement: 411, mixer: PANEL_DEFAULTS.mixer, code: PANEL_DEFAULTS.code });
  });
});
