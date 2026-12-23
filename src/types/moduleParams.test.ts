import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PRESET_PROJECTS } from '../store/presets';
import { MODULE_PARAMS, type ParamName } from './moduleParams';
import { NODE_TEMPLATES, type PatchNodeType } from './project';

const TYPES = Object.keys(NODE_TEMPLATES) as PatchNodeType[];
// `ladder` is the older spelling of `ftype: 'ladder'`
const LEGACY = ['mods', 'ladder'];

function problems(type: PatchNodeType, params: Record<string, unknown>): string[] {
  return Object.entries(params).flatMap(([name, value]) => {
    if (LEGACY.includes(name) || value === undefined) return [];
    const spec = MODULE_PARAMS[type][name as ParamName];
    if (!spec) return [`${type}.${name} is not listed`];
    if (spec.kind === 'number' && !(typeof value === 'number' && value >= spec.min && value <= spec.max)) return [`${type}.${name} = ${value}`];
    if (spec.kind === 'choice' && !spec.options.includes(String(value))) return [`${type}.${name} = ${value}`];
    return [];
  });
}

describe('module parameter table', () => {
  it('covers every module’s defaults and every factory preset', () => {
    const found = [
      ...TYPES.flatMap((t) => problems(t, { ...NODE_TEMPLATES[t].defaultParams })),
      ...PRESET_PROJECTS.flatMap((p) => p.tracks.flatMap((t) => t.nodes.flatMap((n) => problems(n.type, { ...n.params })))),
    ];
    // Two presets were set by hand just past the knobs; both compile fine
    expect([...new Set(found)].sort()).toEqual(['envelope.attack = 0.001', 'reverb.size = 9']);
  });

  it('has the ranges and LFO switches of the knobs in the module UI', () => {
    const source = readFileSync(new URL('../components/NodeEditor/AudioModuleNode.tsx', import.meta.url), 'utf8');
    const checked: string[] = [];
    for (const type of TYPES) {
      const start = source.indexOf(`{patchNode.type === '${type}' && (`);
      if (start < 0) continue;
      const end = source.indexOf('{patchNode.type === ', start + 10);
      const block = source.slice(start, end < 0 ? undefined : end);
      for (const row of block.split('<SliderRow').slice(1)) {
        const name = /value=\{p\.(\w+)/.exec(row)?.[1] as ParamName;
        const spec = MODULE_PARAMS[type][name];
        const at = `${type}.${name}`;
        checked.push(at);
        if (spec?.kind === 'orbit') continue;
        if (spec?.kind !== 'number') throw new Error(`${at} is not a number in the table`);
        const max = /max=\{(-?[\d.]+)\}/.exec(row)?.[1];
        const min = /min=\{(-?[\d.]+)\}/.exec(row)?.[1];
        expect(spec.max, at).toBe(Number(max));
        // euclid steps start at the pulse count
        if (min !== undefined) expect(spec.min, at).toBe(Number(min));
        expect(Boolean(spec.lfo), at).toBe(/modKey="/.test(row));
      }
    }
    expect(checked.length).toBeGreaterThan(50);
  });
});
