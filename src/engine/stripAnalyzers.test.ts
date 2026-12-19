import { describe, expect, it } from 'vitest';
import { stripAnalyzers } from './stripAnalyzers';
import { compileProject } from '../compiler/compileProject';
import { clonePreset } from '../store/presets';

describe('stripAnalyzers', () => {
  it('removes single- and double-quoted analyser taps', () => {
    expect(stripAnalyzers(`s("bd").orbit(1).analyze('t1')`)).toBe(`s("bd").orbit(1)`);
    expect(stripAnalyzers(`s("bd").analyze("t\\"2")`)).toBe(`s("bd")`);
  });

  it('leaves no analyser in a compiled project', () => {
    const { runtimeCode } = compileProject(clonePreset('midnight-electro'));
    expect(runtimeCode).toContain('.analyze(');
    expect(stripAnalyzers(runtimeCode)).not.toContain('.analyze(');
  });
});
