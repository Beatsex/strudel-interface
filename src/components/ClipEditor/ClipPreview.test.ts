import { describe, expect, it } from 'vitest';
import { seedGridFromPattern } from '../../compiler/seedGrid';
import { previewBar } from './ClipPreview';

describe('previewBar', () => {
  it('skips bars in which nothing plays', () => {
    expect(previewBar(seedGridFromPattern('<~ c4>', 'melodic', 16, 8))).toBe(1);
    expect(previewBar(seedGridFromPattern('<~ bd>', 'drums', 16, 8))).toBe(1);
    expect(previewBar(seedGridFromPattern('bd sd', 'drums', 16, 8))).toBe(0);
  });
});
