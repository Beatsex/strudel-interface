import { describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { compileLiveRuntime, compileProject } from './compileProject';
import { clipFades, FADE_HELPER, RAMP_HELPER } from './fades';
import { splitClip } from './splitClip';
import { clonePreset } from '../store/presets';
import { DEFAULT_MASTER, type ProjectDocument, type TimelineClip } from '../types/project';

const clip = (patch: Partial<TimelineClip> = {}): TimelineClip => ({
  id: 'a',
  name: 'a',
  startBar: 0,
  lengthBars: 4,
  mode: 'code',
  patternOverride: '',
  rawCode: 's("bd*4")',
  ...patch,
});

function project(clips: TimelineClip[], patch: Partial<ProjectDocument> = {}): ProjectDocument {
  const base = clonePreset('midnight-electro');
  return { ...base, loopEnabled: false, totalBars: 8, tracks: [{ ...base.tracks[0], clips }], ...patch };
}

interface Hap {
  whole: { begin: { valueOf(): number } };
  value: { s: string; postgain?: number; velocity?: number; env?: Record<string, { attack: number; depth: number }> & { __ids: Set<string> } };
  hasOnset(): boolean;
}

/** The notes the exported code of the one Track plays in the bars from `from` to `to`. */
async function play(p: ProjectDocument, from: number, to: number): Promise<Hap[]> {
  await core.evalScope(core, mini);
  const { evaluate } = core as unknown as { evaluate: (code: string, t: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => Hap[] } }> };
  const code = compileProject(p).cleanTracks[0].expression.replace(/\.orbit\(\d+\)$/, '');
  const { pattern } = await evaluate(`${RAMP_HELPER}\n${FADE_HELPER}\n${code.replace(/\.(gain|pan|orbit)\([\d.]+\)/g, '')}`, transpiler);
  return pattern
    .queryArc(from, to)
    .filter((h) => h.hasOnset())
    .sort((a, b) => a.whole.begin.valueOf() - b.whole.begin.valueOf());
}

const levels = (haps: Hap[]) => haps.map((h) => Math.round((h.value.postgain ?? 1) * 1000) / 1000);

describe('Clip fades', () => {
  it('keeps the fades inside the Clip, the fade-in first', () => {
    expect(clipFades(clip({ fadeInBars: 3, fadeOutBars: 3 }))).toEqual({ fadeIn: 3, fadeOut: 1 });
    expect(clipFades(clip({ fadeInBars: -1, fadeOutBars: 99 }))).toEqual({ fadeIn: 0, fadeOut: 4 });
    expect(clipFades(clip({ fadeInBars: '2); alert(1' as unknown as number, fadeOutBars: NaN }))).toEqual({ fadeIn: 0, fadeOut: 0 });
  });

  it('leaves the code of a Project without fades as it was', () => {
    const plain = compileProject(project([clip()]));
    const zero = compileProject(project([clip({ fadeInBars: 0, fadeOutBars: 0 })]));
    expect(zero.cleanCode).toBe(plain.cleanCode);
    expect(zero.runtimeCode).toBe(plain.runtimeCode);
    expect(plain.cleanCode).not.toContain('fadeClip');
  });

  it('starts each note at the level the fade has there', async () => {
    const haps = await play(project([clip({ fadeInBars: 1, fadeOutBars: 2 })]), 0, 4);
    expect(levels(haps)).toEqual([0.001, 0.25, 0.5, 0.75, 1, 1, 1, 1, 1, 0.875, 0.75, 0.625, 0.5, 0.375, 0.25, 0.125]);
  });

  it('fades the same on every pass of the song and across a gap', async () => {
    const p = project([clip({ startBar: 2, lengthBars: 2, fadeInBars: 2 })]);
    expect(levels(await play(p, 2, 3))).toEqual([0.001, 0.125, 0.25, 0.375]);
    expect(levels(await play(p, 10, 11))).toEqual([0.001, 0.125, 0.25, 0.375]);
  });

  it('goes on from where the loop cuts into the Clip', async () => {
    const p = project([clip({ fadeOutBars: 4 })], { loopEnabled: true, loopStart: 2, loopEnd: 4 });
    expect(levels(await play(p, 0, 1))).toEqual([0.5, 0.438, 0.375, 0.313]);
  });

  it('moves a held note along both fades', async () => {
    const [hap] = await play(project([clip({ rawCode: 's("sawtooth").slow(4)', fadeInBars: 1, fadeOutBars: 2 })], { bpm: 120 }), 0, 4);
    const env = hap.value.env!;
    const ramps = [...env.__ids].map((id) => env[id]);
    // postgain at a time = start + start * sum of (depth, reached after `attack` seconds)
    const at = (seconds: number) => hap.value.postgain! * (1 + ramps.reduce((sum, r) => sum + r.depth * Math.min(1, seconds / r.attack), 0));
    for (const [bar, level] of [[0, 0], [0.5, 0.5], [1, 1], [2, 1], [3, 0.5], [4, 0]]) expect(at(bar * 2)).toBeCloseTo(level, 2);
  });

  it('multiplies a level the note already has', async () => {
    const haps = await play(project([clip({ rawCode: 's("bd*2").postgain(0.5)', lengthBars: 2, fadeOutBars: 2 })]), 0, 2);
    expect(levels(haps)).toEqual([0.5, 0.375, 0.25, 0.125]);
  });

  it('keeps the code of a faded Clip that was only split', async () => {
    const faded = clip({ fadeInBars: 3, fadeOutBars: 1 });
    const halves = splitClip(faded, 2, 'b')!;
    expect(compileProject(project(halves)).cleanCode).toBe(compileProject(project([faded])).cleanCode);
  });

  it('leaves a muted note muted', async () => {
    const haps = await play(project([clip({ lengthBars: 1, rawCode: 's("bd*2").postgain("1 0")', fadeInBars: 1 })]), 0, 1);
    expect(levels(haps)[1]).toBe(0);
    expect(haps[1].value.env).toBeUndefined();
  });

  it('keeps a held note quiet with the Master turned right down', () => {
    const p = project([clip({ fadeInBars: 1 })]);
    p.master = { ...DEFAULT_MASTER, gain: 0 };
    expect(compileProject(p).cleanCode).toContain('postgain(0.001)');
  });

  it('fades velocity on a Track that plays through MIDI', async () => {
    const p = project([clip({ lengthBars: 2, rawCode: 's("bd*2")', fadeOutBars: 2 })]);
    p.tracks[0].output = { target: 'midi' };
    const code = compileProject(p).cleanCode;
    expect(code).toContain("'velocity')");
  });

  it('plays no fades in Live', () => {
    const p = project([clip({ fadeInBars: 2 })]);
    expect(compileLiveRuntime(p, { [p.tracks[0].id]: { clipId: 'a', from: 0 } }).code).not.toContain('fadeClip');
  });

  it('does not let a file write code through a fade', () => {
    const code = compileProject(project([clip({ fadeInBars: '1); alert(1' as unknown as number })])).cleanCode;
    expect(code).not.toContain('alert');
  });
});
