import { DEFAULT_MASTER, type MasterSettings } from '../types/project';
import { playableSounds } from './bankFallback';
import { LOOKAHEAD_SECONDS } from './limiterProcessor.js';
import { MasterChain } from './masterChain';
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
  master?: MasterSettings;
  /** Extra seconds after the last cycle so reverb and delay tails ring out. */
  tailSeconds?: number;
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
  master = DEFAULT_MASTER,
  tailSeconds = 2,
}: RenderWavOptions): Promise<Blob> {
  const liveController = getSuperdoughAudioController() as object;
  const Controller = liveController.constructor as new (ctx: BaseAudioContext) => unknown;

  const seconds = cycles / cps;
  // superdough starts pitch-shifted notes 40 ms early and drops any that would fall before 0; cut off again below
  const lead = Math.round(0.05 * sampleRate);
  // The limiter holds the sound back this long
  const skip = lead + Math.round(LOOKAHEAD_SECONDS * sampleRate) - 1;
  const offline = new OfflineAudioContext(2, skip + Math.ceil((seconds + tailSeconds) * sampleRate), sampleRate);

  // superdough closes the context it replaces, but most browsers cannot close an offline one that has not finished
  if (!(offline as { close?: unknown }).close) Object.assign(offline, { close: () => {} });
  setAudioContext(offline as unknown as AudioContext);
  setSuperdoughAudioController(new Controller(offline));
  try {
    await initAudio({ multiChannelOrbits });
    const chain = await MasterChain.create(offline);
    chain.update(master, false);
    chain.attach((getSuperdoughAudioController() as { output: Parameters<MasterChain['attach']>[0] }).output);

    // Ascending onset order matters for stateful controls such as `cut`
    const haps = pattern
      .queryArc(0, cycles, { _cps: cps })
      .filter((hap) => hap.hasOnset())
      .sort((a, b) => a.whole!.begin.valueOf() - b.whole!.begin.valueOf());

    for (const hap of haps) {
      hap.ensureObjectValue?.();
      const t = hap.whole!.begin.valueOf() / cps;
      try {
        await superdough(playableSounds(hap.value), t + lead / sampleRate, hap.duration.valueOf() / cps, cps, t);
      } catch (err) {
        console.warn('[renderWav] skipped event', err);
      }
    }

    await reverbsReady(getSuperdoughAudioController());
    const buffer = await offline.startRendering();
    return new Blob([encodeWav({ numberOfChannels: buffer.numberOfChannels, sampleRate, length: buffer.length - skip, getChannelData: (c) => buffer.getChannelData(c).subarray(skip) })], { type: 'audio/wav' });
  } finally {
    // A fresh live context and mixer are created lazily on the next play
    setAudioContext(null);
    setSuperdoughAudioController(null);
    resetGlobalEffects();
  }
}

/**
 * superdough computes each reverb's impulse response in the background. Live playback catches up, but an
 * offline render that starts first comes out dry, so wait for them (5 s at most).
 */
async function reverbsReady(controller: unknown): Promise<void> {
  const orbits = Object.values((controller as { nodes?: Record<string, { reverbNode?: { buffer: unknown } }> }).nodes ?? {});
  for (let i = 0; i < 100 && orbits.some((o) => o.reverbNode && !o.reverbNode.buffer); i++) {
    await new Promise((resolve) => setTimeout(resolve, 50));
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
