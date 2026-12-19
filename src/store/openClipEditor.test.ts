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
      patternOverride: 'hh*8 [hh*3] hh*2 [hh*6]',
    });
    useProjectStore.getState().openClipEditor(track.id, clip.id);
    const s = useProjectStore.getState();
    const after = s.project.tracks.find((t) => t.id === track.id)!.clips.find((c) => c.id === clip.id)!;
    expect(after.mode).toBe('pattern');
    expect(s.bottomTab).toBe('clip');
  });
});
