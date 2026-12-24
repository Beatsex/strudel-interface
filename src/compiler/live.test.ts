import { describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import { transpiler } from '@strudel/transpiler';
import { compileLiveRuntime, type LiveSlot } from './compileProject';
import { clonePreset } from '../store/presets';
import { clipAtBar, useLiveStore } from '../store/useLiveStore';
import type { ProjectDocument, TimelineClip } from '../types/project';

const codeClip = (id: string, code: string): TimelineClip => ({
  id,
  name: id,
  startBar: 0,
  lengthBars: 1,
  mode: 'code',
  patternOverride: '',
  rawCode: code,
});

function oneTrackProject(): ProjectDocument {
  const project = clonePreset('midnight-electro');
  const track = { ...project.tracks[0], clips: [codeClip('a', 's("bd")'), codeClip('b', 's("sd sd")')] };
  return { ...project, tracks: [track] };
}

/** The track's pattern expression from the runtime code, minus the mixer chain that needs the app's scope. */
function trackExpression(code: string): string {
  const line = code.split('\n').find((l) => l.includes('.gain(uiGain('));
  if (!line) return 'silence';
  return line.trim().replace(/\.gain\(uiGain\(.*$/, '');
}

async function soundsInCycle(code: string, cycle: number): Promise<string[]> {
  await core.evalScope(core, mini);
  // evaluate() is not in the app's hand-written @strudel/core typings
  const { evaluate } = core as unknown as {
    evaluate: (code: string, t: unknown) => Promise<{ pattern: { queryArc: (b: number, e: number) => { value: { s: string } }[] } }>;
  };
  const { pattern } = await evaluate(trackExpression(code), transpiler);
  return pattern.queryArc(cycle, cycle + 1).map((h) => h.value.s);
}

describe('live performance mode', () => {
  it('plays the launched clip and hands over to the queued clip exactly on its bar', async () => {
    const project = oneTrackProject();
    const id = project.tracks[0].id;
    const slots: Record<string, LiveSlot> = { [id]: { clipId: 'a', from: 0, queued: { clipId: 'b', at: 3 } } };
    const code = compileLiveRuntime(project, slots).code;
    expect(await soundsInCycle(code, 2)).toEqual(['bd']);
    expect(await soundsInCycle(code, 3)).toEqual(['sd', 'sd']);
  });

  it('a queued stop silences the track from its bar', async () => {
    const project = oneTrackProject();
    const id = project.tracks[0].id;
    const code = compileLiveRuntime(project, { [id]: { clipId: 'a', from: 0, queued: { clipId: null, at: 2 } } }).code;
    expect(await soundsInCycle(code, 1)).toEqual(['bd']);
    expect(await soundsInCycle(code, 2)).toEqual([]);
  });

  it('a launched multi-bar clip starts from its first bar', async () => {
    const project = oneTrackProject();
    const track = { ...project.tracks[0], clips: [codeClip('a', 's("<bd hh>")')] };
    const code = compileLiveRuntime({ ...project, tracks: [track] }, { [track.id]: { clipId: 'a', from: 5 } }).code;
    expect(await soundsInCycle(code, 5)).toEqual(['bd']);
    expect(await soundsInCycle(code, 6)).toEqual(['hh']);
  });

  it('tracks with no launched clip stay silent', () => {
    const project = oneTrackProject();
    expect(compileLiveRuntime(project, {}).code).toMatch(/\nsilence\n$/);
  });

  it('store lands earlier launches, queues new ones and settles on stop', () => {
    const { launch, settle } = useLiveStore.getState();
    launch({ t: 'a' }, null);
    expect(useLiveStore.getState().slots.t).toEqual({ clipId: 'a', from: 0 });
    launch({ t: 'b' }, 4);
    launch({ t: 'c' }, 6); // b landed at bar 4 before this one queues
    const slot = useLiveStore.getState().slots.t;
    expect(slot).toEqual({ clipId: 'b', from: 4, queued: { clipId: 'c', at: 6 } });
    expect(clipAtBar(slot, 5)).toBe('b');
    expect(clipAtBar(slot, 6)).toBe('c');
    settle();
    expect(useLiveStore.getState().slots.t).toEqual({ clipId: 'c', from: 0 });
  });
});
