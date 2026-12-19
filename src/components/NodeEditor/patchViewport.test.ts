import { describe, expect, it } from 'vitest';
import { MIN_READABLE_ZOOM, patchViewport } from './patchViewport';

describe('patchViewport', () => {
  it('fits and centers a patch that fits at readable zoom, never zooming past 1', () => {
    const v = patchViewport({ x: 0, y: 0, width: 400, height: 200 }, 1000, 600);
    expect(v.zoom).toBe(1);
    expect(v.x).toBe(300); // (1000 - 400) / 2
    expect(v.y).toBe(200); // (600 - 200) / 2
  });

  it('keeps readable zoom and anchors to the left edge when the patch is too wide', () => {
    const v = patchViewport({ x: 40, y: 40, width: 1100, height: 300 }, 790, 340);
    expect(v.zoom).toBe(MIN_READABLE_ZOOM);
    expect(v.x).toBeCloseTo(32 - 40 * MIN_READABLE_ZOOM); // first module starts at the padding
  });

  it('shows the top of a patch that is too tall', () => {
    const v = patchViewport({ x: 0, y: 100, width: 300, height: 900 }, 1000, 400);
    expect(v.y).toBeCloseTo(32 - 100 * v.zoom);
  });
});
