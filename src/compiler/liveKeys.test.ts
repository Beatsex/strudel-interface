import { describe, expect, it } from 'vitest';
import * as core from '@strudel/core';
import * as mini from '@strudel/mini';
import { transpiler as untypedTranspiler } from '@strudel/transpiler';
import { compileProject } from './compileProject';
import { clonePreset } from '../store/presets';
import { liveParams, mixerKey, nodeParamKey } from '../engine/liveParams';

const transpiler = untypedTranspiler as (code: string, options: object) => { output: string };

// Not in the app's hand-written @strudel/core typings
const strudel = core as unknown as {
  ref: (accessor: () => number) => unknown;
  evalScope: (...modules: unknown[]) => Promise<unknown>;
  evaluate: (
    code: string,
    t: unknown,
  ) => Promise<{ pattern: { queryArc: (b: number, e: number) => { value: Record<string, unknown> }[] } }>;
};

describe('live parameter keys survive the Strudel transpiler', () => {
  // The transpiler turns double-quoted strings into mini-notation patterns. A key that became a
  // Pattern never matches the live store, so knobs, faders and mutes would only be heard after a re-eval.
  it('keeps uiParam, uiGain and uiPan keys as plain strings', () => {
    const { runtimeCode } = compileProject(clonePreset('midnight-electro'));
    expect(runtimeCode).toContain('uiParam(');
    const { output } = transpiler(runtimeCode, {});
    expect(output).toMatch(/uiParam\('n:[^']+', /);
    expect(output).toMatch(/uiGain\('[^']+', /);
    expect(output).not.toMatch(/ui(Param|Gain|Pan)\(m\(/);
  });

  it('plays a moved knob and fader without re-evaluating', async () => {
    const project = clonePreset('midnight-electro');
    const track = project.tracks.find((t) => t.nodes.some((n) => n.type === 'filter'))!;
    const filter = track.nodes.find((n) => n.type === 'filter')!;
    liveParams.syncFromProject(project);

    await strudel.evalScope(core, mini, {
      uiParam: (key: string, fallback = 0) => strudel.ref(() => liveParams.get(key, fallback)),
      uiGain: (id: string, fallback = 0.8) => strudel.ref(() => liveParams.get(mixerKey(id, 'gain'), fallback)),
      uiPan: (id: string, fallback = 0.5) => strudel.ref(() => liveParams.get(mixerKey(id, 'pan'), fallback)),
    });
    const expr = compileProject(project).tracks.find((t) => t.trackId === track.id)!.expression;
    const { pattern } = await strudel.evaluate(expr, transpiler);
    const firstValue = () => pattern.queryArc(0, 1)[0].value;

    liveParams.set(nodeParamKey(filter.id, 'cutoff'), 3333);
    liveParams.set(mixerKey(track.id, 'gain'), 0.123);
    expect(firstValue().cutoff).toBe(3333);
    expect(firstValue().gain).toBe(0.123);
  });
});
