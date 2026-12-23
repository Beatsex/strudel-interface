import {
  getSuperdoughAudioController,
  initAudio,
  resetGlobalEffects,
  setAudioContext,
  setSuperdoughAudioController,
  superdough,
} from 'superdough';

interface RenderHap {
  whole?: { begin: { valueOf(): number } };
  duration: { valueOf(): number };
  value: Record<string, unknown>;
  hasOnset: () => boolean;
  ensureObjectValue?: () => void;
}

interface RenderablePattern {
  queryArc: (begin: number, end: number, state?: Record<string, unknown>) => RenderHap[];
}

export interface RenderWavOptions {
  pattern: RenderablePattern;
  cps: number;
  cycles: number;
  sampleRate?: number;
  multiChannelOrbits?: boolean;
  /** Extra seconds after the last cycle so reverb and delay tails ring out. */
  tailSeconds?: number;
}

/** The parts of superdough's mixer the export touches. */
interface Controller {
  nodes: Record<string, { output: { gain: AudioParam } }>;
  duck: (targets: unknown, t: number, onset?: number | number[], attack?: number | number[], depth?: number | number[]) => void;
}

interface DuckHit {
  t: number;
  onset: number;
  attack: number;
  depth: number;
}

type DuckParam = Pick<AudioParam, 'setValueAtTime' | 'exponentialRampToValueAtTime'>;

/** superdough starts ducking this long before the hit, so the drop does not click. */
const DUCK_LEAD = 0.01;

/**
 * Write one orbit's ducking as plain automation, with the same curve superdough uses live: a drop that ends
 * `onset` after the hit, then an exponential rise back to 1 that a following hit cuts short.
 */
export function scheduleDucks(gain: DuckParam, hits: DuckHit[]): void {
  const sorted = [...hits].sort((a, b) => a.t - b.t);
  let value = 1;
  sorted.forEach((hit, i) => {
    const start = Math.max(0, hit.t - DUCK_LEAD);
    const low = Math.min(Math.max(1 - Math.sqrt(hit.depth), 0.01), value);
    const bottom = hit.t + hit.onset;
    const end = bottom + hit.attack;
    const next = i + 1 < sorted.length ? Math.max(0, sorted[i + 1].t - DUCK_LEAD) : Infinity;
    if (next <= start) return; // the same hit again, or a second track ducking at the same moment
    if (bottom > start) {
      gain.setValueAtTime(value, start);
      if (next < bottom) {
        value *= (low / value) ** ((next - start) / (bottom - start));
        gain.exponentialRampToValueAtTime(value, next);
        return;
      }
      gain.exponentialRampToValueAtTime(low, bottom);
    } else gain.setValueAtTime(low, bottom);
    value = next < end ? low ** (1 - (next - bottom) / hit.attack) : 1;
    gain.exponentialRampToValueAtTime(value, Math.min(next, end));
  });
}

/**
 * Collect ducking instead of letting superdough time it: it waits for a timer in the audio clock, which
 * throws for a hit at time 0 and fires late or not at all when rendering faster than real time.
 * Returns the function that writes it all, once every event has created its orbit.
 */
function collectDucks(controller: Controller): () => void {
  const hits = new Map<string, DuckHit[]>();
  const at = (v: number | number[] | undefined, i: number, fallback: number) => {
    const list = [v ?? fallback].flat();
    return Number(list[i] ?? list[0]);
  };
  controller.duck = (targets, t, onset, attack, depth) => {
    [targets].flat().forEach((target, i) => {
      const list = hits.get(String(target)) ?? [];
      list.push({ t, onset: at(onset, i, 0), attack: Math.max(at(attack, i, 0.1), 0.002), depth: at(depth, i, 1) });
      hits.set(String(target), list);
    });
  };
  return () => {
    for (const [target, list] of hits) {
      const orbit = controller.nodes[target];
      if (orbit) scheduleDucks(orbit.output.gain, list);
    }
  };
}

/**
 * Render a pattern offline into a WAV blob.
 *
 * We do this ourselves instead of calling `renderPatternAudio` from `@strudel/webaudio` 1.4.0:
 * that function builds its orbit mixer from `superdough/superdoughoutput.mjs`, a second copy of
 * superdough's helpers that still points at the live AudioContext, so every reverb/delay send
 * failed with "cannot connect to an AudioNode belonging to a different audio context".
 * Reusing the live controller's own class keeps the whole graph on the offline context.
 *
 * superdough closes the previous AudioContext whenever a new one is set, so afterwards the live
 * context is gone: callers must run `initAudio()` again before playing.
 */
export async function renderWav({
  pattern,
  cps,
  cycles,
  sampleRate = 48000,
  multiChannelOrbits = false,
  tailSeconds = 2,
}: RenderWavOptions): Promise<Blob> {
  const liveController = getSuperdoughAudioController() as object;
  const ControllerClass = liveController.constructor as new (ctx: BaseAudioContext) => Controller;

  const seconds = cycles / cps;
  const offline = new OfflineAudioContext(2, Math.ceil((seconds + tailSeconds) * sampleRate), sampleRate);

  setAudioContext(offline as unknown as AudioContext);
  const controller = new ControllerClass(offline);
  const writeDucks = collectDucks(controller);
  setSuperdoughAudioController(controller);
  try {
    await initAudio({ multiChannelOrbits });

    // Ascending onset order matters for stateful controls such as `cut`
    const haps = pattern
      .queryArc(0, cycles, { _cps: cps })
      .filter((hap) => hap.hasOnset())
      .sort((a, b) => a.whole!.begin.valueOf() - b.whole!.begin.valueOf());

    for (const hap of haps) {
      hap.ensureObjectValue?.();
      const t = hap.whole!.begin.valueOf() / cps;
      try {
        await superdough(hap.value, t, hap.duration.valueOf() / cps, cps, t);
      } catch (err) {
        console.warn('[renderWav] skipped event', err);
      }
    }

    writeDucks();
    const buffer = await offline.startRendering();
    return new Blob([encodeWav(buffer)], { type: 'audio/wav' });
  } finally {
    // A fresh live context and mixer are created lazily on the next play
    setAudioContext(null);
    setSuperdoughAudioController(null);
    resetGlobalEffects();
  }
}

/** 16-bit PCM WAV encoder. */
export function encodeWav(buffer: { numberOfChannels: number; sampleRate: number; length: number; getChannelData: (c: number) => Float32Array }): ArrayBuffer {
  const channels = buffer.numberOfChannels;
  const frames = buffer.length;
  const bytesPerSample = 2;
  const dataSize = frames * channels * bytesPerSample;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);
  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * bytesPerSample, true);
  view.setUint16(32, channels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const data = Array.from({ length: channels }, (_, c) => buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < channels; c++) {
      const s = Math.max(-1, Math.min(1, data[c][i]));
      view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      offset += 2;
    }
  }
  return out;
}
