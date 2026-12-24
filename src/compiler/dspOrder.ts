/**
 * Superdough applies every per-event effect in one fixed order, whatever order the method calls are
 * written in (verified against superdough.mjs): source/ADSR, stretch, transient, gain, lpf, hpf, bpf, vowel, coarse, crush,
 * shape, distort, tremolo, compressor, pan, phaser, postgain, then the delay/reverb sends and DJ filter of the orbit.
 * The compiler writes chains in that order so the code reads the way it sounds.
 */
const DSP_GROUPS: string[][] = [
  ['adsr', 'attack', 'att', 'decay', 'dec', 'sustain', 'sus', 'release', 'rel'],
  ['stretch'],
  ['transient'],
  ['gain', 'velocity'],
  ['lpf', 'cutoff', 'lp', 'lpq', 'resonance', 'lpenv', 'lpe', 'lpattack', 'lpa', 'lpdecay', 'lpd', 'lpsustain', 'lps', 'lprelease', 'lpr', 'ftype', 'lprate', 'lpsync', 'lpdepth', 'lpshape', 'lpskew', 'fanchor', 'drive'],
  ['hpf', 'hcutoff', 'hp', 'hpq', 'hresonance', 'hpenv', 'hpe', 'hpattack', 'hpa', 'hpdecay', 'hpd', 'hpsustain', 'hps', 'hprelease', 'hpr', 'hpsync', 'hpdepth', 'hpshape'],
  ['bpf', 'bandf', 'bp', 'bpq', 'bandq', 'bpenv', 'bpe', 'bpattack', 'bpa', 'bpdecay', 'bpd', 'bpsustain', 'bps', 'bprelease', 'bpr', 'bpsync', 'bpdepth', 'bpshape'],
  ['vowel'],
  ['coarse'],
  ['crush'],
  ['shape', 'shapevol'],
  ['distort', 'dist', 'distortvol', 'distorttype'],
  ['tremolo', 'tremolosync', 'tremolodepth', 'tremoloskew', 'tremolophase', 'tremoloshape'],
  ['compressor', 'compressorRatio', 'compressorKnee', 'compressorAttack', 'compressorRelease'],
  ['pan'],
  ['phaser', 'phaserrate', 'phaserdepth', 'phasercenter', 'phasersweep'],
  ['postgain'],
  ['delay', 'delaytime', 'delayfeedback', 'delaysync'],
  ['room', 'roomsize', 'rsize', 'size', 'sz', 'roomfade', 'roomlp', 'roomdim', 'ir', 'irspeed', 'irbegin', 'dry'],
  ['djf'],
  ['orbit'],
  ['duckorbit', 'duckdepth', 'duckattack', 'duckonset'],
];

const RANK = new Map<string, number>();
DSP_GROUPS.forEach((names, i) => names.forEach((n) => RANK.set(n, i)));

/** Position of a control in superdough's signal chain, or undefined when it is not a fixed-order effect. */
export function dspRank(name: string): number | undefined {
  return RANK.get(name);
}

interface Call {
  name: string;
  text: string;
}

/** Split `base.a(1).b(2)` at its top-level method calls; null when quotes or brackets do not balance. */
function splitChain(expr: string): { base: string; calls: Call[] } | null {
  const starts: number[] = [];
  let depth = 0;
  let quote: string | null = null;
  for (let i = 0; i < expr.length; i++) {
    const c = expr[i];
    if (quote) {
      if (c === '\\') i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') quote = c;
    else if (c === '(' || c === '[' || c === '{') depth++;
    else if (c === ')' || c === ']' || c === '}') {
      depth--;
      if (depth < 0) return null;
    } else if (c === '.' && depth === 0 && /^[A-Za-z_$][\w$]*\(/.test(expr.slice(i + 1, i + 40))) {
      starts.push(i);
    }
  }
  if (depth !== 0 || quote) return null;
  const base = expr.slice(0, starts[0] ?? expr.length);
  const calls = starts.map((s, k) => {
    const text = expr.slice(s, starts[k + 1] ?? expr.length);
    return { name: /^\.([A-Za-z_$][\w$]*)/.exec(text)![1], text };
  });
  return { base, calls };
}

/**
 * Put each run of consecutive fixed-order effect calls into superdough's order. Calls that are not
 * such effects (`.euclid()`, `.fast()`, `.s()`, …) stay where they are and split the chain into runs.
 * Equal-rank calls keep their order, so a later `.lpf()` still overwrites an earlier one.
 */
export function orderDspChain(expr: string): string {
  const parts = splitChain(expr);
  if (!parts || parts.calls.length < 2) return expr;
  const out: Call[] = [];
  let run: Call[] = [];
  const flush = () => {
    out.push(...run.map((c, i) => ({ c, i })).sort((a, b) => RANK.get(a.c.name)! - RANK.get(b.c.name)! || a.i - b.i).map((x) => x.c));
    run = [];
  };
  for (const call of parts.calls) {
    if (RANK.has(call.name)) run.push(call);
    else {
      flush();
      out.push(call);
    }
  }
  flush();
  return parts.base + out.map((c) => c.text).join('');
}
