import { nodeParamKey } from '../engine/liveParams';
import { compileGridLayers, type GridLayer } from './compileGrid';
import { orderDspChain } from './dspOrder';
import { liveCalls, wireModulators, type WiredMod } from './modulators';
import { SIMPLE_MODULES } from './simpleModules';
import { MODULE_PARAMS, PARAM_REST, type ParamName } from '../types/moduleParams';
import { DELAY_SYNCS, LFO_SHAPES, NODE_TEMPLATES, type ClipGrid, type DrumLane, type NodeParamValues, type ParamMod, type PatchEdge, type PatchNode, type Track } from '../types/project';

export type CompileMode = 'clean' | 'runtime';

export interface GraphCompileResult {
  expression: string;
  warnings: string[];
  hasCycle: boolean;
  /** Superdough controls (e.g. `lpf`, `room`, `gain`) already set by the patch on the way to Track Out. */
  controls: string[];
  /** Module id → controls it overwrites from an earlier module on the same path. */
  overwrites: Record<string, string[]>;
  /** True when parallel branches got their own `.orbit(n)`: the caller must not add one on the outside. */
  orbitsApplied: boolean;
  /** Orbits beyond the track's own that the isolation used. */
  extraOrbits: number[];
}

/** Where a track's sound goes: its own orbit, plus a way to claim more for branches that need their own sends. */
export interface OrbitPlan {
  base: number;
  /** Extra orbit number for the n-th claim of one compile; same n gives the same orbit, so numbers stay stable. */
  alloc: (index: number) => number;
  /** Put `.orbit(base)` on the result even when no branch needed isolating (the track's other clips did). */
  explicit?: boolean;
}

const SEND_CONTROLS = new Set(['delay', 'delaytime', 'delaysync', 'delayfeedback', 'room', 'roomsize', 'roomfade', 'roomlp', 'roomdim', 'ir', 'djf']);

/**
 * Per-event superdough controls. Each one is applied once per event in a fixed signal-chain order,
 * so setting it twice in a chain overwrites the earlier value instead of adding a second stage.
 */
const SUPERDOUGH_CONTROLS = new Set([
  'lpf', 'lpq', 'lpenv', 'hpf', 'hpq', 'hpenv', 'bpf', 'bpq', 'bpenv', 'cutoff', 'resonance',
  'hcutoff', 'hresonance', 'bandf', 'bandq', 'vowel', 'ftype',
  'attack', 'decay', 'sustain', 'release', 'adsr',
  'delay', 'delaytime', 'delaysync', 'delayfeedback', 'room', 'roomsize', 'size',
  'distort', 'dist', 'crush', 'coarse', 'shape', 'phaser', 'tremolo', 'compressor',
  'gain', 'velocity', 'postgain', 'pan',
  'begin', 'end', 'speed', 'cut', 'tremolodepth', 'duckorbit', 'unison', 'spread',
  'stretch', 'transient', 'djf', 'penv', 'vib', 'fm', 'wt', 'warp', 'clip',
]);

/** Find superdough controls set by literal `.name(` calls in user-written Strudel code. */
export function controlsInCode(code: string): string[] {
  const found = new Set<string>();
  for (const match of code.matchAll(/\.([A-Za-z_$][\w$]*)\s*\(/g)) {
    if (match[1] === 'adsr') for (const c of ['attack', 'decay', 'sustain', 'release']) found.add(c);
    else if (SUPERDOUGH_CONTROLS.has(match[1])) found.add(match[1]);
  }
  return [...found];
}

const ENV_FN = { lpf: 'lpenv', hpf: 'hpenv', bpf: 'bpenv' } as const;

/** Filter model to emit: an explicit `ftype`, else 'ladder' from the older boolean; the 12db default is left out. */
function filterModel(p: PatchNode['params'], ft: 'lpf' | 'hpf' | 'bpf'): '24db' | 'ladder' | undefined {
  const model = p.ftype ?? (p.ladder ? 'ladder' : '12db');
  // The ladder only exists as a low-pass
  if (model === '24db') return model;
  return model === 'ladder' && ft === 'lpf' ? model : undefined;
}

/** Each echo as a note of its own, quieter and, if wanted, to the side, darker or higher than the one before. */
function repeats(p: PatchNode['params'], amount: string, feedback: string): string {
  const time = Math.round((p.delaySync && p.delaySync !== 'free' ? DELAY_SYNCS[p.delaySync] : 3 / 16) * 1e5) / 1e5;
  const count = Math.max(1, Math.min(8, Math.round(p.repeats ?? 4)));
  // A live or modulated value is a pattern, which has no `**`
  const falloff = /^[\d.]+$/.test(feedback) ? `${feedback} ** (i - 1)` : `reify(${feedback}).pow(i - 1)`;
  let echo = `x.mul(velocity(${amount})).mul(velocity(${falloff}))`;
  if ((p.pingPong ?? 0) > 0.005) echo += `.pan(0.5 + (i % 2 ? -1 : 1) * ${fmtNum(p.pingPong! / 2)})`;
  // Starts from the sound's own cutoff, or an open filter
  if ((p.echoDark ?? 0) > 0.005) echo += `.keep(lpf(16000)).mul(lpf(${fmtNum(1 - 0.7 * p.echoDark!)} ** i))`;
  // A sample without a note plays at c2, which is 36
  if (Math.round(p.echoPitch ?? 0) !== 0) echo += `.keep(note(36)).add(note(${Math.round(p.echoPitch!)} * i))`;
  return `.echoWith(${count + 1}, ${time}, (x, i) => i ? ${echo} : x)`;
}

/** Controls a module sets itself, mirroring what `applyNodeTransform` emits. */
function nodeControls(node: PatchNode): string[] {
  if (node.bypassed) return [];
  const p = node.params;
  if (SIMPLE_MODULES[node.type]) return controlsInCode(simpleCalls(node, 'clean'));
  switch (node.type) {
    case 'stereo':
      return Math.abs((p.panPos ?? 0.5) - 0.5) > 0.005 ? ['pan'] : [];
    case 'filter': {
      const ft = p.filterType ?? 'lpf';
      const qFn = ft === 'hpf' ? 'hpq' : ft === 'bpf' ? 'bpq' : 'lpq';
      const out = [ft, qFn];
      if (Math.abs(p.envDepth ?? 0) > 0.05) out.push(ENV_FN[ft]);
      if (filterModel(p, ft)) out.push('ftype');
      return out;
    }
    case 'envelope':
      return ['attack', 'decay', 'sustain', 'release'];
    case 'delay':
      // Repeats are notes of their own, not a send
      if (p.delayMode === 'repeats') return [];
      return (p.amount ?? 0.35) > 0.001 ? ['delay', p.delaySync && p.delaySync !== 'free' ? 'delaysync' : 'delaytime', 'delayfeedback'] : [];
    case 'reverb':
      return (p.amount ?? 0.3) > 0.001 ? ['room', 'roomsize'] : [];
    case 'drive': {
      const out: string[] = [];
      if ((p.distort ?? 0) > 0.01) out.push('distort');
      if ((p.crush ?? 0) >= 1) out.push('crush');
      if ((p.phaser ?? 0) > 0.05) out.push('phaser');
      return out;
    }
    case 'sampler': {
      const out: string[] = [];
      if ((p.begin ?? 0) > 0.001) out.push('begin');
      if ((p.end ?? 1) < 0.999) out.push('end');
      if (Math.abs((p.speed ?? 1) - 1) > 0.001) out.push('speed');
      if ((p.cutGroup ?? 0) > 0) out.push('cut');
      return out;
    }
    case 'color': {
      const out: string[] = [];
      if (p.vowel?.trim()) out.push('vowel');
      if ((p.shape ?? 0) > 0.01) out.push('shape');
      if ((p.coarse ?? 0) > 0.99) out.push('coarse');
      if ((p.tremolo ?? 0) > 0.01) out.push('tremolo');
      if (p.compressor) out.push('compressor');
      return out;
    }
    case 'duck':
      return ['duckorbit'];
    case 'ott':
      return (p.ottDepth ?? 0.5) > 0.001 ? ['compressor', 'postgain'] : [];
    case 'phaser':
      return ['phaser'];
    case 'gate':
      return ['tremolo'];
    case 'shaper':
      return ['distort'];
    case 'wobble': {
      const ft = p.wobbleFilter ?? 'lpf';
      return ft === 'lpf' ? ['lpf', 'lpq', 'ftype'] : [ft, `${ft.slice(0, 2)}q`];
    }
    case 'transient':
      return p.transAttack || p.transSustain ? ['transient'] : [];
    case 'pitchShift':
      return Math.round(p.shift ?? 0) !== 0 ? ['stretch'] : [];
    case 'djFilter':
      return ['djf'];
    case 'rawChain':
      return controlsInCode(p.chain ?? '');
    case 'rawCode':
      return controlsInCode(p.code ?? '');
    default:
      return [];
  }
}

export function escapeStr(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/'/g, "\\'")
    .replace(/[\r\n]+/g, ' ');
}

function fmtNum(val: number): string {
  if (!Number.isFinite(val)) return '0';
  const rounded = Math.round(val * 1000) / 1000;
  return String(rounded);
}

/** Strudel expression for an LFO: a continuous signal sampled at each event onset. */
export function modExpr(mod: ParamMod): string {
  const shape = (LFO_SHAPES as readonly string[]).includes(mod.shape) ? mod.shape : 'sine';
  const rate = Math.max(0.0625, Number.isFinite(mod.rate) ? mod.rate : 1);
  const rateCall = Math.abs(rate - 1) < 0.001 ? '' : `.slow(${fmtNum(rate)})`;
  const seg = Math.round(mod.seg ?? 0);
  return `${shape}${rateCall}.range(${fmtNum(mod.min)}, ${fmtNum(mod.max)})${seg > 0 ? `.segment(${seg})` : ''}`;
}

function paramExpr(
  node: PatchNode,
  paramName: string,
  value: number,
  mode: CompileMode,
): string {
  const mod = node.params.mods?.[paramName] as WiredMod | undefined;
  if (mod?.signal) return mod.signal;
  // A live LFO moves around the knob, which keeps its value
  if (mod && !mod.live) return modExpr(mod);
  // At exactly 0 superdough leaves the effect out, and there would be nothing to move
  if (mod && value === 0) return '0.001';
  const clean = fmtNum(value);
  if (mode === 'runtime') {
    // Single quotes: the Strudel transpiler turns double-quoted strings into mini-notation patterns,
    // which would make the key a Pattern and freeze the value at its compile-time fallback.
    return `uiParam('${escapeStr(nodeParamKey(node.id, paramName))}', ${clean})`;
  }
  return clean;
}

/** A numeric param is "active" (emitted) when above its threshold or modulated by an LFO. */
function isActive(node: PatchNode, paramName: string, value: number, threshold: number): boolean {
  return Boolean(node.params.mods?.[paramName]) || value > threshold;
}

/**
 * OTT-style squash on superdough's single-band compressor: depth lowers the threshold and raises
 * the ratio, time scales attack/release, and the compressor's own make-up gain brings quiet detail up.
 * shortcut: one band, not OTT's three; true multiband needs a custom AudioWorklet in superdough.
 */
export function ottSettings(depth: number, time: number): { compressor: string; postgain: number } {
  const d = Math.min(Math.max(depth, 0), 1);
  if (d <= 0.001) return { compressor: '', postgain: 1 };
  const t = Math.min(Math.max(time, 0), 1);
  const threshold = Math.round(-6 - 44 * d);
  const ratio = Math.round(2 + 18 * d);
  const attack = fmtNum(0.001 + 0.03 * t);
  const release = fmtNum(0.03 + 0.3 * t);
  // Web Audio's compressor makes up 0.6 of a full-scale peak's reduction by itself, which measures as
  // +12 dB on a normal note. Taking 0.1 of it back keeps the module louder without clipping.
  const postgain = Math.round(10 ** ((-threshold * (1 - 1 / ratio) * -0.1) / 20) * 100) / 100;
  return { compressor: `${threshold}:${ratio}:6:${attack}:${release}`, postgain };
}

/** Wrap a mini-notation string as a Strudel pattern string literal. */
function mini(value: string): string {
  return `"${escapeStr(value)}"`;
}

const VARIATION_ACTIONS: Record<string, string> = {
  rev: 'rev',
  fast2: 'fast(2)',
  octave: 'add(note(12))',
  ply2: 'ply(2)',
  jux: 'jux(rev)',
};

/** The change as a function argument: `rev`, or `x => x.fast(2)`. */
const actionFn = (action = 'rev'): string => (action === 'rev' ? 'rev' : `x => x.${VARIATION_ACTIONS[action] ?? 'rev()'}`);

/** LFO depth of a delay time, in seconds: fractions of a millisecond count here. */
const sweep = (seconds: number): number => Math.round(seconds * 1e5) / 1e5;

/** The calls of a module from `simpleModules.ts`. */
function simpleCalls(node: PatchNode, mode: CompileMode): string {
  const p: NodeParamValues = { ...PARAM_REST, ...NODE_TEMPLATES[node.type].defaultParams, ...node.params };
  let out = '';
  for (const { gate, calls } of SIMPLE_MODULES[node.type] ?? []) {
    if (gate && !Number(p[gate]) && !p.mods?.[gate]) continue;
    for (const { param, method, neutral } of calls) {
      const value = p[param];
      if (value === undefined || (value === neutral && !p.mods?.[param])) continue;
      const text = typeof value === 'number' ? paramExpr(node, param, value, mode) : method === 'pcurve' ? '1' : `'${escapeStr(String(value))}'`;
      out += method.includes('$') ? method.replace('$', text) : `.${method}(${text})`;
    }
  }
  return out;
}

function applyNodeTransform(
  node: PatchNode,
  upstreamExprs: string[],
  mode: CompileMode,
  patternOverride?: string,
): string {
  const p = node.params;
  const upstream = upstreamExprs[0] ?? 'silence';

  if (node.bypassed && node.type !== 'trackOut') {
    if (upstreamExprs.length > 1) {
      return `stack(${upstreamExprs.join(', ')})`;
    }
    return upstreamExprs[0] ?? 'silence';
  }

  switch (node.type) {
    case 'notePattern': {
      const pat = (patternOverride !== undefined ? patternOverride : p.pattern) || 'c3';
      const synth = p.synth?.trim();
      const base = `note("${escapeStr(pat)}")`;
      return synth && synth !== 'none' ? `${base}.s('${escapeStr(synth)}')` : base;
    }

    case 'drumPattern': {
      const pat = (patternOverride !== undefined ? patternOverride : p.pattern) || 'bd ~ sd ~';
      const bank = p.bank?.trim();
      const base = `s("${escapeStr(pat)}")`;
      return bank ? `${base}.bank('${escapeStr(bank)}')` : base;
    }

    case 'synthVoice': {
      const wave = p.waveform?.trim() || 'sawtooth';
      const detune = p.detune ?? 0;
      const fm = p.fm ?? 0;
      const fmh = p.fmh ?? 2;
      const base = upstreamExprs.length > 0 ? upstream : 'note("c3")';
      let out = `${base}.s('${escapeStr(wave)}')`;
      if (isActive(node, 'detune', detune, 0.001)) {
        out += `.detune(${paramExpr(node, 'detune', detune, mode)})`;
      }
      if (fm > 0.001 || node.params.mods?.fm) {
        out += `.fm(${paramExpr(node, 'fm', fm, mode)}).fmh(${paramExpr(node, 'fmh', fmh, mode)})`;
      }
      if (wave === 'supersaw') {
        out += `.unison(${Math.max(1, Math.round(p.unison ?? 5))}).spread(${paramExpr(node, 'spread', p.spread ?? 0.6, mode)})`;
      }
      const partials = (p.partials ?? '')
        .split(/[\s,]+/)
        .filter(Boolean)
        .map(Number)
        .filter((n) => Number.isFinite(n));
      if (partials.length > 0 && wave !== 'supersaw' && !wave.startsWith('gm_') && !wave.startsWith('wt_')) {
        out += `.partials([${partials.map(fmtNum).join(', ')}])`;
      }
      if (fm > 0.001 && (p.fmdecay ?? 0) > 0.001) {
        out += `.fmdecay(${paramExpr(node, 'fmdecay', p.fmdecay!, mode)}).fmsustain(${paramExpr(node, 'fmsustain', p.fmsustain ?? 0, mode)})`;
      }
      if (isActive(node, 'vibmod', p.vibmod ?? 0, 0.001)) {
        out += `.vib(${paramExpr(node, 'vib', p.vib ?? 5, mode)}).vibmod(${paramExpr(node, 'vibmod', p.vibmod ?? 0, mode)})`;
      }
      const penv = p.penv ?? 0;
      if (Math.abs(penv) > 0.01 || node.params.mods?.penv) {
        out += `.penv(${paramExpr(node, 'penv', penv, mode)}).pdecay(${paramExpr(node, 'pdecay', p.pdecay ?? 0.1, mode)})`;
      }
      if (isActive(node, 'noise', p.noise ?? 0, 0.001)) {
        out += `.noise(${paramExpr(node, 'noise', p.noise ?? 0, mode)})`;
      }
      if (wave === 'bytebeat') out += `.n(${Math.max(0, Math.round(p.beat ?? 0))})`;
      if (wave === 'pulse') {
        out += `.pw(${paramExpr(node, 'pw', p.pw ?? 0.5, mode)})`;
        if (isActive(node, 'pwsweep', p.pwsweep ?? 0, 0.001)) {
          out += `.pwrate(${paramExpr(node, 'pwrate', p.pwrate ?? 1, mode)}).pwsweep(${paramExpr(node, 'pwsweep', p.pwsweep ?? 0, mode)})`;
        }
      }
      return out;
    }

    case 'rawCode': {
      const code = p.code?.trim();
      return code ? `(${code})` : 'silence';
    }

    case 'stack': {
      const layers = upstreamExprs.filter((e) => e !== 'silence');
      if (layers.length === 0) return 'silence';
      return layers.length === 1 ? layers[0] : `stack(${layers.join(', ')})`;
    }

    case 'speed': {
      const fn = p.speedMode === 'slow' ? 'slow' : 'fast';
      const factor = Math.max(0.125, p.factor ?? 1);
      if (Math.abs(factor - 1) < 0.001 && mode === 'clean' && !node.params.mods?.factor) {
        return upstream;
      }
      return `${upstream}.${fn}(${paramExpr(node, 'factor', factor, mode)})`;
    }

    case 'euclid': {
      const pulses = Math.max(1, Math.round(p.pulses ?? 3));
      const steps = Math.max(pulses, Math.round(p.steps ?? 8));
      // .euclidRot ignores a rotation larger than the step count
      const rot = Math.round(p.rotation ?? 0) % steps;
      if (rot === 0) {
        return `${upstream}.euclid(${pulses}, ${steps})`;
      }
      return `${upstream}.euclidRot(${pulses}, ${steps}, ${rot})`;
    }

    case 'scale': {
      const root = p.root?.trim() || 'C';
      const scaleMode = p.scaleMode?.trim() || 'minor';
      const transpose = Math.round(p.transpose ?? 0);
      let out = `${upstream}.scale('${escapeStr(root)}:${escapeStr(scaleMode)}')`;
      const steps = Math.round(p.scaleSteps ?? 0);
      if (steps !== 0) {
        out += `.scaleTranspose(${steps})`;
      }
      if (transpose !== 0 || node.params.mods?.transpose) {
        out += `.transpose(${paramExpr(node, 'transpose', transpose, mode)})`;
      }
      return out;
    }

    case 'groove': {
      let out = upstream;
      if (p.reverse) out += '.rev()';
      if (p.palindrome) out += '.palindrome()';
      if (p.juxRev) out += '.jux(rev)';
      const degrade = p.degrade ?? 0;
      if (isActive(node, 'degrade', degrade, 0.001)) {
        out += `.degradeBy(${paramExpr(node, 'degrade', degrade, mode)})`;
      }
      return out;
    }

    case 'rawChain': {
      const chain = p.chain?.trim();
      if (!chain) return upstream;
      const normalized = chain.startsWith('.') ? chain : `.${chain}`;
      return `${upstream}${normalized}`;
    }

    case 'filter': {
      const ft = p.filterType ?? 'lpf';
      const cutoff = Math.max(40, p.cutoff ?? 1400);
      const res = Math.max(0, p.resonance ?? 1);
      const envDepth = p.envDepth ?? 0;
      const qFn = ft === 'hpf' ? 'hpq' : ft === 'bpf' ? 'bpq' : 'lpq';
      let out = `${upstream}.${ft}(${paramExpr(node, 'cutoff', cutoff, mode)})`;
      if (res > 0.05 || mode === 'runtime') {
        out += `.${qFn}(${paramExpr(node, 'resonance', res, mode)})`;
      }
      if (Math.abs(envDepth) > 0.05 || node.params.mods?.envDepth) {
        out += `.${ENV_FN[ft]}(${paramExpr(node, 'envDepth', envDepth, mode)})`;
      }
      const model = filterModel(p, ft);
      if (model) out += `.ftype('${model}')`;
      const pre = { lpf: 'lp', hpf: 'hp', bpf: 'bp' }[ft];
      if (Math.abs(envDepth) > 0.05 || node.params.mods?.envDepth) {
        for (const [value, stage] of [[p.fltAttack, 'attack'], [p.fltDecay, 'decay'], [p.fltSustain, 'sustain'], [p.fltRelease, 'release']] as const) {
          if (value !== undefined) out += `.${pre}${stage}(${fmtNum(value)})`;
        }
        if (p.fltAnchor) out += `.fanchor(${fmtNum(p.fltAnchor)})`;
      }
      if (model === 'ladder' && p.fltDrive !== undefined) out += `.drive(${fmtNum(p.fltDrive)})`;
      return out;
    }

    case 'envelope': {
      const attack = Math.max(0.001, p.attack ?? 0.01);
      const decay = Math.max(0.01, p.decay ?? 0.2);
      const sustain = Math.max(0, Math.min(1, p.sustain ?? 0.5));
      const release = Math.max(0.01, p.release ?? 0.2);
      const modulated = ['attack', 'decay', 'sustain', 'release'].some((k) => node.params.mods?.[k]);
      // Plain values read best as one authentic .adsr("a:d:s:r"); live or modulated values need separate calls
      if (mode === 'clean' && !modulated) {
        return `${upstream}.adsr("${fmtNum(attack)}:${fmtNum(decay)}:${fmtNum(sustain)}:${fmtNum(release)}")`;
      }
      return `${upstream}.attack(${paramExpr(node, 'attack', attack, mode)}).decay(${paramExpr(node, 'decay', decay, mode)}).sustain(${paramExpr(node, 'sustain', sustain, mode)}).release(${paramExpr(node, 'release', release, mode)})`;
    }

    case 'delay': {
      const amount = Math.max(0, p.amount ?? 0.35);
      if (p.delayMode === 'repeats') {
        if (!isActive(node, 'amount', amount, 0.001) && mode === 'clean') return upstream;
        const feedback = Math.max(0, Math.min(0.92, p.feedback ?? 0.45));
        return `${upstream}${repeats(p, paramExpr(node, 'amount', amount, mode), paramExpr(node, 'feedback', feedback, mode))}`;
      }
      const time = Math.max(0.02, p.time ?? 0.25);
      const feedback = Math.max(0, Math.min(0.92, p.feedback ?? 0.45));
      if (!isActive(node, 'amount', amount, 0.001) && mode === 'clean') return upstream;
      const synced = p.delaySync && p.delaySync !== 'free' ? DELAY_SYNCS[p.delaySync] : undefined;
      const length = synced ? `.delaysync(${Math.round(synced * 1e5) / 1e5})` : `.delaytime(${paramExpr(node, 'time', time, mode)})`;
      return `${upstream}.delay(${paramExpr(node, 'amount', amount, mode)})${length}.delayfeedback(${paramExpr(node, 'feedback', feedback, mode)})`;
    }

    case 'reverb': {
      const amount = Math.max(0, p.amount ?? 0.3);
      const size = Math.max(0.1, p.size ?? 2.5);
      if (!isActive(node, 'amount', amount, 0.001) && mode === 'clean') return upstream;
      let out = `${upstream}.room(${paramExpr(node, 'amount', amount, mode)}).roomsize(${paramExpr(node, 'size', size, mode)})`;
      if (p.reverbDry !== undefined && p.reverbDry < 0.999) out += `.dry(${fmtNum(p.reverbDry)})`;
      const ir = p.irSound?.trim();
      if (ir) {
        // superdough plays the sound backwards for every speed below 1, so -1 is "as recorded, reversed"
        const speed = Math.max(1, p.irSpeed ?? 1) * (p.irReverse ? -1 : 1);
        return `${out}.ir('${escapeStr(ir)}')${speed !== 1 ? `.irspeed(${fmtNum(speed)})` : ''}${p.irBegin ? `.irbegin(${fmtNum(p.irBegin)})` : ''}`;
      }
      if (p.swell !== undefined && Math.abs(p.swell - 0.1) > 0.005) out += `.roomfade(${fmtNum(p.swell)})`;
      if (p.damp !== undefined && p.damp < 14999) out += `.roomlp(${paramExpr(node, 'damp', p.damp, mode)})`;
      if (p.dampEnd !== undefined && Math.abs(p.dampEnd - 1000) > 1) out += `.roomdim(${fmtNum(p.dampEnd)})`;
      return out;
    }

    case 'drive': {
      let out = upstream;
      const distort = p.distort ?? 0;
      const crush = p.crush ?? 0;
      const phaser = p.phaser ?? 0;
      if (isActive(node, 'distort', distort, 0.01)) {
        out += `.distort(${paramExpr(node, 'distort', distort, mode)})`;
      }
      if (isActive(node, 'crush', crush, 0.99)) {
        out += `.crush(${paramExpr(node, 'crush', crush, mode)})`;
      }
      if (isActive(node, 'phaser', phaser, 0.05)) {
        out += `.phaser(${paramExpr(node, 'phaser', phaser, mode)})`;
      }
      return out;
    }

    case 'chordPattern': {
      const prog = (patternOverride !== undefined ? patternOverride : p.progression)?.trim() || '<Cm9 Fm9>';
      const synth = p.synth?.trim();
      let out: string;
      if (p.chordOutput === 'root') {
        out = `chord(${mini(prog)}).rootNotes(${Math.round(p.rootOctave ?? 2)})`;
      } else {
        const anchor = p.anchor?.trim();
        const vm = p.voicingMode ?? 'below';
        out = `chord(${mini(prog)})${anchor ? `.anchor('${escapeStr(anchor)}')` : ''}.mode('${escapeStr(vm)}').voicing()`;
      }
      return synth && synth !== 'none' ? `${out}.s('${escapeStr(synth)}')` : out;
    }

    case 'variation': {
      let out = upstream;
      const shift = p.offShift ?? 0;
      if (shift > 0.001) {
        const interval = Math.round(p.offInterval ?? 12);
        const fn = interval === 0 ? 'x => x' : `x => x.add(note(${interval}))`;
        out += `.off(${fmtNum(shift)}, ${fn})`;
      }
      const ply = Math.round(p.ply ?? 1);
      if (ply > 1) out += `.ply(${ply})`;
      const iter = Math.round(p.iter ?? 1);
      if (iter > 1) out += `.iter(${iter})`;
      const swing = p.swing ?? 0;
      if (isActive(node, 'swing', swing, 0.001)) {
        out += `.swingBy(${paramExpr(node, 'swing', swing, mode)}, 4)`;
      }
      const action = VARIATION_ACTIONS[p.action ?? 'rev'] ?? 'rev';
      const fn = action === 'rev' ? 'rev' : `x => x.${action}`;
      switch (p.condition ?? 'none') {
        case 'every':
          out += `.lastOf(${Math.max(2, Math.round(p.conditionN ?? 4))}, ${fn})`;
          break;
        case 'sometimes':
          out += `.sometimes(${fn})`;
          break;
        case 'often':
          out += `.often(${fn})`;
          break;
        case 'rarely':
          out += `.rarely(${fn})`;
          break;
      }
      return out;
    }

    case 'timeWindow': {
      let out = upstream;
      const start = Math.min(Math.max(0, p.zoomStart ?? 0), 0.99);
      const end = Math.min(Math.max(start + 0.01, p.zoomEnd ?? 1), 1);
      if (start > 0.001 || end < 0.999) out += `.zoom(${fmtNum(start)}, ${fmtNum(end)})`;
      const gap = p.fastGap ?? 1;
      if (gap > 1.001) out += `.fastGap(${fmtNum(gap)})`;
      const cycles = p.ribbonCycles ?? 0;
      if (cycles > 0) out += `.ribbon(${fmtNum(p.ribbonOffset ?? 0)}, ${fmtNum(cycles)})`;
      const seg = Math.round(p.segments ?? 0);
      if (seg > 0) out += `.segment(${seg})`;
      return out;
    }

    case 'structMask': {
      let out = upstream;
      if (p.structPattern?.trim()) out += `.struct(${mini(p.structPattern.trim())})`;
      if (p.maskPattern?.trim()) out += `.mask(${mini(p.maskPattern.trim())})`;
      return out;
    }

    case 'sampler': {
      let out = upstream;
      const sliceCount = Math.round(p.sliceCount ?? 0);
      if (sliceCount > 1) {
        out += `.${p.sliceMode === 'splice' ? 'splice' : 'slice'}(${sliceCount}, ${mini(p.slicePattern?.trim() || '0')})`;
      }
      const chop = Math.round(p.chop ?? 1);
      if (chop > 1) out += `.chop(${chop})`;
      const striate = Math.round(p.striate ?? 1);
      if (striate > 1) out += `.striate(${striate})`;
      if (p.sampleFit && p.sampleFit !== 'off') out += p.sampleFit === 'note' ? '.fit()' : `.loopAt(${Number(p.sampleFit)})`;
      const begin = p.begin ?? 0;
      const end = p.end ?? 1;
      if (isActive(node, 'begin', begin, 0.001)) out += `.begin(${paramExpr(node, 'begin', begin, mode)})`;
      if (end < 0.999 || node.params.mods?.end) out += `.end(${paramExpr(node, 'end', end, mode)})`;
      const speed = p.speed ?? 1;
      if (Math.abs(speed - 1) > 0.001 || node.params.mods?.speed || mode === 'runtime') {
        out += `.speed(${paramExpr(node, 'speed', speed, mode)})`;
      }
      const cut = Math.round(p.cutGroup ?? 0);
      if (cut > 0) out += `.cut(${cut})`;
      if (p.loop) {
        out += '.loop(1)';
        if (p.loopBegin) out += `.loopBegin(${fmtNum(p.loopBegin)})`;
        if (p.loopEnd !== undefined && p.loopEnd < 0.999) out += `.loopEnd(${fmtNum(p.loopEnd)})`;
      }
      return out;
    }

    case 'color': {
      let out = upstream;
      const vowel = p.vowel?.trim();
      if (vowel) out += `.vowel(${mini(vowel)})`;
      const shape = p.shape ?? 0;
      if (isActive(node, 'shape', shape, 0.01)) out += `.shape(${paramExpr(node, 'shape', shape, mode)})`;
      const coarse = p.coarse ?? 0;
      if (isActive(node, 'coarse', coarse, 0.99)) out += `.coarse(${paramExpr(node, 'coarse', coarse, mode)})`;
      const trem = p.tremolo ?? 0;
      if (isActive(node, 'tremolo', trem, 0.01)) {
        out += `.tremolo(${paramExpr(node, 'tremolo', trem, mode)}).tremolodepth(${paramExpr(node, 'tremoloDepth', p.tremoloDepth ?? 0.5, mode)})`;
      }
      if (p.compressor) out += `.compressor("-20:20:10:.002:.02")`;
      return out;
    }

    case 'ott': {
      const { compressor, postgain } = ottSettings(p.ottDepth ?? 0.5, p.ottTime ?? 0.5);
      if (!compressor) return upstream;
      return `${upstream}.compressor("${compressor}").postgain(${fmtNum(postgain)})`;
    }

    case 'phaser':
      return `${upstream}.phaser(${paramExpr(node, 'phaserRate', p.phaserRate ?? 0.5, mode)}).phaserdepth(${paramExpr(node, 'phaserDepth', p.phaserDepth ?? 0.75, mode)}).phasercenter(${paramExpr(node, 'phaserCenter', p.phaserCenter ?? 1000, mode)}).phasersweep(${paramExpr(node, 'phaserSweep', p.phaserSweep ?? 2000, mode)})`;

    case 'gate':
      return `${upstream}.tremolosync(${Math.max(1, Math.round(p.gateRate ?? 16))}).tremolodepth(${paramExpr(node, 'gateDepth', p.gateDepth ?? 1, mode)}).tremoloshape('${escapeStr(p.gateShape ?? 'square')}').tremoloskew(${paramExpr(node, 'gateSkew', p.gateSkew ?? 0.5, mode)})${p.gatePhase ? `.tremolophase(${fmtNum(p.gatePhase)})` : ''}`;

    case 'shaper':
      return `${upstream}.distort(${paramExpr(node, 'shaperDrive', p.shaperDrive ?? 1.5, mode)}).distorttype('${escapeStr(p.shaperType ?? 'fold')}').distortvol(${paramExpr(node, 'shaperLevel', p.shaperLevel ?? 0.6, mode)})`;

    case 'wobble': {
      const ft = p.wobbleFilter ?? 'lpf';
      const pre = ft.slice(0, 2);
      // The ladder model where there is one: swept this fast, the plain filters ring up to full scale
      return `${upstream}.${ft}(${paramExpr(node, 'wobbleCutoff', p.wobbleCutoff ?? 600, mode)}).${pre}q(${paramExpr(node, 'wobbleResonance', p.wobbleResonance ?? 6, mode)}).${pre}sync(${paramExpr(node, 'wobbleRate', p.wobbleRate ?? 4, mode)}).${pre}depth(${paramExpr(node, 'wobbleDepth', p.wobbleDepth ?? 2, mode)}).${pre}shape('${escapeStr(p.wobbleShape ?? 'tri')}')${ft === 'lpf' ? `.ftype('ladder')` : ''}`;
    }

    case 'transient': {
      const [attack, sustain] = [p.transAttack ?? 0, p.transSustain ?? 0];
      return attack || sustain ? `${upstream}.transient("${fmtNum(attack)}:${fmtNum(sustain)}")` : upstream;
    }

    case 'pitchShift': {
      const ratio = 2 ** (Math.round(p.shift ?? 0) / 12);
      // superdough's factor is ratio - 1 upwards and counts four times as much downwards
      return ratio === 1 ? upstream : `${upstream}.stretch(${fmtNum(ratio > 1 ? ratio - 1 : (ratio - 1) * 4)})`;
    }

    case 'djFilter':
      return `${upstream}.djf(${paramExpr(node, 'djf', p.djf ?? 0.5, mode)})`;

    case 'duck': {
      const target = Math.max(1, Math.round(p.duckTarget ?? 2));
      return `${upstream}.duckorbit(${target}).duckdepth(${paramExpr(node, 'duckDepth', p.duckDepth ?? 0.8, mode)}).duckattack(${paramExpr(node, 'duckAttack', p.duckAttack ?? 0.15, mode)})${p.duckOnset === undefined ? '' : `.duckonset(${fmtNum(p.duckOnset)})`}`;
    }

    case 'chorus': {
      const mix = p.chorusMix ?? 0.7;
      const time = p.chorusTime ?? 0.015;
      if (mix <= 0.001) return upstream;
      // A short echo per note whose length wobbles, which is what a chorus is
      return `${upstream}.FX(delay(${fmtNum(mix)}).delaytime(${fmtNum(time)}).delayfeedback(0.01).lfo({ control: 'delaytime', rate: ${fmtNum(p.chorusRate ?? 0.8)}, shape: 'sine', depthabs: ${sweep(time * (p.chorusDepth ?? 0.4))} }))`;
    }

    case 'flanger': {
      const mix = p.flangeMix ?? 0.8;
      const time = p.flangeTime ?? 0.005;
      if (mix <= 0.001) return upstream;
      // superdough needs some feedback, or it leaves the echo out
      const feedback = Math.max(0.01, p.flangeFeedback ?? 0.6);
      return `${upstream}.FX(delay(${fmtNum(mix)}).delaytime(${fmtNum(time)}).delayfeedback(${fmtNum(feedback)}).lfo({ control: 'delaytime', rate: ${fmtNum(p.flangeRate ?? 0.3)}, depthabs: ${sweep(time * 1.4 * (p.flangeDepth ?? 0.6))} }))`;
    }

    case 'stereo': {
      const pos = p.panPos ?? 0.5;
      let out = upstream;
      if (Math.abs(pos - 0.5) > 0.005 || node.params.mods?.panPos) out += `.pan(${paramExpr(node, 'panPos', pos, mode)})`;
      const amount = p.juxAmount ?? 0;
      return amount > 0.005 ? `${out}.juxBy(${fmtNum(amount)}, ${actionFn(p.juxAction)})` : out;
    }

    case 'rhythm': {
      let out = upstream;
      if (p.linger && p.linger !== '1') out += `.linger(${p.linger})`;
      const [shuffle, scramble, chunk] = [p.shuffleParts, p.scrambleParts, p.chunkParts].map((n) => Math.round(n ?? 0));
      if (shuffle > 1) out += `.shuffle(${shuffle})`;
      if (scramble > 1) out += `.scramble(${scramble})`;
      if (chunk > 1) out += `.chunk(${chunk}, ${actionFn(p.chunkAction)})`;
      if (Math.abs((p.hurry ?? 1) - 1) > 0.005 || node.params.mods?.hurry) out += `.hurry(${paramExpr(node, 'hurry', Math.max(0.1, p.hurry ?? 1), mode)})`;
      if (isActive(node, 'press', p.press ?? 0, 0.005)) out += `.pressBy(${paramExpr(node, 'press', p.press ?? 0, mode)})`;
      if (isActive(node, 'late', p.late ?? 0, 0.0005)) out += `.late(${paramExpr(node, 'late', p.late ?? 0, mode)})`;
      return p.brak ? `${out}.brak()` : out;
    }

    // Taken out by wireModulators before anything is compiled
    case 'lfo':
    case 'modEnv':
      return 'silence';

    case 'compressor':
    case 'level':
    case 'pitchMotion':
    case 'fmStack':
    case 'wavetable':
    case 'zzfx':
      return upstream + simpleCalls(node, mode);

    case 'trackOut': {
      if (upstreamExprs.length === 0) return 'silence';
      if (upstreamExprs.length === 1) return upstreamExprs[0];
      return `stack(${upstreamExprs.join(', ')})`;
    }
  }
}

/** Modules that make events of their own; a clip with its own steps stands in for them. */
export const SOURCE_TYPES: ReadonlySet<string> = new Set(['notePattern', 'drumPattern', 'chordPattern', 'rawCode']);

/** Ids of the modules whose sound arrives at Track Out. */
export function pluggedIn(track: Pick<Track, 'nodes' | 'edges'>): Set<string> {
  const reached = new Set<string>();
  const queue = track.nodes.filter((n) => n.type === 'trackOut').map((n) => n.id);
  for (let id = queue.pop(); id !== undefined; id = queue.pop()) {
    if (reached.has(id)) continue;
    reached.add(id);
    for (const e of track.edges) if (e.target === id) queue.push(e.source);
  }
  return reached;
}

export interface GraphSourceReplacement {
  kind: 'drums' | 'melodic';
  mini: string;
  /** Velocity layers from compileGridLayers; when given they replace `mini` as the source. */
  layers?: GridLayer[];
  /** Code that takes the source's place as it is: an audio Clip's Regions. */
  expression?: string;
  /** The clip's drum grid, so lanes that name a source play through that source's bank and modules. */
  grid?: ClipGrid;
}

/**
 * A project file can hold anything. Choices the Module does not offer are dropped, because the compiler writes
 * them into the code as they stand, and so are `live` and `signal` calls, which only `wireModulators` may set.
 */
function sanitized(node: PatchNode): PatchNode {
  const params: Record<string, unknown> = { ...node.params };
  for (const [name, value] of Object.entries(params)) {
    const spec = MODULE_PARAMS[node.type]?.[name as ParamName];
    if (spec?.kind === 'choice' && !spec.options.includes(String(value))) delete params[name];
  }
  if (node.params.mods) {
    params.mods = Object.fromEntries(Object.entries(node.params.mods).map(([name, mod]) => [name, { ...mod, live: undefined, signal: undefined }]));
  }
  return { ...node, params };
}

/** Code that stands in for knobs, by Module. A symbol, so no Project file can set it. */
export const KNOB_SIGNALS = Symbol('knobSignals');
export type KnobSignals = Map<string, Record<string, string>>;

/**
 * Compile a track's per-track node DAG backwards from its `trackOut` node into a Strudel expression.
 * Optionally substitutes `patternOverride` into the primary pattern source node, OR replaces the
 * entire upstream source layer when compiling a Grid Clip (`sourceReplacement`).
 */
export function compileTrackGraph(
  track: Pick<Track, 'id' | 'name' | 'nodes' | 'edges'>,
  mode: CompileMode,
  patternOverride?: string,
  sourceReplacement?: GraphSourceReplacement,
  orbits?: OrbitPlan,
): GraphCompileResult {
  const signals = (track as { [KNOB_SIGNALS]?: KnobSignals })[KNOB_SIGNALS];
  track = wireModulators({ ...track, nodes: track.nodes.map(sanitized) });
  if (signals) {
    track = {
      ...track,
      nodes: track.nodes.map((n) => {
        const moved = signals.get(n.id);
        if (!moved) return n;
        // An automated knob wins over an LFO on it
        const mods = { ...n.params.mods, ...Object.fromEntries(Object.entries(moved).map(([name, signal]) => [name, { signal }])) };
        return { ...n, params: { ...n.params, mods: mods as PatchNode['params']['mods'] } };
      }),
    };
  }
  const warnings: string[] = [];
  const overwrites: Record<string, string[]> = {};
  const nodeMap = new Map<string, PatchNode>(track.nodes.map((n) => [n.id, n]));
  const incomingMap = new Map<string, PatchEdge[]>();

  for (const edge of track.edges) {
    if (!nodeMap.has(edge.source) || !nodeMap.has(edge.target)) continue;
    const list = incomingMap.get(edge.target) ?? [];
    list.push(edge);
    incomingMap.set(edge.target, list);
  }

  const outNode = track.nodes.find((n) => n.type === 'trackOut');
  if (!outNode) {
    warnings.push(`Track "${track.name}" has no Track Out node.`);
    return { expression: 'silence', warnings, hasCycle: false, controls: [], overwrites, orbitsApplied: false, extraOrbits: [] };
  }

  const reached = pluggedIn(track);
  const playing = (n: PatchNode) => !n.bypassed && reached.has(n.id);
  const primary = (type: PatchNode['type']) => {
    const all = track.nodes.filter((n) => n.type === type);
    return all.find(playing) ?? all[0];
  };

  // Inherit primary source voice/bank when a Grid Clip replaces the source layer
  const buildSourceReplacementExpr = (
    layers = sourceReplacement?.layers,
    primaryDrum = primary('drumPattern'),
  ): string => {
    if (sourceReplacement?.expression) return sourceReplacement.expression;
    if (!sourceReplacement || !sourceReplacement.mini.trim()) return 'silence';
    const fn = sourceReplacement.kind === 'drums' ? 's' : 'note';
    const layerExpr = (l: GridLayer) =>
      `${fn}("${escapeStr(l.mini.trim())}")${l.note ? `.note("${escapeStr(l.note)}")` : ''}${l.sample ?? ''}${l.clip ? '.clip(1)' : ''}${l.velocities ? `.velocity("${escapeStr(l.velocities)}")` : l.velocity < 0.995 ? `.velocity(${fmtNum(l.velocity)})` : ''}`;
    const stackOf = (exprs: string[]) => (exprs.length === 1 ? exprs[0] : `stack(${exprs.join(', ')})`);
    const base = layers && layers.length > 0 ? stackOf(layers.map(layerExpr)) : `${fn}("${escapeStr(sourceReplacement.mini.trim())}")`;
    if (sourceReplacement.kind === 'drums') {
      const bank = primaryDrum?.params.bank?.trim();
      if (!bank) return base;
      const banked = (expr: string) => `${expr}.bank('${escapeStr(bank)}')`;
      const own = layers?.filter((l) => l.noBank) ?? [];
      if (!layers || own.length === 0) return banked(base);
      const shared = layers.filter((l) => !l.noBank);
      return stackOf([...(shared.length > 0 ? [banked(stackOf(shared.map(layerExpr)))] : []), ...own.map(layerExpr)]);
    }
    const primaryNote = primary('notePattern');
    const hasSynthVoice = track.nodes.some((n) => n.type === 'synthVoice' && !n.bypassed);
    const synth = primaryNote?.params.synth?.trim();
    if (hasSynthVoice) return base;
    return synth && synth !== 'none' ? `${base}.s('${escapeStr(synth)}')` : `${base}.s('sawtooth')`;
  };

  // Lanes by the drum source they play through; only when a lane names one the Patch still has.
  // A lane whose source is bypassed or unplugged is silent like the source; without one it plays through the first.
  const lanesBySource = new Map<string, DrumLane[]>();
  if (sourceReplacement?.kind === 'drums' && sourceReplacement.grid) {
    const drums = track.nodes.filter((n) => n.type === 'drumPattern');
    const { drumLanes } = sourceReplacement.grid;
    if (drumLanes.some((l) => drums.some((n) => n.id === l.source))) {
      for (const n of drums) lanesBySource.set(n.id, []);
      for (const lane of drumLanes) {
        const home = drums.find((n) => n.id === lane.source) ?? drums.find(playing);
        if (home && playing(home)) lanesBySource.get(home.id)!.push(lane);
      }
    }
  }

  const sourceSubtreeMemo = new Map<string, boolean>();
  const isPureSourceSubtree = (nodeId: string, seen = new Set<string>()): boolean => {
    if (sourceSubtreeMemo.has(nodeId)) return sourceSubtreeMemo.get(nodeId)!;
    if (seen.has(nodeId)) return false;
    const node = nodeMap.get(nodeId);
    if (!node) return false;
    let res = false;
    if (SOURCE_TYPES.has(node.type)) {
      res = true;
    } else if (node.type === 'stack') {
      const nextSeen = new Set(seen);
      nextSeen.add(nodeId);
      const inc = incomingMap.get(nodeId) ?? [];
      res = inc.length > 0 && inc.every((e) => isPureSourceSubtree(e.source, nextSeen));
    }
    sourceSubtreeMemo.set(nodeId, res);
    return res;
  };

  const visiting = new Set<string>();
  const memo = new Map<string, string>();
  // Controls set at or upstream of each node, used to flag modules that silently overwrite each other
  const controlsMemo = new Map<string, Set<string>>();
  let hasCycle = false;
  let overrideApplied = false;
  let replacementPlaced = false;
  // Orbit isolation: nodes whose every path already carries an explicit `.orbit(n)`
  const isolated = new Set<string>();
  const sendOrbitsTaken = new Set<number>();
  const extraOrbits = new Set<number>();
  let claims = 0;

  const visit = (nodeId: string): string => {
    if (memo.has(nodeId)) return memo.get(nodeId)!;
    if (visiting.has(nodeId)) {
      hasCycle = true;
      warnings.push(`Cycle detected in track "${track.name}" graph.`);
      return 'silence';
    }

    const node = nodeMap.get(nodeId);
    if (!node) return 'silence';

    if (lanesBySource.size > 0 && SOURCE_TYPES.has(node.type)) {
      const lanes = lanesBySource.get(nodeId) ?? [];
      const layers = lanes.length > 0 ? compileGridLayers({ ...sourceReplacement!.grid!, drumLanes: lanes }) : [];
      const expr = layers.length > 0 ? buildSourceReplacementExpr(layers, node) : 'silence';
      controlsMemo.set(nodeId, new Set());
      memo.set(nodeId, expr);
      return expr;
    }

    if (lanesBySource.size === 0 && sourceReplacement && isPureSourceSubtree(nodeId)) {
      // The clip stands in for all sources together: it plays through the topmost branch, once
      const replaced = replacementPlaced ? 'silence' : buildSourceReplacementExpr();
      replacementPlaced = true;
      controlsMemo.set(nodeId, new Set());
      memo.set(nodeId, replaced);
      return replaced;
    }

    visiting.add(nodeId);
    const incomingEdges = incomingMap.get(nodeId) ?? [];
    // Stable ordering by source node Y position so stack() order matches visual layout
    const sortedEdges = [...incomingEdges].sort((a, b) => {
      const na = nodeMap.get(a.source);
      const nb = nodeMap.get(b.source);
      return (na?.position.y ?? 0) - (nb?.position.y ?? 0);
    });

    const upstreamExprs = sortedEdges.map((edge) => visit(edge.source));
    if (sourceReplacement && upstreamExprs.length > 0 && upstreamExprs.every((e) => e === 'silence')) {
      visiting.delete(nodeId);
      memo.set(nodeId, 'silence');
      return 'silence';
    }

    // Parallel branches that each set delay or reverb would share one send per orbit, so the last
    // setting wins for all of them. Give each such branch an orbit of its own.
    if (orbits && sortedEdges.length >= 2 && (node.type === 'stack' || node.type === 'trackOut')) {
      const hasSend = sortedEdges.map((e) => [...(controlsMemo.get(e.source) ?? [])].some((c) => SEND_CONTROLS.has(c)));
      if (hasSend.filter(Boolean).length >= 2) {
        sortedEdges.forEach((edge, i) => {
          if (isolated.has(edge.source) || upstreamExprs[i] === 'silence') return;
          let orbit = orbits.base;
          if (hasSend[i]) {
            orbit = sendOrbitsTaken.has(orbits.base) ? orbits.alloc(claims++) : orbits.base;
            sendOrbitsTaken.add(orbit);
            if (orbit !== orbits.base) extraOrbits.add(orbit);
          }
          upstreamExprs[i] = `${upstreamExprs[i]}.orbit(${orbit})`;
        });
        isolated.add(nodeId);
      }
    }
    if (!isolated.has(nodeId) && sortedEdges.length > 0 && sortedEdges.every((e) => isolated.has(e.source))) {
      isolated.add(nodeId);
    }

    let overrideForNode: string | undefined;
    if (
      patternOverride !== undefined &&
      !overrideApplied &&
      (node.type === 'notePattern' || node.type === 'drumPattern' || node.type === 'chordPattern')
    ) {
      overrideForNode = patternOverride;
      overrideApplied = true;
    }

    const expr = orderDspChain(applyNodeTransform(node, upstreamExprs, mode, overrideForNode)) + (node.bypassed ? '' : liveCalls(node));

    const upstreamControls = new Set<string>();
    for (const edge of sortedEdges) {
      for (const c of controlsMemo.get(edge.source) ?? []) upstreamControls.add(c);
    }
    const own = nodeControls(node);
    const overwritten = own.filter((c) => upstreamControls.has(c));
    if (overwritten.length > 0) {
      overwrites[nodeId] = overwritten;
      warnings.push(
        `"${node.label}" on "${track.name}" overwrites ${overwritten.map((c) => `.${c}()`).join(', ')} from an earlier module. ` +
          'Strudel applies each effect once per event in a fixed order, so chaining the same effect twice does not stack.',
      );
    }
    for (const c of own) upstreamControls.add(c);
    controlsMemo.set(nodeId, upstreamControls);

    visiting.delete(nodeId);
    memo.set(nodeId, expr);
    return expr;
  };

  let expression = visit(outNode.id);
  const orbitsApplied = Boolean(orbits) && (isolated.has(outNode.id) || Boolean(orbits?.explicit));
  if (orbits && !isolated.has(outNode.id) && orbits.explicit && expression !== 'silence') {
    expression = `${expression}.orbit(${orbits.base})`;
  }

  if (hasCycle) {
    return { expression: 'silence', warnings, hasCycle: true, controls: [], overwrites, orbitsApplied: false, extraOrbits: [] };
  }

  if (expression === 'silence' && track.nodes.length > 1 && !sourceReplacement) {
    warnings.push(`Track "${track.name}" has nothing wired into Track Out.`);
  }

  return {
    expression,
    warnings,
    hasCycle: false,
    controls: [...(controlsMemo.get(outNode.id) ?? [])],
    overwrites,
    orbitsApplied,
    extraOrbits: [...extraOrbits],
  };
}
