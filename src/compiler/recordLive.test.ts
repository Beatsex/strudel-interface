import { beforeAll, describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { emptyProject } from '../store/presets';
import { createTrack } from '../store/newTrack';
import type { ProjectDocument, TimelineClip } from '../types/project';
import { useLiveStore } from '../store/useLiveStore';
import { clipPreview } from './clipPreview';
import { compileLiveRuntime, compileProject, type LiveSlot } from './compileProject';
import { placeTake, recordSlots, type LiveTake } from './recordLive';

// Not in the app's hand-written @strudel/core typings
const strudel = core as unknown as {
  evalScope: (...modules: unknown[]) => Promise<unknown>;
  evaluate: (code: string, t: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => { value: { s: string }; whole: { begin: { valueOf(): number } } }[] } }>;
  Pattern: { prototype: Record<string, unknown> };
};
beforeAll(async () => {
  Object.assign(strudel.Pattern.prototype, { analyze(this: unknown) { return this; } });
  const value = (_: string, v: number) => v;
  await strudel.evalScope(core, mini, { setcpm: () => {}, uiParam: value, uiGain: value, uiPan: value });
});

let id = 0;
const makeId = (p: string) => `${p}${++id}`;
const clip = (cid: string, startBar: number, lengthBars: number, pattern: string): TimelineClip => ({
  id: cid, name: cid, startBar, lengthBars, mode: 'pattern', patternOverride: pattern, rawCode: '',
});
function song(...tracks: TimelineClip[][]): ProjectDocument {
  const base = { ...emptyProject(), loopStart: 0, loopEnd: 8 };
  return { ...base, tracks: tracks.map((clips, i) => ({ ...createTrack(base, 'drums', makeId), id: `t${i}`, clips })) };
}

/** What sounds in each bar, with its place in the bar. */
async function heard(code: string, from: number, bars: number) {
  const { pattern } = await strudel.evaluate(code, transpiler);
  return Array.from({ length: bars }, (_, i) =>
    pattern.queryArc(from + i, from + i + 1)
      .map((h) => `${(h.whole.begin.valueOf() - from - i).toFixed(3)} ${h.value.s}`).sort(),
  );
}

/** Performs launches, given as [bar, { track: clip }], and returns the take and what every bar sounded like. */
async function perform(project: ProjectDocument, start: number, end: number, launches: [number, Record<string, string | null>][]) {
  useLiveStore.setState({ enabled: true, slots: {} });
  const { launch } = useLiveStore.getState();
  const slots = (): Record<string, LiveSlot> => useLiveStore.getState().slots;
  let take: LiveTake | null = null;
  const bars: string[][] = [];
  for (let bar = 0; bar < end; bar++) {
    // A launch is made during the bar before; the ones at 0 while stopped
    for (const [at, changes] of launches) if (at === bar + 1) launch(changes, at);
      else if (at === 0 && bar === 0) launch(changes, null);
    if (bar === start) take = recordSlots({ start, tracks: {} }, slots(), project);
    else if (take) take = recordSlots(take, slots(), project);
    if (bar >= start) bars.push(...(await heard(compileLiveRuntime(project, slots()).code, bar, 1)));
  }
  return { take: take!, bars };
}

const A = clip('a', 0, 4, '<bd hh sd rim>');
const B = clip('b', 4, 4, '<cp cp*2 cp*3>');
const C = clip('c', 0, 2, '<oh lt>');

describe('recording Live launches', () => {
  it('plays back what was heard: launching, replacing, relaunching and stopping on several Tracks', async () => {
    const project = song([A, B], [C]);
    const { take, bars } = await perform(project, 0, 9, [[0, { t0: 'a' }], [2, { t1: 'c' }], [3, { t0: 'b' }], [5, { t0: 'b', t1: null }], [6, { t0: null }], [7, { t0: 'a' }]]);
    const placed = placeTake(project, take, { end: 9, at: 0, replace: true, makeId })!;
    expect(placed.bars).toEqual([0, 9]);
    expect(placed.project.tracks.map((t) => t.clips.map((c) => [c.name, c.startBar, c.lengthBars]))).toEqual([
      [['a', 0, 3], ['b', 3, 2], ['b', 5, 1], ['a', 7, 2]],
      [['c', 2, 3]],
    ]);
    expect(await heard(compileProject(placed.project).runtimeCode, 0, 9)).toEqual(bars);
    expect(bars[6]).toEqual([]);
    // Every pass of the loop, not only the first: 9 bars are no multiple of the patterns' lengths
    expect(await heard(compileProject(placed.project).runtimeCode, 9, 18)).toEqual([...bars, ...bars]);
  });

  it('keeps what was heard of a Clip that is deleted before the recording ends', async () => {
    const project = song([A, B]);
    const { take, bars } = await perform(project, 0, 5, [[0, { t0: 'a' }], [3, { t0: 'b' }]]);
    const without = { ...project, tracks: project.tracks.map((t) => ({ ...t, clips: [B] })) };
    const placed = placeTake(without, take, { end: 5, at: 0, replace: true, makeId })!;
    expect(await heard(compileProject(placed.project).runtimeCode, 0, 5)).toEqual(bars);
    // Launches on other Tracks look at the slots again, when the Clip is gone
    expect(recordSlots(take, { t0: { clipId: 'a', from: 0, queued: { clipId: 'b', at: 3 } } }, { ...project, tracks: [] })).toEqual(take);
  });

  it('starts a Clip that already plays on the bar it has reached', async () => {
    const project = song([A, B], [C]);
    const { take, bars } = await perform(project, 3, 6, [[0, { t0: 'a' }], [2, { t1: 'c' }], [5, { t0: 'b' }]]);
    const placed = placeTake(project, take, { end: 6, at: 3, replace: true, makeId })!;
    expect(await heard(compileProject(placed.project).runtimeCode, 0, 3)).toEqual(bars);
    const recorded = placed.project.tracks[0].clips.find((c) => c.name === 'a' && c.startBar === 3)!;
    expect(recorded.offsetBars).toBe(3);
    // The Clip is drawn as it sounds: the 4th bar of the pattern, then the 1st
    const shown = clipPreview(placed.project.tracks[0], recorded);
    expect(shown.map((e) => e.begin)).toEqual([0, 1]);
    expect(shown[0].row).not.toBe(shown[1].row);
    // Launched again, a recorded Clip starts where it does in the Arrangement
    const live = compileLiveRuntime(placed.project, { t0: { clipId: recorded.id, from: 0 } }).code;
    expect(await heard(live, 0, 1)).toEqual([['0.000 rim']]);
  });

  it('leaves existing Clips alone: goes behind them, or where it was heard if that is free', async () => {
    const project = song([A, B], [C]);
    const { take } = await perform(project, 0, 3, [[0, { t0: 'b' }]]);
    const behind = placeTake(project, take, { end: 3, at: 0, replace: false, makeId })!;
    expect(behind.bars).toEqual([8, 11]);
    expect(behind.project).toMatchObject({ loopStart: 8, loopEnd: 11, loopEnabled: true, totalBars: project.totalBars });
    expect(behind.project.tracks[0].clips.slice(0, 2)).toEqual([A, B]);
    expect(placeTake(project, take, { end: 3, at: 12, replace: false, makeId })!.bars).toEqual([12, 15]);
    const long = placeTake(project, take, { end: 30, at: 0, replace: false, makeId })!;
    expect(long.project.totalBars).toBe(38);
  });

  it('replacing clears only the recorded bars, and what is left of a Clip sounds as before', async () => {
    const project = song([clip('long', 0, 8, '<bd hh sd rim>')], [C]);
    const { take } = await perform(project, 0, 2, [[0, { t1: 'c' }]]);
    const placed = placeTake(project, take, { end: 2, at: 3, replace: true, makeId })!;
    const before = await heard(compileProject({ ...project, tracks: [project.tracks[0]] }).runtimeCode, 0, 8);
    const after = await heard(compileProject({ ...placed.project, loopStart: 0, loopEnd: 8, tracks: [placed.project.tracks[0]] }).runtimeCode, 0, 8);
    expect(after).toEqual(before.map((bar, i) => (i === 3 || i === 4 ? [] : bar)));
    expect(new Set(placed.project.tracks[0].clips.map((c) => c.id)).size).toBe(2);
  });

  it('records nothing from silence or from a launch that never landed', async () => {
    const project = song([A, B]);
    const { take } = await perform(project, 0, 2, [[2, { t0: 'a' }]]);
    expect(placeTake(project, take, { end: 2, at: 0, replace: true, makeId })).toBeNull();
  });
});
