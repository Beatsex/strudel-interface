import { describe, expect, it } from 'vitest';
import { THEMES, parseTheme } from './theme';

describe('parseTheme', () => {
  it('accepts every known theme id', () => {
    for (const t of THEMES) expect(parseTheme(t.id)).toBe(t.id);
  });
  it('falls back to graphite for unknown or missing values', () => {
    expect(parseTheme(null)).toBe('graphite');
    expect(parseTheme('ableton')).toBe('graphite');
    expect(parseTheme(42)).toBe('graphite');
  });
});
