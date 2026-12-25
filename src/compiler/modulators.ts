import { isModulator } from '../store/patchGraph';
import { MODULE_PARAMS, PARAM_REST, type ParamName } from '../types/moduleParams';
import { LFO_SYNCS, NODE_TEMPLATES, type LfoNodeShape, type NodeParamValues, type ParamMod, type PatchNode, type PatchNodeType, type Track } from '../types/project';

/** What a wired LFO or Mod Envelope leaves on the module it moves. */
export interface WiredMod extends ParamMod {
  /** Moves the sound itself: called after the module, whose knob keeps its own value. */
  live?: string;
  /** Read once per note: stands in for the knob's value. */
  signal?: string;
}

/** Track Out has no parameters of its own; these two belong to the mixer. */
export type ModTarget = ParamName | 'pan' | 'volume';

/** The superdough control behind a parameter. `scale`: its units per knob unit; `relative`: only a share of its value fits. */
type Control = { name: string; scale?: number; relative?: boolean };

const FILTER_CONTROLS = { lpf: ['cutoff', 'resonance'], hpf: ['hcutoff', 'hresonance'], bpf: ['bandf', 'bandq'] } as const;

/**
 * Parameters superdough can move while a note sounds. The others belong to effects a whole Track shares or
 * to calculations done before the note starts. A control the note does not have would drop the note, so
 * every entry here was checked by rendering it.
 */
function liveControl(node: Pick<PatchNode, 'type' | 'params'>, target: ModTarget): Control | undefined {
  const p = node.params;
  const wave = p.waveform ?? 'sawtooth';
  switch (`${node.type}.${target}`) {
    case 'trackOut.pan':
      return { name: 'pan', scale: 2 };
    case 'trackOut.volume':
      return { name: 'gain', relative: true };
    case 'filter.cutoff':
      return { name: FILTER_CONTROLS[p.filterType ?? 'lpf'][0] };
    case 'filter.resonance':
      // The ladder filter calls it by another name than superdough looks for
      return (p.ftype === 'ladder' || p.ladder) && (p.filterType ?? 'lpf') === 'lpf' ? undefined : { name: FILTER_CONTROLS[p.filterType ?? 'lpf'][1] };
    case 'wobble.wobbleCutoff':
      return { name: FILTER_CONTROLS[p.wobbleFilter ?? 'lpf'][0] };
    case 'delay.amount':
      return p.delayMode === 'repeats' ? undefined : { name: 'delay' };
    case 'reverb.amount':
      return { name: 'room' };
    case 'drive.distort':
    case 'shaper.shaperDrive':
      return { name: 'distort' };
    case 'shaper.shaperLevel':
      return { name: 'distortvol' };
    case 'drive.crush':
      return { name: 'crush' };
    case 'color.shape':
      return { name: 'shape' };
    case 'color.coarse':
      return { name: 'coarse' };
    case 'color.tremolo':
      return { name: 'tremolo' };
    case 'phaser.phaserRate':
      return { name: 'phaserrate' };
    case 'stereo.panPos':
      return { name: 'pan', scale: 2 };
    case 'compressor.compThreshold':
      return { name: 'compressor' };
    case 'synthVoice.detune':
      return wave === 'supersaw' ? { name: 'detune' } : undefined;
    case 'synthVoice.pw':
      return wave === 'pulse' ? { name: 'pw' } : undefined;
    case 'synthVoice.fm':
      return wave.startsWith('gm_') ? undefined : { name: 'fmi' };
    case 'synthVoice.vibmod':
      return { name: 'vibmod', scale: 100 };
    case 'wavetable.wtPos':
      return { name: 'wt' };
    case 'wavetable.warpAmount':
      return { name: 'warp' };
    default:
      return undefined;
  }
}

export const isLive = (node: Pick<PatchNode, 'type' | 'params'>, target: ModTarget): boolean => Boolean(liveControl(node, target));

/** What a cable from `source` can move on `node`: everything for an LFO, only live controls for an envelope. */
export function modTargets(node: Pick<PatchNode, 'type' | 'params'>, source: PatchNodeType): ModTarget[] {
  const all: ModTarget[] =
    node.type === 'trackOut'
      ? ['pan', 'volume']
      : (Object.entries(MODULE_PARAMS[node.type]) as [ParamName, { kind: string; lfo?: boolean }][]).filter(([, s]) => s.kind === 'number' && s.lfo).map(([name]) => name);
  return source === 'modEnv' ? all.filter((t) => isLive(node, t)) : all;
}

const PREFERRED: ModTarget[] = ['cutoff', 'wobbleCutoff', 'fm', 'wtPos', 'amount', 'distort', 'pan'];

/** The parameter a cable moves; a new cable, or one whose choice no longer fits, takes the most useful one. */
export function targetOf(node: Pick<PatchNode, 'type' | 'params'>, source: PatchNodeType, wanted?: string): ModTarget | undefined {
  const targets = modTargets(node, source);
  return targets.find((t) => t === wanted) ?? PREFERRED.find((t) => targets.includes(t)) ?? targets[0];
}

const HERTZ = new Set<string>(['cutoff', 'wobbleCutoff', 'phaserCenter', 'damp']);
/** Octaves a full-depth sweep goes to each side of a frequency knob. */
const OCTAVES = 3;

const valueOf = (node: PatchNode, target: ParamName): number =>
  Number(node.params[target] ?? NODE_TEMPLATES[node.type].defaultParams[target] ?? PARAM_REST[target] ?? 0);

/** Lowest and highest value of a parameter moved by `down` and `up` (0..1 of its travel) around the knob. */
export function modRange(node: PatchNode, target: ModTarget, down: number, up: number): { value: number; low: number; high: number } {
  if (target === 'pan') return { value: 0.5, low: 0.5 - down / 2, high: 0.5 + up / 2 };
  // The mixer's fader is the top; an LFO only dips below it
  if (target === 'volume') return { value: 1, low: Math.max(0, 1 - down), high: 1 };
  const spec = MODULE_PARAMS[node.type][target];
  if (spec?.kind !== 'number') return { value: 0, low: 0, high: 0 };
  const value = valueOf(node, target);
  const clamp = (v: number) => Math.min(spec.max, Math.max(spec.min, v));
  if (HERTZ.has(target)) return { value, low: clamp(value * 2 ** (-OCTAVES * down)), high: clamp(value * 2 ** (OCTAVES * up)) };
  const half = (spec.max - spec.min) / 2;
  return { value, low: clamp(value - half * down), high: clamp(value + half * up) };
}

const num = (v: number) => String(Math.round(v * 1e4) / 1e4);

const SIGNALS: Record<LfoNodeShape, string> = { sine: 'sine', tri: 'tri', ramp: 'saw', saw: 'isaw', square: 'square', random: 'rand', drift: 'perlin' };

/** The LFO's sweeps per cycle, or undefined when it runs free in Hz. */
export const sweepsPerCycle = (p: NodeParamValues): number | undefined => (p.lfoSync === 'free' ? undefined : LFO_SYNCS[p.lfoSync ?? '1 bar']);

/** Random shapes exist only as patterns, so they are read once per note like every control superdough cannot move live. */
export const readsPerNote = (lfo: NodeParamValues, node: PatchNode, target: ModTarget): boolean =>
  lfo.lfoMode === 'note' || lfo.lfoShape === 'random' || lfo.lfoShape === 'drift' || !isLive(node, target);

function lfoMod(lfo: PatchNode, node: PatchNode, target: ModTarget): Pick<WiredMod, 'live' | 'signal'> | undefined {
  const p = lfo.params;
  const depth = Math.min(1, Math.max(0, p.lfoDepth ?? 0.5));
  if (depth < 0.001) return undefined;
  const { value, low, high } = modRange(node, target, depth, depth);
  if (high - low < 1e-6) return undefined;
  const shape = p.lfoShape ?? 'sine';
  const phase = p.lfoPhase ?? 0;
  const sync = sweepsPerCycle(p);
  const rate = Math.max(0.01, p.lfoRate ?? 1);
  const control = liveControl(node, target);

  if (readsPerNote(p, node, target)) {
    const speed = sync === undefined ? `.cpm(${num(rate * 60)})` : sync === 1 ? '' : `.fast(${num(sync)})`;
    // One random value per sweep, not a new one for every note
    const stepped = shape === 'random' ? '.segment(1)' : '';
    const shifted = phase > 0.001 ? `.early(${num(phase)})` : '';
    // Strudel's square starts low, superdough's and the drawn one high
    const range = shape === 'square' ? `${num(high)}, ${num(low)}` : `${num(low)}, ${num(high)}`;
    const signal = `${SIGNALS[shape]}${stepped}${shifted}${speed}.range(${range})`;
    if (target === 'pan') return { live: `.pan(${signal})` };
    if (target === 'volume') return { live: `.mul(velocity(${signal}))` };
    return { signal };
  }

  const parts = [`control: '${control!.name}'`, sync === undefined ? `rate: ${num(rate)}` : `sync: ${num(sync)}`];
  if (shape !== 'tri') parts.push(`shape: '${shape}'`);
  // Skew bends the triangle and sets the pulse width; the other shapes have none
  if ((shape === 'tri' || shape === 'square') && Math.abs((p.lfoSkew ?? 0.5) - 0.5) > 0.005) parts.push(`skew: ${num(p.lfoSkew!)}`);
  parts.push(control!.relative ? `depth: ${num((high - low) / value)}` : `depthabs: ${num((high - low) * (control!.scale ?? 1))}`);
  const offset = (low - value) / (high - low);
  if (Math.abs(offset + 0.5) > 0.0005) parts.push(`dcoffset: ${num(offset)}`);
  if (phase > 0.001) parts.push(`phaseoffset: ${num(phase)}`);
  if (p.lfoRetrig) parts.push('retrig: 1');
  return { live: `${target === 'pan' ? '.keep(pan(0.5))' : ''}.lfo({ ${parts.join(', ')} })` };
}

function envMod(env: PatchNode, node: PatchNode, target: ModTarget): Pick<WiredMod, 'live' | 'signal'> | undefined {
  const p = env.params;
  const control = liveControl(node, target);
  const amount = Math.min(1, Math.max(-1, p.envAmount ?? 0.5));
  if (!control || Math.abs(amount) < 0.001) return undefined;
  const { value, low, high } = modRange(node, target, Math.max(0, -amount), Math.max(0, amount));
  // The fader is the top of a volume envelope too, so it can only pull down
  const reach = amount < 0 ? low - value : high - value;
  if (Math.abs(reach) < 1e-6) return undefined;
  const depth = control.relative ? `depth: ${num(reach / value)}` : `depthabs: ${num(reach * (control.scale ?? 1))}`;
  const adsr = `attack: ${num(p.envAttack ?? 0.05)}, decay: ${num(p.envDecay ?? 0.3)}, sustain: ${num(p.envSustain ?? 0)}, release: ${num(p.envRelease ?? 0.1)}`;
  return { live: `${target === 'pan' ? '.keep(pan(0.5))' : ''}.env({ control: '${control.name}', ${adsr}, ${depth} })` };
}

/** The Patch with its LFO and Mod Envelope modules taken out and what they do written onto the modules they move. */
export function wireModulators<T extends Pick<Track, 'nodes' | 'edges'>>(track: T): T {
  const sources = new Map(track.nodes.filter(isModulator).map((n) => [n.id, n]));
  if (sources.size === 0) return track;
  const wired = new Map<string, Record<string, WiredMod>>();
  for (const edge of track.edges) {
    const source = sources.get(edge.source);
    const node = track.nodes.find((n) => n.id === edge.target);
    if (!source || source.bypassed || !node || isModulator(node)) continue;
    const target = targetOf(node, source.type, edge.param);
    if (!target) continue;
    const mod = source.type === 'lfo' ? lfoMod(source, node, target) : envMod(source, node, target);
    if (!mod) continue;
    const mods = wired.get(node.id) ?? {};
    const other = mods[target];
    mods[target] = {
      // Never read: `live` or `signal` takes their place
      ...{ shape: 'sine', rate: 1, min: 0, max: 0 },
      // Two modulators on one knob: live ones add up, of signals the last one counts
      live: [other?.live, mod.live].filter(Boolean).join('') || undefined,
      signal: mod.signal ?? other?.signal,
    };
    wired.set(node.id, mods);
  }
  return {
    ...track,
    nodes: track.nodes
      .filter((n) => !sources.has(n.id))
      .map((n) => (wired.has(n.id) ? { ...n, params: { ...n.params, mods: { ...n.params.mods, ...wired.get(n.id) } } } : n)),
    edges: track.edges.filter((e) => !sources.has(e.source) && !sources.has(e.target)),
  };
}

/** The calls that move this module's controls while a note sounds. */
export const liveCalls = (node: PatchNode): string => Object.values((node.params.mods ?? {}) as Record<string, WiredMod>).map((m) => m.live ?? '').join('');
