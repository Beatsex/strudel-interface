import { nodeParamKey } from '../engine/liveParams';
import type { PatchEdge, PatchNode, Track } from '../types/project';

export type CompileMode = 'clean' | 'runtime';

export interface GraphCompileResult {
  expression: string;
  warnings: string[];
  hasCycle: boolean;
  /** Superdough controls (e.g. `lpf`, `room`, `gain`) already set by the patch on the way to Track Out. */
  controls: string[];
}

/**
 * Per-event superdough controls. Each one is applied once per event in a fixed signal-chain order,
 * so setting it twice in a chain overwrites the earlier value instead of adding a second stage.
 */
const SUPERDOUGH_CONTROLS = new Set([
  'lpf', 'lpq', 'lpenv', 'hpf', 'hpq', 'hpenv', 'bpf', 'bpq', 'bpenv', 'cutoff', 'resonance',
  'hcutoff', 'hresonance', 'bandf', 'bandq', 'vowel', 'ftype',
  'attack', 'decay', 'sustain', 'release',
  'delay', 'delaytime', 'delayfeedback', 'room', 'roomsize', 'size',
  'distort', 'dist', 'crush', 'coarse', 'shape', 'phaser', 'tremolo', 'compressor',
  'gain', 'velocity', 'postgain', 'pan',
]);

/** Find superdough controls set by literal `.name(` calls in user-written Strudel code. */
export function controlsInCode(code: string): string[] {
  const found = new Set<string>();
  for (const match of code.matchAll(/\.([A-Za-z_$][\w$]*)\s*\(/g)) {
    if (SUPERDOUGH_CONTROLS.has(match[1])) found.add(match[1]);
  }
  return [...found];
}

/** Controls a module sets itself, mirroring what `applyNodeTransform` emits. */
function nodeControls(node: PatchNode): string[] {
  if (node.bypassed) return [];
  const p = node.params;
  switch (node.type) {
    case 'filter': {
      const ft = p.filterType ?? 'lpf';
      const qFn = ft === 'hpf' ? 'hpq' : ft === 'bpf' ? 'bpq' : 'lpq';
      const out = [ft, qFn];
      if (Math.abs(p.envDepth ?? 0) > 0.05 && ft === 'lpf') out.push('lpenv');
      return out;
    }
    case 'envelope':
      return ['attack', 'decay', 'sustain', 'release'];
    case 'delay':
      return (p.amount ?? 0.35) > 0.001 ? ['delay', 'delaytime', 'delayfeedback'] : [];
    case 'reverb':
      return (p.amount ?? 0.3) > 0.001 ? ['room', 'roomsize'] : [];
    case 'drive': {
      const out: string[] = [];
      if ((p.distort ?? 0) > 0.01) out.push('distort');
      if ((p.crush ?? 0) >= 1) out.push('crush');
      if ((p.phaser ?? 0) > 0.05) out.push('phaser');
      return out;
    }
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

function paramExpr(
  nodeId: string,
  paramName: string,
  value: number,
  mode: CompileMode,
): string {
  const clean = fmtNum(value);
  if (mode === 'runtime') {
    return `uiParam("${escapeStr(nodeParamKey(nodeId, paramName))}", ${clean})`;
  }
  return clean;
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
      if (detune > 0.001) {
        out += `.detune(${paramExpr(node.id, 'detune', detune, mode)})`;
      }
      if (fm > 0.001) {
        out += `.fm(${paramExpr(node.id, 'fm', fm, mode)}).fmh(${paramExpr(node.id, 'fmh', fmh, mode)})`;
      }
      return out;
    }

    case 'rawCode': {
      const code = p.code?.trim();
      return code ? `(${code})` : 'silence';
    }

    case 'stack': {
      if (upstreamExprs.length === 0) return 'silence';
      if (upstreamExprs.length === 1) return upstreamExprs[0];
      return `stack(${upstreamExprs.join(', ')})`;
    }

    case 'speed': {
      const fn = p.speedMode === 'slow' ? 'slow' : 'fast';
      const factor = Math.max(0.125, p.factor ?? 1);
      if (Math.abs(factor - 1) < 0.001 && mode === 'clean') {
        return upstream;
      }
      return `${upstream}.${fn}(${paramExpr(node.id, 'factor', factor, mode)})`;
    }

    case 'euclid': {
      const pulses = Math.max(1, Math.round(p.pulses ?? 3));
      const steps = Math.max(pulses, Math.round(p.steps ?? 8));
      const rot = Math.round(p.rotation ?? 0);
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
      if (transpose !== 0) {
        out += `.transpose(${paramExpr(node.id, 'transpose', transpose, mode)})`;
      }
      return out;
    }

    case 'groove': {
      let out = upstream;
      if (p.reverse) out += '.rev()';
      if (p.palindrome) out += '.palindrome()';
      if (p.juxRev) out += '.jux(rev)';
      const degrade = p.degrade ?? 0;
      if (degrade > 0.001) {
        out += `.degradeBy(${paramExpr(node.id, 'degrade', degrade, mode)})`;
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
      let out = `${upstream}.${ft}(${paramExpr(node.id, 'cutoff', cutoff, mode)})`;
      if (res > 0.05 || mode === 'runtime') {
        out += `.${qFn}(${paramExpr(node.id, 'resonance', res, mode)})`;
      }
      if (Math.abs(envDepth) > 0.05 && ft === 'lpf') {
        out += `.lpenv(${paramExpr(node.id, 'envDepth', envDepth, mode)})`;
      }
      return out;
    }

    case 'envelope': {
      const attack = Math.max(0.001, p.attack ?? 0.01);
      const decay = Math.max(0.01, p.decay ?? 0.2);
      const sustain = Math.max(0, Math.min(1, p.sustain ?? 0.5));
      const release = Math.max(0.01, p.release ?? 0.2);
      return `${upstream}.attack(${paramExpr(node.id, 'attack', attack, mode)}).decay(${paramExpr(node.id, 'decay', decay, mode)}).sustain(${paramExpr(node.id, 'sustain', sustain, mode)}).release(${paramExpr(node.id, 'release', release, mode)})`;
    }

    case 'delay': {
      const amount = Math.max(0, p.amount ?? 0.35);
      const time = Math.max(0.02, p.time ?? 0.25);
      const feedback = Math.max(0, Math.min(0.92, p.feedback ?? 0.45));
      if (amount <= 0.001 && mode === 'clean') return upstream;
      return `${upstream}.delay(${paramExpr(node.id, 'amount', amount, mode)}).delaytime(${paramExpr(node.id, 'time', time, mode)}).delayfeedback(${paramExpr(node.id, 'feedback', feedback, mode)})`;
    }

    case 'reverb': {
      const amount = Math.max(0, p.amount ?? 0.3);
      const size = Math.max(0.1, p.size ?? 2.5);
      if (amount <= 0.001 && mode === 'clean') return upstream;
      return `${upstream}.room(${paramExpr(node.id, 'amount', amount, mode)}).roomsize(${paramExpr(node.id, 'size', size, mode)})`;
    }

    case 'drive': {
      let out = upstream;
      const distort = p.distort ?? 0;
      const crush = p.crush ?? 0;
      const phaser = p.phaser ?? 0;
      if (distort > 0.01) {
        out += `.distort(${paramExpr(node.id, 'distort', distort, mode)})`;
      }
      if (crush >= 1) {
        out += `.crush(${paramExpr(node.id, 'crush', crush, mode)})`;
      }
      if (phaser > 0.05) {
        out += `.phaser(${paramExpr(node.id, 'phaser', phaser, mode)})`;
      }
      return out;
    }

    case 'trackOut': {
      if (upstreamExprs.length === 0) return 'silence';
      if (upstreamExprs.length === 1) return upstreamExprs[0];
      return `stack(${upstreamExprs.join(', ')})`;
    }
  }
}

export interface GraphSourceReplacement {
  kind: 'drums' | 'melodic';
  mini: string;
}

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
): GraphCompileResult {
  const warnings: string[] = [];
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
    return { expression: 'silence', warnings, hasCycle: false, controls: [] };
  }

  // Inherit primary source voice/bank when a Grid Clip replaces the source layer
  const buildSourceReplacementExpr = (): string => {
    if (!sourceReplacement || !sourceReplacement.mini.trim()) return 'silence';
    const mini = escapeStr(sourceReplacement.mini.trim());
    if (sourceReplacement.kind === 'drums') {
      const primaryDrum = track.nodes.find((n) => n.type === 'drumPattern');
      const bank = primaryDrum?.params.bank?.trim();
      const base = `s("${mini}")`;
      return bank ? `${base}.bank('${escapeStr(bank)}')` : base;
    }
    const primaryNote = track.nodes.find((n) => n.type === 'notePattern');
    const hasSynthVoice = track.nodes.some((n) => n.type === 'synthVoice' && !n.bypassed);
    const synth = primaryNote?.params.synth?.trim();
    const base = `note("${mini}")`;
    if (hasSynthVoice) return base;
    return synth && synth !== 'none' ? `${base}.s('${escapeStr(synth)}')` : `${base}.s('sawtooth')`;
  };

  const sourceSubtreeMemo = new Map<string, boolean>();
  const isPureSourceSubtree = (nodeId: string, seen = new Set<string>()): boolean => {
    if (sourceSubtreeMemo.has(nodeId)) return sourceSubtreeMemo.get(nodeId)!;
    if (seen.has(nodeId)) return false;
    const node = nodeMap.get(nodeId);
    if (!node) return false;
    let res = false;
    if (node.type === 'notePattern' || node.type === 'drumPattern' || node.type === 'rawCode') {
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

  const visit = (nodeId: string): string => {
    if (memo.has(nodeId)) return memo.get(nodeId)!;
    if (visiting.has(nodeId)) {
      hasCycle = true;
      warnings.push(`Cycle detected in track "${track.name}" graph.`);
      return 'silence';
    }

    const node = nodeMap.get(nodeId);
    if (!node) return 'silence';

    if (sourceReplacement && isPureSourceSubtree(nodeId)) {
      const replaced = buildSourceReplacementExpr();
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

    let overrideForNode: string | undefined;
    if (
      patternOverride !== undefined &&
      !overrideApplied &&
      (node.type === 'notePattern' || node.type === 'drumPattern')
    ) {
      overrideForNode = patternOverride;
      overrideApplied = true;
    }

    const expr = applyNodeTransform(node, upstreamExprs, mode, overrideForNode);

    const upstreamControls = new Set<string>();
    for (const edge of sortedEdges) {
      for (const c of controlsMemo.get(edge.source) ?? []) upstreamControls.add(c);
    }
    const own = nodeControls(node);
    const overwritten = own.filter((c) => upstreamControls.has(c));
    if (overwritten.length > 0) {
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

  const expression = visit(outNode.id);

  if (hasCycle) {
    return { expression: 'silence', warnings, hasCycle: true, controls: [] };
  }

  if (expression === 'silence' && track.nodes.length > 1 && !sourceReplacement) {
    warnings.push(`Track "${track.name}" has nothing wired into Track Out.`);
  }

  return { expression, warnings, hasCycle: false, controls: [...(controlsMemo.get(outNode.id) ?? [])] };
}
