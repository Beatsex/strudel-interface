import { m } from '@strudel/mini';
import { strudelEngine } from './strudelEngine';

interface HydraInstance {
  synth: Record<string, unknown>;
  hush: () => void;
  tick: (dtMs: number) => void;
}

const FPS = 30;
/** Upper edges in Hz of the bands behind `a.fft[0..3]`: bass, low mids, high mids, highs. */
const BANDS = [150, 800, 4000, 14000];

/** Loudest bin of each band as 0..1 (-80 dB to -20 dB). */
export function bandLevels(spectrumDb: ArrayLike<number>, sampleRate: number): number[] {
  const hz = sampleRate / 2 / spectrumDb.length;
  let bin = 1;
  return BANDS.map((edge) => {
    let top = -Infinity;
    for (; bin < spectrumDb.length && bin * hz < edge; bin++) top = Math.max(top, spectrumDb[bin]);
    return Math.min(1, Math.max(0, (top + 80) / 60));
  });
}

let hydra: Promise<{ instance: HydraInstance; canvas: HTMLCanvasElement }> | null = null;

/** One Hydra for the whole session: small canvas, no loop of its own, no microphone and no globals. */
function loadHydra() {
  hydra ??= (async () => {
    // A fixed version: unpkg would otherwise serve whatever was published last
    // A variable keeps the bundler and TypeScript from resolving the URL
    const url = 'https://unpkg.com/hydra-synth@1.4.0/dist/hydra-synth.js';
    await import(/* @vite-ignore */ url);
    const canvas = document.createElement('canvas');
    canvas.width = 640;
    canvas.height = 360;
    canvas.style.cssText = 'width:100%;height:100%;display:block;object-fit:cover';
    const Hydra = (globalThis as unknown as { Hydra: new (options: object) => HydraInstance }).Hydra;
    const instance = new Hydra({ canvas, width: 640, height: 360, detectAudio: false, autoLoop: false, makeGlobal: false });
    const noop = () => {};
    Object.assign(instance.synth, {
      a: { fft: [0, 0, 0, 0], setBins: noop, setSmooth: noop, setCutoff: noop, setScale: noop, show: noop, hide: noop },
      H: (pattern: string) => {
        const pat = m(pattern) as { queryArc: (b: number, e: number) => Array<{ value: unknown }> };
        return () => {
          const now = strudelEngine.nowCycle();
          const value = pat.queryArc(now, now)[0]?.value;
          return typeof value === 'number' ? value : Number(value) || 0;
        };
      },
    });
    return { instance, canvas };
  })();
  hydra.catch(() => (hydra = null)); // offline: try again next time
  return hydra;
}

/**
 * Show a Hydra sketch in `host` until the returned function is called. It runs apart from the music, so a
 * broken sketch only reports to `onError`, and it draws only while shown, at most 30 times a second.
 */
export function showHydra(host: HTMLElement, code: string, onError: (message: string | null) => void): () => void {
  let raf = 0;
  let stopped = false;
  let canvas: HTMLCanvasElement | null = null;
  const report = (err: unknown) => onError(err instanceof Error ? err.message : String(err));

  void (async () => {
    try {
      const loaded = await loadHydra();
      if (stopped) return;
      const { instance } = loaded;
      canvas = loaded.canvas;
      host.appendChild(canvas);
      instance.hush();
      // `with` gives the sketch Hydra's names without putting them on `window`, where they would replace Strudel's
      await (new Function('hydra', `with (hydra) { return (async () => {\n${code}\n})(); }`)(instance.synth) as Promise<void>);
      onError(null);

      let last = performance.now();
      let spectrum = new Float32Array(0);
      const draw = (now: number) => {
        if (stopped) return;
        raf = requestAnimationFrame(draw);
        if (now - last < 1000 / FPS - 2) return;
        const tap = strudelEngine.getMasterTap();
        if (tap) {
          if (spectrum.length !== tap.left.frequencyBinCount) spectrum = new Float32Array(tap.left.frequencyBinCount);
          tap.left.getFloatFrequencyData(spectrum);
          (instance.synth.a as { fft: number[] }).fft = bandLevels(spectrum, tap.sampleRate);
        }
        try {
          instance.tick(now - last);
        } catch (err) {
          cancelAnimationFrame(raf);
          report(err);
        }
        last = now;
      };
      raf = requestAnimationFrame(draw);
    } catch (err) {
      if (!stopped) report(err);
    }
  })();

  return () => {
    stopped = true;
    cancelAnimationFrame(raf);
    if (canvas?.parentElement === host) canvas.remove();
  };
}
