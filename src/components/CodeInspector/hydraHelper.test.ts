import { transpiler } from '@strudel/transpiler';
import { describe, expect, it } from 'vitest';
import { HYDRA_EFFECTS, HYDRA_SKETCHES, addHydraEffect } from './hydraHelper';

describe('Hydra helper', () => {
  it('adds effects before the last .out(), and starts a sketch when there is none', () => {
    expect(addHydraEffect('osc(10).out()', 'invert()')).toBe('osc(10)\n  .invert()\n  .out()');
    expect(addHydraEffect('osc(1).out(o0)\nnoise(2).out(o1)', 'hue(0.3)')).toBe('osc(1).out(o0)\nnoise(2)\n  .hue(0.3)\n  .out(o1)');
    expect(addHydraEffect('osc(10)', 'invert()')).toBe('osc(10)\n  .invert()\n  .out()');
    expect(addHydraEffect('  ', 'invert()')).toBe('osc(10, 0.1, 1)\n  .invert()\n  .out()');
  });

  it('only offers code that survives the Strudel transpiler', () => {
    const transpile = transpiler as (code: string) => unknown;
    for (const { code } of HYDRA_SKETCHES)
      for (const effect of Object.values(HYDRA_EFFECTS).flat()) expect(() => transpile(addHydraEffect(code, effect)), effect).not.toThrow();
  });
});
