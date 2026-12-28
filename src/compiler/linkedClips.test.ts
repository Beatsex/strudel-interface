import { beforeEach, describe, expect, it } from 'vitest';
import { redo, undo } from '../store/history';
import { pasteClip, copyClip, moveClip } from '../store/clipClipboard';
import { setAutomation } from '../store/automation';
import { useProjectStore } from '../store/useProjectStore';
import { linkCounts } from './linkedClips';

const s = () => useProjectStore.getState();
const track = () => s().project.tracks[0];
const clips = () => track().clips;

describe('linked clips', () => {
  beforeEach(() => {
    s().newEmptyProject();
    if (!track()) s().addTrack();
    s().addClip(track().id, 4, 2);
  });
  const source = () => clips()[clips().length - 1];

  it('edits every linked copy, leaves a unique one alone and undoes in one step', async () => {
    const a = source();
    s().duplicateClip(track().id, a.id, true);
    const b = source();
    expect(b.linkId).toBeTruthy();
    expect(linkCounts(s().project).get(b.linkId!)).toBe(2);
    await new Promise((r) => setTimeout(r, 450));
    s().updateClip(track().id, b.id, { mode: 'code', rawCode: 's("bd")' });
    expect(clips().filter((c) => c.linkId).map((c) => c.rawCode)).toEqual(['s("bd")', 's("bd")']);
    undo();
    expect(clips().filter((c) => c.linkId).map((c) => c.rawCode)).toEqual(['', '']);
    redo();
    s().makeClipUnique(track().id, b.id);
    s().updateClip(track().id, b.id, { rawCode: 's("hh")' });
    expect(clips().find((c) => c.id === a.id)!.rawCode).toBe('s("bd")');
  });

  it('makes plain copies independent', () => {
    s().duplicateClip(track().id, source().id, true);
    s().duplicateClip(track().id, source().id);
    expect(source().linkId).toBeUndefined();
    copyClip(track().id, clips().find((c) => c.linkId)!.id);
    pasteClip(track().id, 12);
    expect(source().linkId).toBeUndefined();
  });
});

describe('automation over a clip', () => {
  it('moves and pastes with it', () => {
    s().newEmptyProject();
    if (!track()) s().addTrack();
    s().addClip(track().id, 4, 2);
    const clip = clips()[clips().length - 1];
    setAutomation(track().id, 'lpf', [[4, 0], [6, 1]]);
    moveClip(track().id, clip.id, track().id, 8);
    expect(track().automation!.lpf!.filter(([b]) => b < 8).every(([, v]) => v === 1)).toBe(true);
    expect(track().automation!.lpf).toEqual(expect.arrayContaining([[8, 0], [10, 1]]));
    copyClip(track().id, clip.id);
    pasteClip(track().id, 12);
    expect(track().automation!.lpf).toEqual(expect.arrayContaining([[8, 0], [10, 1], [12, 0], [14, 1]]));
  });
});
