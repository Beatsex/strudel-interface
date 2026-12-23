/**
 * Remove every `.analyze(...)` call from compiled code. Analyser taps belong to the live
 * AudioContext and cannot connect to an offline one, so WAV export renders without them.
 */
export function stripAnalyzers(code: string): string {
  return code.replace(/\.analyze\((?:"(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\)/g, '');
}

/** Left and right analysers on one bus: the master output or a track's orbit. */
export interface StereoTap {
  left: AnalyserNode;
  right: AnalyserNode;
  sampleRate: number;
  /** The node it listens to; superdough replaces it when it resets its global effects. */
  source: AudioNode;
  dispose: () => void;
}

/** 85 ms at 48 kHz, so a slow frame does not make the meters miss a peak. */
export const METER_FFT_SIZE = 4096;

/** source -> ChannelSplitter(2) -> one AnalyserNode per side. Reads only; nothing is routed on to the output. */
export function createStereoTap(ctx: BaseAudioContext, source: AudioNode): StereoTap {
  const splitter = ctx.createChannelSplitter(2);
  const make = () => {
    const a = ctx.createAnalyser();
    a.fftSize = METER_FFT_SIZE;
    a.smoothingTimeConstant = 0;
    return a;
  };
  const left = make();
  const right = make();
  source.connect(splitter);
  splitter.connect(left, 0);
  splitter.connect(right, 1);
  return {
    left,
    right,
    sampleRate: ctx.sampleRate,
    source,
    dispose: () => {
      try {
        source.disconnect(splitter);
      } catch {
        // already disconnected by a superdough reset
      }
      splitter.disconnect();
    },
  };
}
