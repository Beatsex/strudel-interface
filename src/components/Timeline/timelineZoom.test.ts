import { describe, expect, it } from 'vitest';
import {
  BASE_BAR_WIDTH,
  DEFAULT_ZOOM,
  ZOOM_STEPS,
  fitZoom,
  loadZoom,
  rulerLabelEvery,
  saveZoom,
  stepZoom,
  zoomAround,
} from './timelineZoom';

describe('timelineZoom', () => {
  it('defaults to the historic 72 px per bar', () => {
    expect(BASE_BAR_WIDTH * DEFAULT_ZOOM).toBe(72);
    expect(ZOOM_STEPS).toEqual([0.5, 0.75, 1, 1.5, 2, 3, 4]);
  });

  it('steps through the list and stops at both ends', () => {
    expect(stepZoom(1, 1)).toBe(1.5);
    expect(stepZoom(1, -1)).toBe(0.75);
    expect(stepZoom(4, 1)).toBe(4);
    expect(stepZoom(0.5, -1)).toBe(0.5);
    expect(stepZoom(1.2, 1)).toBe(1.5); // between steps
    expect(stepZoom(1.2, -1)).toBe(1);
  });

  it('keeps the bar under the pointer fixed', () => {
    // pointer 200 px into the viewport, scrollLeft 100, zoom 1: bar position = (100+200)/72
    const r = zoomAround({ zoom: 1, nextZoom: 2, anchorPx: 200, scrollLeft: 100, totalBars: 64, viewportWidth: 800 });
    expect(r.zoom).toBe(2);
    expect((r.scrollLeft + 200) / (72 * 2)).toBeCloseTo((100 + 200) / 72);
  });

  it('clamps scrollLeft at both ends', () => {
    const left = zoomAround({ zoom: 2, nextZoom: 1, anchorPx: 10, scrollLeft: 0, totalBars: 64, viewportWidth: 800 });
    expect(left.scrollLeft).toBe(0);
    const right = zoomAround({ zoom: 1, nextZoom: 4, anchorPx: 790, scrollLeft: 64 * 72 - 800, totalBars: 64, viewportWidth: 800 });
    expect(right.scrollLeft).toBeLessThanOrEqual(64 * 72 * 4 - 800);
    expect(right.scrollLeft).toBeGreaterThanOrEqual(0);
    // content narrower than the viewport: never scrolls
    const narrow = zoomAround({ zoom: 1, nextZoom: 0.5, anchorPx: 400, scrollLeft: 300, totalBars: 8, viewportWidth: 800 });
    expect(narrow.scrollLeft).toBe(0);
  });

  it('fits all bars when they can fit', () => {
    expect(fitZoom(16, 1200)).toBe(1); // 16*72 = 1152 fits at 1, not at 1.5
    expect(fitZoom(8, 1200)).toBe(2); // 8*72*2 = 1152
    expect(fitZoom(500, 800)).toBe(0.5);
  });

  it('thins out the ruler numbers when zoomed out', () => {
    expect([0.5, 0.75, 1, 2].map(rulerLabelEvery)).toEqual([4, 2, 1, 1]);
  });

  it('loads defensively', () => {
    const store = (v: string | null) => ({ getItem: () => v });
    expect(loadZoom('k', 1, ZOOM_STEPS, store('1.5'))).toBe(1.5);
    expect(loadZoom('k', 1, ZOOM_STEPS, store('7'))).toBe(1);
    expect(loadZoom('k', 1, ZOOM_STEPS, store('abc'))).toBe(1);
    expect(loadZoom('k', 1, ZOOM_STEPS, store(null))).toBe(1);
    expect(loadZoom('k', 1, ZOOM_STEPS, { getItem: () => { throw new Error('x'); } })).toBe(1);
  });

  it('saves as a number string and swallows storage errors', () => {
    const written: Record<string, string> = {};
    saveZoom('k', 1.5, { setItem: (k, v) => { written[k] = v; } });
    expect(written.k).toBe('1.5');
    expect(() => saveZoom('k', 2, { setItem: () => { throw new Error('full'); } })).not.toThrow();
  });
});
