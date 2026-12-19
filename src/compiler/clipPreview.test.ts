import { describe, expect, it } from 'vitest';
import { clipPreview, noteMidi } from './clipPreview';
import type { PatchNode } from '../types/project';

const notes = (pattern: string): PatchNode[] => [{ id: 'n', type: 'notePattern', label: 'N', position: { x: 0, y: 0 }, params: { pattern } }];
const drums = (pattern: string): PatchNode[] => [{ id: 'd', type: 'drumPattern', label: 'D', position: { x: 0, y: 0 }, params: { pattern } }];
const clip = (lengthBars: number) => ({ mode: 'track' as const, patternOverride: '', rawCode: '', lengthBars });

describe('clipPreview', () => {
  it('reads note names', () => {
    expect([noteMidi('c4'), noteMidi('eb3'), noteMidi('f#2'), noteMidi('bd')]).toEqual([60, 51, 42, null]);
  });

  it('places notes by time and pitch over the clip length', () => {
    const ev = clipPreview({ nodes: notes('c3 g3') }, clip(2));
    expect(ev).toHaveLength(4);
    expect(ev.map((e) => e.begin)).toEqual([0, 0.5, 1, 1.5]);
    expect(ev.map((e) => e.row)).toEqual([0, 1, 0, 1]);
  });

  it('gives each drum sound its own row', () => {
    const ev = clipPreview({ nodes: drums('bd [~ sd] bd sd') }, clip(1));
    expect(ev.map((e) => e.row)).toEqual([1, 0, 1, 0]);
  });

  it('returns nothing for an empty or broken pattern', () => {
    expect(clipPreview({ nodes: notes('') }, clip(1))).toEqual([]);
    expect(clipPreview({ nodes: notes('[[') }, clip(1))).toEqual([]);
  });
});
