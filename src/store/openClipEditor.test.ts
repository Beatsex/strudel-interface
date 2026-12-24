import { describe, expect, it } from 'vitest';
import { useProjectStore } from './useProjectStore';

function drumsTrack() {
  useProjectStore.getState().loadPreset('midnight-electro');
  return useProjectStore.getState().project.tracks.find((t) => t.clips.some((c) => c.name === 'Four-on-Floor'))!;
}

describe('openClipEditor', () => {
  it('silently converts a lossless clip to a grid and opens the clip tab', () => {
    const track = drumsTrack();
    const clip = track.clips.find((c) => c.name === 'Four-on-Floor')!;
    // the preset's hats use `[hh*4 hh*8]/2` (alternates per cycle) so the clip itself is lossy; use a plain pattern
    useProjectStore.getState().updateClip(track.id, clip.id, {
      mode: 'pattern',
      patternOverride: 'sbd*4, [~ sd]*2, hh*8',
    });
    useProjectStore.getState().openClipEditor(track.id, clip.id);
    const s = useProjectStore.getState();
    const after = s.project.tracks.find((t) => t.id === track.id)!.clips.find((c) => c.id === clip.id)!;
    expect(after.mode).toBe('grid');
    expect(after.name).toBe('Four-on-Floor');
    expect(after.lengthBars).toBe(clip.lengthBars);
    expect(s.bottomTab).toBe('clip');
  });

  it('leaves a lossy clip untouched', () => {
    const track = drumsTrack();
    const clip = track.clips.find((c) => c.name === 'Four-on-Floor')!;
    useProjectStore.getState().updateClip(track.id, clip.id, {
      mode: 'pattern',
      patternOverride: 'hh*8 [hh*5]',
    });
    useProjectStore.getState().openClipEditor(track.id, clip.id);
    const s = useProjectStore.getState();
    const after = s.project.tracks.find((t) => t.id === track.id)!.clips.find((c) => c.id === clip.id)!;
    expect(after.mode).toBe('pattern');
    expect(s.bottomTab).toBe('clip');
  });
});

describe('opening preset clips', () => {
  const open = (preset: string, trackIdx: number, clipIdx: number) => {
    useProjectStore.getState().loadPreset(preset);
    const track = useProjectStore.getState().project.tracks[trackIdx];
    useProjectStore.getState().openClipEditor(track.id, track.clips[clipIdx].id);
    return useProjectStore.getState().project.tracks[trackIdx].clips[clipIdx];
  };

  it('keeps every bar, and each drum source of a patch keeps its own lanes', () => {
    const arp = open('midnight-electro', 2, 0);
    expect([arp.mode, arp.grid?.bars]).toEqual(['grid', 2]);
    useProjectStore.getState().loadPreset('midnight-electro');
    const drums = useProjectStore.getState().project.tracks[0];
    for (const n of drums.nodes) if (n.type === 'drumPattern') useProjectStore.getState().updateNodeParam(drums.id, n.id, { pattern: 'hh*8' }, true);
    useProjectStore.getState().openClipEditor(drums.id, drums.clips[0].id);
    const after = useProjectStore.getState().project.tracks[0];
    expect(after.clips[0].mode).toBe('grid');
    const sources = after.nodes.filter((n) => n.type === 'drumPattern').map((n) => n.id);
    expect(after.clips[0].grid!.drumLanes.filter((l) => l.steps.length > 0).map((l) => l.source)).toEqual(sources);
  });

  it('starts a grid from what the clip plays when the mode is switched', () => {
    useProjectStore.getState().loadPreset('midnight-electro');
    const bass = useProjectStore.getState().project.tracks[1];
    useProjectStore.getState().updateClip(bass.id, bass.clips[0].id, { mode: 'grid' });
    expect(useProjectStore.getState().project.tracks[1].clips[0].grid!.notes.length).toBeGreaterThan(8);
  });
});
