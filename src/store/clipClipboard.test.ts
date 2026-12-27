import { beforeEach, describe, expect, it } from 'vitest';
import { compileProject } from '../compiler/compileProject';
import { placeClip } from '../compiler/placeClip';
import { copiedClip, copyClip, moveClip, pasteAtCursor, pasteClip, useClipboardStore } from './clipClipboard';
import { undo } from './history';
import { useProjectStore } from './useProjectStore';

const s = () => useProjectStore.getState();
const track = (i: number) => s().project.tracks[i];
const notice = () => useClipboardStore.getState().notice?.kind;

/** Drums on track 0, synth on 1, synth on 2, each with one Clip over bars 1-4. */
beforeEach(() => {
  s().newEmptyProject();
  s().addTrack('drums');
  s().addTrack('synth');
  s().addTrack('synth');
  useClipboardStore.setState({ copied: null, mark: null, notice: null });
});

const clipOf = (i: number) => track(i).clips[0];

describe('paste', () => {
  it('puts an independent copy at the chosen bar, and one Undo takes it back', () => {
    s().updateClipGrid(track(0).id, clipOf(0).id, (g) => g);
    copyClip(track(0).id, clipOf(0).id);
    pasteClip(track(0).id, 4);
    const [original, copy] = track(0).clips;
    expect(copy).toMatchObject({ startBar: 4, lengthBars: original.lengthBars, mode: 'grid' });
    expect(copy.id).not.toBe(original.id);
    s().updateClipGrid(track(0).id, copy.id, (g) => ({ ...g, drumLanes: [] }));
    expect(track(0).clips[0].grid!.drumLanes).not.toHaveLength(0);
    undo();
    undo();
    expect(track(0).clips).toHaveLength(1);
  });

  it('keeps what was copied when the original changes afterwards', () => {
    copyClip(track(1).id, clipOf(1).id);
    s().updateClip(track(1).id, clipOf(1).id, { mode: 'pattern', patternOverride: 'c4' });
    pasteClip(track(1).id, 4);
    expect(track(1).clips[1].mode).toBe('track');
  });

  it('refuses taken bars and bars past the end', () => {
    copyClip(track(1).id, clipOf(1).id);
    pasteClip(track(1).id, 2);
    expect(notice()).toBe('taken');
    pasteClip(track(1).id, s().project.totalBars - 1);
    expect(notice()).toBe('range');
    expect(track(1).clips).toHaveLength(1);
  });

  it('turns a Patch Clip into a Grid with the same notes on another synth track', () => {
    copyClip(track(1).id, clipOf(1).id);
    pasteClip(track(2).id, 4);
    expect(notice()).toBe('converted');
    const pasted = track(2).clips[1];
    expect(pasted.mode).toBe('grid');
    expect(pasted.grid!.notes.map((n) => n.pitch)).toEqual(['c3', 'eb3', 'g3', 'bb3']);
  });

  it('refuses notes on a drum track', () => {
    copyClip(track(1).id, clipOf(1).id);
    pasteClip(track(0).id, 4);
    expect(notice()).toBe('needsNotes');
    expect(track(0).clips).toHaveLength(1);
  });

  it('is empty in another project', () => {
    copyClip(track(1).id, clipOf(1).id);
    s().newEmptyProject();
    expect(copiedClip()).toBeNull();
  });

  it('goes to the marked bar, else behind the selected Clip', () => {
    copyClip(track(1).id, clipOf(1).id);
    s().selectClip(track(1).id, clipOf(1).id);
    pasteAtCursor();
    expect(track(1).clips[1].startBar).toBe(4);
    s().selectTrack(track(1).id);
    useClipboardStore.setState({ mark: { trackId: track(1).id, bar: 12 } });
    pasteAtCursor();
    expect(track(1).clips[2].startBar).toBe(12);
  });
});

describe('the marked bar', () => {
  it('gives way to a Clip added afterwards', () => {
    copyClip(track(1).id, clipOf(1).id);
    useClipboardStore.setState({ mark: { trackId: track(1).id, bar: 8 } });
    s().addClip(track(1).id, 8, 2);
    pasteAtCursor();
    expect(track(1).clips.at(-1)!.startBar).toBe(10);
  });
});

describe('move to another track', () => {
  it('keeps the order of the Clips on a move along the same track', () => {
    s().addClip(track(1).id, 8, 2);
    const ids = track(1).clips.map((c) => c.id);
    moveClip(track(1).id, ids[0], track(1).id, 8);
    expect(track(1).clips.map((c) => c.id)).toEqual(ids);
  });

  it('keeps id and content, and one Undo takes it back', () => {
    const before = s().project;
    s().updateClip(track(1).id, clipOf(1).id, { mode: 'code', rawCode: 's("bd")' });
    const { id } = clipOf(1);
    moveClip(track(1).id, id, track(0).id, 4);
    expect(track(1).clips).toHaveLength(0);
    expect(track(0).clips[1]).toMatchObject({ id, mode: 'code', rawCode: 's("bd")', startBar: 4 });
    undo();
    expect(track(1).clips[0].id).toBe(id);
    expect(track(0).clips).toHaveLength(1);
    expect(before.tracks).toHaveLength(3);
  });

  it('leaves the project alone when refused', () => {
    const before = s().project;
    moveClip(track(1).id, clipOf(1).id, track(0).id, 8);
    expect(s().project).toBe(before);
    expect(notice()).toBe('needsNotes');
  });

  it('compiles the same when nothing is copied or moved', () => {
    const code = compileProject(s().project).cleanCode;
    copyClip(track(1).id, clipOf(1).id);
    expect(compileProject(s().project).cleanCode).toBe(code);
  });
});

describe('placeClip', () => {
  it('refuses a Patch Clip whose Patch changes the notes', () => {
    s().addNode(track(1).id, 'speed');
    const source = track(1);
    const speed = source.nodes.find((n) => n.type === 'speed')!;
    const out = source.nodes.find((n) => n.type === 'trackOut')!;
    const from = { ...source, edges: [...source.edges, { id: 'x', source: speed.id, target: out.id }] };
    expect(placeClip(clipOf(1), from, track(2), 4, 16)).toEqual({ ok: false, reason: 'patch' });
  });

  it('refuses a target without a sound source', () => {
    const silent = { ...track(2), nodes: track(2).nodes.filter((n) => n.type === 'trackOut'), edges: [], clips: [] };
    expect(placeClip(clipOf(1), track(1), silent, 4, 16)).toEqual({ ok: false, reason: 'noSource' });
  });
});
