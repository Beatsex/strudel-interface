import { beforeAll, describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import * as tonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';
import { emptyProject, PRESET_PROJECTS } from '../store/presets';
import { createTrack } from '../store/newTrack';
import type { ProjectDocument, TimelineClip } from '../types/project';
import { compileLiveRuntime, compileProject } from './compileProject';
import { noteFinder } from './playedNotes';

// Not in the app's hand-written @strudel/core typings
const strudel = core as unknown as {
  evalScope: (...modules: unknown[]) => Promise<unknown>;
  evaluate: (code: string, t: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => { value: Record<string, unknown>; context: { locations?: { start: number; end: number }[] } }[] } }>;
  Pattern: { prototype: Record<string, unknown> };
};
beforeAll(async () => {
  const same = function (this: unknown) { return this; };
  Object.assign(strudel.Pattern.prototype, { analyze: same });
  await strudel.evalScope(core, mini, tonal, {
    setcpm: () => {},
    uiParam: (_: string, v: number) => v,
    uiGain: (_: string, v: number) => v,
    uiPan: (_: string, v: number) => v,
  });
});

/** What lights up in the clean code during a bar, with the sound it belongs to. */
async function lit(doc: ProjectDocument, played: { code: string; clips: ReturnType<typeof compileProject>['clipRanges'] }, bar: number) {
  const { cleanCode, clipRanges } = compileProject(doc);
  const find = noteFinder(played, { code: cleanCode, clips: clipRanges });
  const { pattern } = await strudel.evaluate(played.code, transpiler);
  return pattern.queryArc(bar, bar + 1).flatMap((hap) =>
    (hap.context.locations ?? []).flatMap((at) => {
      const span = find(at);
      return span ? [{ text: cleanCode.slice(span.start, span.end), start: span.start, trackId: span.trackId, value: hap.value }] : [];
    }),
  );
}

let id = 0;
const makeId = (p: string) => `${p}${++id}`;
const clip = (cid: string, startBar: number, pattern: string): TimelineClip => ({
  id: cid, name: cid, startBar, lengthBars: 1, mode: 'pattern', patternOverride: pattern, rawCode: '',
});
function drums(...clips: TimelineClip[]): ProjectDocument {
  const base = { ...emptyProject(), loopEnd: 2 };
  return { ...base, tracks: [{ ...createTrack(base, 'drums', makeId), id: 'drums', clips }] };
}

describe('finding a sounding note in the clean code', () => {
  it('points at the token of each hit, in the Clip that plays', async () => {
    const doc = drums(clip('a', 0, 'bd hh'), clip('b', 1, 'bd cp'));
    const { runtimeCode, runtimeClips, cleanCode, clipRanges } = compileProject(doc);
    const played = { code: runtimeCode, clips: runtimeClips };
    const [first, second] = [await lit(doc, played, 0), await lit(doc, played, 1)];
    expect(first.map((n) => n.text)).toEqual(['bd', 'hh']);
    expect(second.map((n) => n.text)).toEqual(['bd', 'cp']);
    const b = clipRanges.find((r) => r.clipId === 'b')!;
    expect(second[0].start).toBe(cleanCode.indexOf('bd cp', b.start));
    expect(first[0]).toMatchObject({ trackId: 'drums', value: { s: 'bd' } });
  });

  it('follows the Clip that Live view plays, wherever it stands in the Arrangement', async () => {
    const doc = drums(clip('a', 0, 'bd hh'), clip('b', 1, 'rim cp'));
    const played = compileLiveRuntime(doc, { drums: { clipId: 'b', from: 0 } });
    expect((await lit(doc, played, 0)).map((n) => n.text)).toEqual(['rim', 'cp']);
  });

  it('finds nothing for code that has changed since it started playing', async () => {
    const before = compileProject(drums(clip('a', 0, 'bd hh')));
    const played = { code: before.runtimeCode, clips: before.runtimeClips };
    expect(await lit(drums(clip('a', 0, 'bd hh hh')), played, 0)).toEqual([]);
    expect(await lit(drums(clip('b', 0, 'bd hh')), played, 0)).toEqual([]);
  });

  it('knows every quoted pattern of every preset', () => {
    for (const preset of PRESET_PROJECTS) {
      const { runtimeCode, runtimeClips, cleanCode, clipRanges } = compileProject(preset);
      const find = noteFinder({ code: runtimeCode, clips: runtimeClips }, { code: cleanCode, clips: clipRanges });
      for (const m of runtimeCode.matchAll(/"([^"\n]*)"/g)) {
        const span = find({ start: m.index + 1, end: m.index + m[0].length - 1 });
        expect(span && cleanCode.slice(span.start, span.end), preset.name).toBe(m[1]);
      }
    }
  });
});
