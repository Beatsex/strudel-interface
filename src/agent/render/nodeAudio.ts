/**
 * Renders a Project to WAV in plain Node: `node-web-audio-api` stands in for WebAudio, and the app's own
 * compiler and `renderWav` do the rest. Everything that fakes a browser lives in this file.
 */
import { isTrackAudible, masterOf, type ProjectDocument } from '../../types/project';
import { DEFAULT_ALIAS_BANK, DEFAULT_SAMPLE_PACKS } from '../../engine/samplePacks';

type Loose = any; // eslint-disable-line @typescript-eslint/no-explicit-any -- Strudel ships without types for most of this

let ready: Promise<Loose> | undefined;

/** Install the WebAudio classes and the DOM stand-ins Strudel touches while it loads. */
async function installGlobals(): Promise<void> {
  const g = globalThis as Loose;
  const nwa: Loose = await import('node-web-audio-api');
  for (const [k, v] of Object.entries(nwa)) if (k !== 'default') g[k] = v;
  g.window ??= globalThis;
  // superdough closes the previous context when it sets a new one; offline contexts have no close()
  g.OfflineAudioContext.prototype.close ??= async () => {};
  // superdough's cleanup disconnects some nodes twice, which this library throws on, taking the process down
  const disconnect = g.AudioNode.prototype.disconnect;
  g.AudioNode.prototype.disconnect = function (...args: unknown[]) {
    try {
      disconnect.apply(this, args);
    } catch (err) {
      if (!/unconnected/i.test(String(err))) throw err;
    }
  };
  g.addEventListener ??= () => {};
  g.removeEventListener ??= () => {};
  g.dispatchEvent ??= () => true;
  // A do-nothing stand-in for every DOM object Strudel reaches for at load time
  const stub: Loose = new Proxy(function () {}, {
    get: (_t, k) => (k === Symbol.toPrimitive ? () => '' : stub),
    apply: () => stub,
    construct: () => stub,
  });
  g.document ??= stub;
}

interface Engine {
  core: Loose;
  transpiler: Loose;
  superdough: Loose;
  warnings: string[];
}

/** Load Strudel and the sound sources once per process. */
function engine(): Promise<Engine> {
  ready ??= (async () => {
    await installGlobals();
    const core: Loose = await import('@strudel/core');
    const mini = await import('@strudel/mini');
    const tonal = await import('@strudel/tonal');
    const webaudio: Loose = await import('@strudel/webaudio');
    const { transpiler }: Loose = await import('@strudel/transpiler');
    const superdough: Loose = await import('superdough');
    await core.evalScope(core, mini, tonal, webaudio, {
      // The slider helpers the compiled code calls, fixed at their defaults
      uiParam: (_k: string, f = 0) => f,
      uiGain: (_t: string, f = 0.8) => f,
      uiPan: (_t: string, f = 0.5) => f,
    });
    superdough.registerSynthSounds();
    superdough.registerZZFXSounds();
    const warnings: string[] = [];
    const loaded = await Promise.allSettled(DEFAULT_SAMPLE_PACKS.map((url) => superdough.samples(url)));
    // Aliases only reach sounds that are already registered
    loaded.push(...(await Promise.allSettled([superdough.aliasBank(DEFAULT_ALIAS_BANK)])));
    if (loaded.some((r) => r.status === 'rejected')) warnings.push('Some sample packs could not be loaded; drum and sample sounds may be missing.');
    return { core, transpiler, superdough, warnings };
  })();
  return ready;
}

export interface RenderedWav {
  wav: Uint8Array;
  /** Problems that did not stop the render, such as sample packs that did not load. */
  warnings: string[];
  seconds: number;
}

/**
 * The Project with muted (or not soloed) Tracks at gain 0, as the app plays it. They stay in, because a
 * silent Track still ducks the ones it is sidechained to.
 */
export function asHeard(project: ProjectDocument): ProjectDocument {
  return {
    ...project,
    tracks: project.tracks.map((t) => (isTrackAudible(project.tracks, t) ? t : { ...t, mixer: { ...t.mixer, gain: 0 } })),
  };
}

/** Render the Project's loop to a WAV; `trackIds` renders just those tracks (each on its own, for stems). */
export async function renderProjectWav(project: ProjectDocument, opts: { trackIds?: string[] } = {}): Promise<RenderedWav> {
  const { core, transpiler, superdough, warnings } = await engine();
  const { compileProject } = await import('../../compiler/compileProject');
  const { stripAnalyzers } = await import('../../engine/stripAnalyzers');
  const { renderWav } = await import('../../engine/renderWav');

  const source: ProjectDocument = opts.trackIds
    ? {
        ...project,
        // A stem ignores mute and solo: it is that track alone
        tracks: project.tracks
          .filter((t) => opts.trackIds!.includes(t.id))
          .map((t) => ({ ...t, mixer: { ...t.mixer, muted: false, solo: false } })),
      }
    : asHeard(project);
  const compiled = compileProject(source);
  const instance = core.repl({ transpiler, getTime: () => 0, onSchedule: () => {} });
  const pattern = await instance.evaluate(stripAnalyzers(compiled.runtimeCode), false, true);
  const cps = project.bpm / (60 * project.beatsPerCycle);

  // superdough logs one deprecation notice per note, thousands in a render, none of them actionable here
  const log = console.log;
  console.log = (...parts: unknown[]) => {
    if (!String(parts[0]).includes('Deprecation warning')) log(...parts);
  };
  let blob: Blob;
  try {
    // renderWav reuses the live controller's class, so make one on a throwaway context first
    superdough.setAudioContext(new (globalThis as Loose).OfflineAudioContext(2, 48000, 48000));
    await superdough.initAudio({});
    blob = await renderWav({ pattern, cps, cycles: compiled.loopLength, master: masterOf(project) });
  } finally {
    console.log = log;
  }
  return { wav: new Uint8Array(await blob.arrayBuffer()), warnings: [...warnings], seconds: compiled.loopLength / cps };
}
