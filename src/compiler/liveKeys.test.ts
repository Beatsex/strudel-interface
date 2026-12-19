import { describe, expect, it } from 'vitest';
import { transpiler as untypedTranspiler } from '@strudel/transpiler';
import { compileProject } from './compileProject';
import { clonePreset } from '../store/presets';

const transpiler = untypedTranspiler as (code: string, options: object) => { output: string };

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
});
