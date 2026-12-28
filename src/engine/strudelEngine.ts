import type { ExportHap } from '../compiler/exportMidi';
import * as strudelCore from '@strudel/core';
import { DEFAULT_ALIAS_BANK, DEFAULT_SAMPLE_PACKS } from './samplePacks';
import { saveFile } from '../platform/saveFile';
import { evalScope, ref, repl, type StrudelHap, type StrudelReplInstance, type StrudelReplState } from '@strudel/core';
import * as strudelDraw from '@strudel/draw';
import * as strudelMini from '@strudel/mini';
import * as strudelTonal from '@strudel/tonal';
import { transpiler } from '@strudel/transpiler';
import * as strudelWebaudio from '@strudel/webaudio';
import {
  aliasBank,
  getAudioContext,
  getSuperdoughAudioController,
  initAudio,
  registerSynthSounds,
  registerZZFXSounds,
  samples,
  setMultiChannelOrbits,
  soundMap,
  superdough,
  webaudioOutput,
} from '@strudel/webaudio';
import type { CodePiece } from '../compiler/compileProject';
import { barQuarters } from '../compiler/timeSignature';
import { DEFAULT_MASTER, type MasterSettings } from '../types/project';
import { MasterChain } from './masterChain';
import { liveParams, mixerKey } from './liveParams';
import { METER_FFT_SIZE, createStereoTap, stripAnalyzers, type StereoTap } from './stripAnalyzers';
import { playableSounds } from './bankFallback';
import { DB_FLOOR, SILENT_LEVEL, nextLevel, toDb, type TrackLevel } from './meterMath';
import { renderWav } from './renderWav';
import { catalogFromSoundMap, type SampleSound } from './sampleCatalog';

export interface EngineTelemetry {
  cycle: number;
  isPlaying: boolean;
  /** Per-track sample peak, linear (1 = 0 dBFS), capped at 2 (+6 dB) like the fader. */
  trackLevels: Record<string, TrackLevel>;
  trackActivity: Record<string, number>;
  masterWave: Float32Array | null;
}

type TelemetryListener = (telemetry: EngineTelemetry) => void;
/** A sound the scheduler has just queued; `begin` and `end` are on the audio clock. */
export interface PlayedNote {
  locations: Array<{ start: number; end: number }>;
  begin: number;
  end: number;
  /** The code the locations point into. */
  source: CodePiece;
}
type NoteListener = (note: PlayedNote) => void;

type StatusListener = (status: {
  isPlaying: boolean;
  samplesLoaded: boolean;
  evalError: string | null;
  isExporting: boolean;
}) => void;

/** The master's place among the Track levels. */
export const MASTER_ID = 'master';

/** Longest the first Play waits for the default sample manifests. */
const SAMPLE_WAIT_MS = 3000;
/** An export waits longer, since its file would lack the sounds, but not forever on a server that never answers. */
const EXPORT_SAMPLE_WAIT_MS = 30_000;

export interface OfflineTools {
  /** Evaluate compiled code and hand back its pattern. */
  pattern: (code: string) => Promise<{ queryArc: (begin: number, end: number) => ExportHap[] }>;
  render: (code: string, bpm: number, beatsPerCycle: number, cycles: number) => Promise<Blob>;
}

class StrudelEngine {
  private instance: StrudelReplInstance | null = null;
  private scopeReady = false;
  private audioReady = false;
  private samplesLoaded = false;
  private samplesLoadingPromise: Promise<void> | null = null;
  private isPlaying = false;
  private evalError: string | null = null;
  private currentCode = '';
  private currentCps = 0.5;
  private playOriginCycle = 0;
  /** Where playback starts, in cycles from the arrangement window's start; moved by seeking. */
  private cueCycle = 0;
  private loopLength = 1;
  private multiChannelOrbits = false;
  private exporting = false;
  private localSounds: Promise<Record<string, string | Record<string, string>>> = Promise.resolve({});
  /** Registered local sounds and what each replaced (the kit's `bd`, say), to bring that back. */
  private localEntries = new Map<string, { own: object; replaced: object | undefined }>();

  private telemetryListeners = new Set<TelemetryListener>();
  private statusListeners = new Set<StatusListener>();
  private noteListeners = new Set<NoteListener>();
  private breakListeners = new Set<(cycle: number) => void>();
  /** What the scheduler plays; `currentCode` is already the next one while an edit is being evaluated. */
  private playing: CodePiece = { code: '', clips: [] };
  private trackedIds: string[] = [];
  private trackLastTrigger = new Map<string, number>();
  /** Which track last played on each orbit; a track's parallel branches can use several. */
  private orbitOwner = new Map<number, string>();
  private orbitTaps = new Map<number, StereoTap>();
  private trackLevels = new Map<string, TrackLevel>();
  private meterL = new Float32Array(METER_FFT_SIZE);
  private meterR = new Float32Array(METER_FFT_SIZE);
  private tapBuffer = new Float32Array(METER_FFT_SIZE);
  private lastMeterMs = 0;
  private rafId: number | null = null;

  async ensureScope(): Promise<void> {
    if (this.scopeReady) return;

    // Optional I/O and instrument packages load lazily: they touch browser-only APIs on import
    const optional: PromiseSettledResult<unknown>[] = await Promise.allSettled([
      import('@strudel/soundfonts'),
      import('@strudel/midi'),
      import('@strudel/osc'),
      import('@strudel/hydra'),
    ]);
    const optionalModules = optional
      .filter((r): r is PromiseFulfilledResult<unknown> => r.status === 'fulfilled')
      .map((r) => r.value as Record<string, unknown>);

    await evalScope(
      strudelCore,
      strudelMini,
      strudelTonal,
      strudelWebaudio,
      strudelDraw,
      ...optionalModules,
      {
        // Projects load their added packs from the code; local sounds win over those too
        samples: async (...args: Parameters<typeof samples>) => {
          await samples(...args);
          await this.registerLocalSounds();
        },
        // Live zero-reeval parameter bridge for nodes and track mixers
        uiParam: (key: string, fallback = 0) => ref(() => liveParams.get(key, fallback)),
        uiGain: (trackId: string, fallback = 0.8) =>
          ref(() => liveParams.get(mixerKey(trackId, 'gain'), fallback)),
        uiPan: (trackId: string, fallback = 0.5) =>
          ref(() => liveParams.get(mixerKey(trackId, 'pan'), fallback)),
      },
    );

    registerSynthSounds();
    registerZZFXSounds();
    const soundfonts = optional[0];
    if (soundfonts.status === 'fulfilled') {
      // General MIDI `gm_*` instruments, fetched lazily on first use
      (soundfonts.value as { registerSoundfonts: () => void }).registerSoundfonts();
    }
    this.scopeReady = true;
  }

  private ensureRepl(): StrudelReplInstance {
    if (this.instance) return this.instance;

    this.instance = repl({
      onSchedule: (hap: StrudelHap, time: number, cps: number) => {
        // It would sound into the exported file
        if (this.exporting) return;
        // Track per-track trigger activity for live node/clip LEDs
        const analyzerId = hap?.value?.analyze;
        if (typeof analyzerId === 'string') {
          this.trackLastTrigger.set(analyzerId, performance.now());
          this.orbitOwner.set(Number(hap.value.orbit ?? 1), analyzerId);
        }
        if (this.noteListeners.size > 0 && hap.context?.locations?.length) {
          const note = { locations: hap.context.locations, begin: time, end: time + Number(hap.duration) / cps, source: this.playing };
          for (const listener of this.noteListeners) listener(note);
        }
        if (hap?.value?.bank || hap?.value?.ir) hap.value = playableSounds(hap.value);
        try {
          webaudioOutput(hap, time, cps);
        } catch (err) {
          // superdough throws when a duck target orbit has not played yet; still play the hit itself
          if (hap?.value?.duckorbit !== undefined && /duck target orbit/i.test(String(err))) {
            const { duckorbit: _drop, ...rest } = hap.value;
            void _drop;
            webaudioOutput({ ...hap, value: rest } as StrudelHap, time, cps);
          } else {
            throw err;
          }
        }
      },
      getTime: () => getAudioContext().currentTime,
      transpiler,
      onEvalError: (err: Error) => {
        this.evalError = err?.message || String(err);
        this.emitStatus();
      },
      onUpdateState: (state: StrudelReplState) => {
        this.isPlaying = Boolean(state.started);
        if (state.evalError) {
          this.evalError = state.evalError.message || String(state.evalError);
        } else if (!state.pending) {
          this.evalError = null;
        }
        this.emitStatus();
      },
      onToggle: (started: boolean) => {
        this.isPlaying = started;
        if (started) {
          this.startTelemetryLoop();
        }
        this.emitStatus();
      },
    });

    return this.instance;
  }

  /**
   * Must be called inside a user gesture handler (click/keydown).
   * Explicitly resumes AudioContext to work around superdough.mjs:302 auto-resume bug.
   */
  async unlockAudio(): Promise<void> {
    await this.ensureScope();
    const ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }
    if (!this.audioReady) {
      await initAudio({ multiChannelOrbits: this.multiChannelOrbits });
      const chain = await MasterChain.create(ctx);
      chain.update(this.master, this.multiChannelOrbits);
      chain.attach(getSuperdoughAudioController().output);
      this.masterChain = chain;
      await this.registerLocalSounds();
      this.audioReady = true;
      this.emitStatus();
    }
    // Kick off non-blocking sample pack loading in the background
    if (!this.samplesLoadingPromise) {
      this.samplesLoadingPromise = this.loadDefaultSamples();
    }
    await this.localSounds;
  }

  private async loadDefaultSamples(): Promise<void> {
    try {
      const results = await Promise.allSettled(DEFAULT_SAMPLE_PACKS.map((url) => samples(url)));
      // Aliases only reach sounds that are already registered, so they have to come after the packs
      await aliasBank(DEFAULT_ALIAS_BANK).catch((err) => console.warn('[samples] no bank aliases', err));
      await this.registerLocalSounds(); // the packs may have taken over their names
      // Only advertise KIT when at least one sample manifest actually loaded
      this.samplesLoaded = results.some((r) => r.status === 'fulfilled');
      // Nothing loaded (offline?): forget this attempt so the next unlock or "Try again" fetches again.
      if (!this.samplesLoaded) this.samplesLoadingPromise = null;
      this.emitStatus();
    } catch {
      // Built-in synths and ZZFX still work offline even if sample CDNs are unreachable
    }
  }

  /** Map orbit N to output channels 2N-1/2N on multi-channel audio interfaces. */
  setMultiChannelOrbits(enabled: boolean): void {
    this.multiChannelOrbits = enabled;
    setMultiChannelOrbits(enabled);
    this.masterChain?.update(this.master, enabled);
  }

  private master = DEFAULT_MASTER;
  private masterChain: MasterChain | null = null;

  /** The master section's settings; they take effect at once. */
  setMaster(settings: MasterSettings): void {
    this.master = settings;
    this.masterChain?.update(settings, this.multiChannelOrbits);
  }

  /** How far the master limiter is turning the mix down right now, in dB (0 or less). */
  limiterDb(): number {
    return this.isPlaying ? toDb(this.masterChain?.reduction ?? 1) : 0;
  }

  private masterTap: StereoTap | null = null;

  /**
   * Left/right analysers on the master output, or null before audio starts.
   * An export replaces the audio context and the chain with it, so the tap follows the current one.
   */
  getMasterTap(): StereoTap | null {
    if (!this.audioReady) return null;
    // With an output pair per orbit the mix never passes the chain
    const node = this.multiChannelOrbits ? getSuperdoughAudioController()?.output?.destinationGain : this.masterChain?.output;
    if (!node) return null;
    if (this.masterTap?.source !== node) {
      this.masterTap?.dispose();
      this.masterTap = createStereoTap(getAudioContext(), node);
    }
    return this.masterTap;
  }

  /**
   * Add up what a track puts out on its orbits, after their reverb, delay and ducking, in the meter
   * buffers. Superdough replaces its orbits on a reset, so each tap follows its orbit's current node.
   */
  private readTrackOutput(trackId: string): void {
    this.meterL.fill(0);
    this.meterR.fill(0);
    const nodes = getSuperdoughAudioController()?.nodes;
    for (const [orbit, owner] of this.orbitOwner) {
      const source = nodes?.[orbit]?.output;
      if (owner !== trackId || !source) continue;
      let tap = this.orbitTaps.get(orbit);
      if (tap?.source !== source) {
        tap?.dispose();
        tap = createStereoTap(getAudioContext(), source);
        this.orbitTaps.set(orbit, tap);
      }
      tap.left.getFloatTimeDomainData(this.tapBuffer);
      for (let i = 0; i < METER_FFT_SIZE; i++) this.meterL[i] += this.tapBuffer[i];
      tap.right.getFloatTimeDomainData(this.tapBuffer);
      for (let i = 0; i < METER_FFT_SIZE; i++) this.meterR[i] += this.tapBuffer[i];
    }
  }

  /** Forget a track's highest peak. */
  resetPeak(trackId: string): void {
    const level = this.trackLevels.get(trackId);
    if (level) this.trackLevels.set(trackId, { ...level, peak: DB_FLOOR });
    this.emitTelemetryFrame();
  }

  /** The pattern currently loaded in the scheduler, for visualizers. */
  getPattern(): { queryArc: (begin: number, end: number) => StrudelHap[] } | null {
    return this.instance?.scheduler?.pattern ?? null;
  }

  /** Current scheduler position in cycles (absolute). */
  nowCycle(): number {
    return this.instance?.scheduler?.now?.() ?? 0;
  }

  /** Cycle up to which the scheduler has already queued events; a launch must land after it. */
  scheduledUntil(): number {
    return this.instance?.scheduler?.lastEnd ?? 0;
  }

  /**
   * Run exports: playback is stopped, and rendering replaces the live AudioContext, so audio is
   * re-initialised afterwards. Returns false, without running the job, while another export runs.
   */
  async offline(job: (tools: OfflineTools) => Promise<void>): Promise<boolean> {
    if (this.exporting) return false;
    this.exporting = true;
    this.stop();
    const pattern: OfflineTools['pattern'] = async (code) => {
      const engine = this.ensureRepl();
      const evaluated = await engine.evaluate(stripAnalyzers(code), false, true);
      if (!evaluated) throw new Error(this.evalError ?? 'Code did not produce a pattern.');
      return evaluated as Awaited<ReturnType<OfflineTools['pattern']>>;
    };
    try {
      await this.unlockAudio();
      await this.waitForSamplePacks(EXPORT_SAMPLE_WAIT_MS);
      await job({
        pattern,
        render: async (code, bpm, beatsPerCycle, cycles) => {
          if (!this.audioReady) await this.unlockAudio();
          const rendered = await pattern(code);
          const cps = Math.max(30, Math.min(240, bpm)) / (60 * barQuarters(beatsPerCycle));
          try {
            return await renderWav({
              pattern: rendered as unknown as Parameters<typeof renderWav>[0]['pattern'],
              cps,
              cycles: Math.max(1, cycles),
              multiChannelOrbits: this.multiChannelOrbits,
              master: this.master,
            });
          } finally {
            // superdough closed the live AudioContext
            this.audioReady = false;
          }
        },
      });
      return true;
    } finally {
      // The next play() builds and unlocks a fresh context
      this.audioReady = false;
      this.exporting = false;
      // A Play that was still loading when the export began may have started the clock since
      this.stop();
    }
  }

  /** Render `cycles` cycles of the given code offline and download them as a WAV file. */
  async exportWav(code: string, bpm: number, beatsPerCycle: number, cycles: number, name: string): Promise<void> {
    await this.offline(async ({ render }) => {
      const blob = await render(code, bpm, beatsPerCycle, cycles);
      await saveFile(blob, `${name}.wav`, [{ name: 'WAV audio', extensions: ['wav'] }]);
    });
  }

  setTrackedIds(ids: string[]): void {
    this.trackedIds = ids;
    for (const id of this.trackLevels.keys()) if (!ids.includes(id) && id !== MASTER_ID) this.trackLevels.delete(id);
  }

  setBpm(bpm: number, beatsPerCycle = 4): void {
    const clampedBpm = Math.max(30, Math.min(240, bpm));
    this.currentCps = clampedBpm / (60 * barQuarters(beatsPerCycle));
    if (this.instance) {
      this.instance.setCps(this.currentCps);
    }
  }

  /** Length of the compiled arrangement window in cycles; playback wraps at this length. */
  setLoopLength(cycles: number): void {
    this.loopLength = Math.max(1, cycles);
    this.cueCycle = Math.min(this.cueCycle, this.loopLength - 0.001);
  }

  /** Playback position in cycles from the window start (the cue point while stopped). */
  position(): number {
    if (!this.isPlaying || !this.instance) return this.cueCycle;
    return Math.max(0, this.instance.scheduler.now() - this.playOriginCycle) % this.loopLength;
  }

  /**
   * Jump to `cycle` cycles into the window. While playing, the scheduler's next tick queries
   * from there, so the sound follows within one tick; stopped, it moves where Play starts.
   */
  seek(cycle: number): void {
    const L = this.loopLength;
    const rel = ((cycle % L) + L) % L;
    this.cueCycle = rel;
    const scheduler = this.instance?.scheduler;
    if (this.isPlaying && scheduler) {
      this.emitBreak();
      const elapsed = Math.max(0, scheduler.now() - this.playOriginCycle);
      scheduler.lastEnd = this.playOriginCycle + Math.floor(elapsed / L) * L + rel;
      scheduler.num_ticks_since_checkpoint = 0;
    }
    this.emitTelemetryFrame();
  }

  /** Jump a bar forward (+1) or back (-1). Back goes to the current bar's start first unless just past it. */
  stepBar(delta: 1 | -1): void {
    const pos = this.position();
    const bar = Math.floor(pos);
    this.seek(delta > 0 ? bar + 1 : Math.max(0, pos - bar > 0.25 ? bar : bar - 1));
  }

  async play(source: CodePiece, bpm: number, beatsPerCycle = 4): Promise<void> {
    // While exporting, the current AudioContext is the one the file is rendered in
    if (this.exporting) return;
    await this.unlockAudio();
    await this.waitForSamplePacks();
    if (this.exporting) return;
    const engine = this.ensureRepl();
    const { code } = source;
    this.currentCode = code;
    this.playing = source;
    this.setBpm(bpm, beatsPerCycle);
    this.playOriginCycle = engine.scheduler.now() || 0;
    // The first tick queries from lastEnd, so a stopped transport starts at the cue point
    if (!engine.scheduler.started) engine.scheduler.lastEnd = this.playOriginCycle + this.cueCycle;
    await engine.evaluate(code, true, true);
    engine.setCps(this.currentCps);
    // Respect actual scheduler state so eval failures do not leave UI stuck on STOP
    this.isPlaying = Boolean(engine.state?.started);
    if (this.isPlaying) {
      this.trackLevels.clear();
      this.startTelemetryLoop();
    }
    this.emitStatus();
  }

  async hotSwap(source: CodePiece): Promise<void> {
    const { code } = source;
    if (!this.isPlaying || !this.instance) {
      this.currentCode = code;
      return;
    }
    if (code === this.currentCode) return;
    this.currentCode = code;
    // With an error in the code the old pattern plays on
    if (await this.instance.evaluate(code, true, true)) this.playing = source;
    this.instance.setCps(this.currentCps);
  }

  stop(): void {
    this.emitBreak();
    if (this.instance) {
      this.instance.stop();
    }
    this.isPlaying = false;
    this.playOriginCycle = 0;
    this.trackLastTrigger.clear();
    this.emitStatus();
    this.emitTelemetryFrame();
  }

  /**
   * Trigger a single-shot note or drum sample preview via superdough (works even when stopped).
   */
  async audition(params: {
    kind: 'drums' | 'melodic';
    token: string;
    synth?: string;
    bank?: string;
    /** Pitch for a drums-kind preview: a tuned drum lane plays its sample or synth at this note. */
    note?: string;
    orbit?: number;
    /** Extra superdough params (e.g. fmi, detune) so the preview sounds like the module. */
    extra?: Record<string, unknown>;
  }): Promise<void> {
    const token = params.token.trim();
    if (!token || this.exporting) return;
    await this.unlockAudio();
    await this.waitForSamplePacks();
    if (this.exporting) return;
    const orbit = params.orbit ?? 1;

    let value: Record<string, unknown>;
    let duration: number;
    if (params.kind === 'drums') {
      // `bd:3` is sample 3 of bd; only Strudel's s() splits that by itself
      const [sound, n] = token.split(':');
      value = { s: sound, gain: 0.8, orbit, ...(n ? { n: Number(n) } : {}) };
      if (params.bank?.trim()) value.bank = params.bank.trim();
      if (params.note?.trim()) value.note = params.note.trim();
      value = playableSounds(value);
      duration = 0.35;
    } else {
      const synth = params.synth?.trim();
      value = {
        note: token,
        s: synth && synth !== 'none' ? synth : 'sawtooth',
        gain: 0.65,
        release: 0.15,
        orbit,
        ...params.extra,
      };
      duration = 0.28;
    }

    // A sample or soundfont is fetched on its first play, and superdough drops a sound that arrives
    // after its start time: the first click used to stay silent. A silent play loads it first.
    try {
      await superdough({ ...value, gain: 0 }, getAudioContext().currentTime + 0.01, duration);
    } catch {
      // Unknown sound: the audible play below reports it
    }
    if (this.exporting) return;
    await superdough(value, getAudioContext().currentTime + 0.01, duration);
  }

  /** A second interpreter that only evaluates, so that hearing a played key leaves the playing pattern alone. */
  private voiceRepl: ReturnType<typeof repl> | null = null;
  private voices = new Map<string, Promise<{ value: Record<string, unknown>; seconds: number }[]>>();

  /**
   * Sound once what `code` plays in its first bar: a key played on a Track, through its Patch.
   * shortcut: a fixed length, so letting go of the key does not cut a held sound short.
   */
  async playVoice(code: string, cps: number): Promise<void> {
    if (this.exporting) return;
    await this.unlockAudio();
    let voice = this.voices.get(code);
    if (!voice) {
      voice = this.queryVoice(code, cps);
      if (this.voices.size > 200) this.voices.clear();
      this.voices.set(code, voice);
      voice.catch(() => this.voices.delete(code));
    }
    for (const { value, seconds } of await voice) {
      const at = getAudioContext().currentTime + 0.01;
      try {
        await superdough(playableSounds(value), at, seconds, cps);
      } catch (err) {
        // A duck target that has not played yet, or a sound that is unknown
        const { duckorbit: _duck, ...rest } = value;
        void _duck;
        if (value.duckorbit !== undefined) await superdough(playableSounds(rest), at, seconds, cps);
        else console.warn('[playVoice]', err);
      }
    }
  }

  private async queryVoice(code: string, cps: number) {
    this.voiceRepl ??= repl({ transpiler, getTime: () => 0, onSchedule: () => {} });
    const pattern = (await this.voiceRepl.evaluate(stripAnalyzers(code), false, true)) as
      | { queryArc: (begin: number, end: number, state?: object) => (StrudelHap & { hasOnset: () => boolean })[] }
      | undefined;
    if (!pattern) throw new Error('The Patch did not produce a sound');
    return pattern
      .queryArc(0, 1, { _cps: cps })
      .filter((hap) => hap.hasOnset())
      .map((hap) => ({ value: hap.value as Record<string, unknown>, seconds: Number(hap.duration) / cps }));
  }

  /** The metronome: straight to the speakers, so it is in neither the code nor an export. */
  click(accent: boolean): void {
    if (this.exporting || !this.audioReady) return;
    const context = getAudioContext();
    const at = context.currentTime;
    const beep = context.createOscillator();
    const gain = context.createGain();
    beep.frequency.value = accent ? 1760 : 1320;
    gain.gain.setValueAtTime(0.25, at);
    gain.gain.exponentialRampToValueAtTime(0.001, at + 0.05);
    beep.connect(gain).connect(context.destination);
    beep.start(at);
    beep.stop(at + 0.06);
  }

  /**
   * Sounds from the default packs only resolve once their manifests are in; playing earlier drops
   * them ("sound ... not found"). Capped so playback still starts offline.
   */
  private async waitForSamplePacks(maxMs = SAMPLE_WAIT_MS): Promise<void> {
    if (!this.samplesLoadingPromise) return;
    await Promise.race([this.samplesLoadingPromise, new Promise((r) => setTimeout(r, maxMs))]);
  }

  /** Start audio (needs a user gesture) and wait for the default packs. Resolves true if at least one pack loaded. */
  async loadSamplePacks(): Promise<boolean> {
    await this.unlockAudio();
    await this.samplesLoadingPromise;
    return this.samplesLoaded;
  }

  /** Every loaded sample sound (GitHub packs, added packs, uploads), sorted by name. */
  listSampleSounds(): SampleSound[] {
    return catalogFromSoundMap(soundMap.get());
  }

  /** Called whenever sounds are added or removed; returns an unsubscribe function. */
  onSoundsChange(listener: () => void): () => void {
    return soundMap.listen(listener);
  }

  /**
   * Load a Strudel sample manifest URL (e.g. github:user/repo, https://.../strudel.json, local:).
   */
  async loadSampleUrl(url: string): Promise<void> {
    const trimmed = url.trim();
    if (!trimmed) throw new Error('Sample URL cannot be empty.');
    await this.unlockAudio();
    await samples(trimmed);
    await this.registerLocalSounds();
  }

  /** The open project's own audio files, as sound name to URL. They win over pack sounds of the same name. */
  setLocalSounds(sounds: Promise<Record<string, string | Record<string, string>>>): void {
    this.localSounds = sounds;
    if (this.scopeReady) void this.registerLocalSounds();
  }

  private async registerLocalSounds(): Promise<void> {
    const pending = this.localSounds;
    const sounds = await pending;
    if (pending !== this.localSounds) return; // another project was opened meanwhile
    for (const [name, { own, replaced }] of this.localEntries) {
      if (soundMap.get()[name] === own) soundMap.setKey(name, replaced);
    }
    this.localEntries.clear();
    for (const [name, url] of Object.entries(sounds)) {
      const replaced = soundMap.get()[name];
      void samples({ [name]: url }); // registers at once: there is no manifest to fetch
      this.localEntries.set(name, { own: soundMap.get()[name], replaced });
    }
  }

  subscribeTelemetry(listener: TelemetryListener): () => void {
    this.telemetryListeners.add(listener);
    if (this.isPlaying && this.rafId === null) {
      this.startTelemetryLoop();
    }
    return () => {
      this.telemetryListeners.delete(listener);
      if (this.telemetryListeners.size === 0 && this.rafId !== null) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }
    };
  }

  /** Called for every sound as it is queued, a moment before it is heard. */
  subscribeNotes(listener: NoteListener): () => void {
    this.noteListeners.add(listener);
    return () => {
      this.noteListeners.delete(listener);
    };
  }

  /** Called with the current cycle just before Stop or a jump interrupts playback. */
  subscribeBreak(listener: (cycle: number) => void): () => void {
    this.breakListeners.add(listener);
    return () => {
      this.breakListeners.delete(listener);
    };
  }

  private emitBreak(): void {
    if (this.isPlaying) for (const listener of this.breakListeners) listener(this.nowCycle());
  }

  /** The clock `PlayedNote` times are on, in seconds. */
  audioTime(): number {
    return getAudioContext().currentTime;
  }

  subscribeStatus(listener: StatusListener): () => void {
    this.statusListeners.add(listener);
    listener({
      isPlaying: this.isPlaying,
      samplesLoaded: this.samplesLoaded,
      evalError: this.evalError,
      isExporting: this.exporting,
    });
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  private emitStatus(): void {
    const payload = {
      isPlaying: this.isPlaying,
      samplesLoaded: this.samplesLoaded,
      evalError: this.evalError,
      isExporting: this.exporting,
    };
    for (const listener of this.statusListeners) {
      listener(payload);
    }
  }

  private startTelemetryLoop(): void {
    if (this.rafId !== null) return;
    const tick = () => {
      this.emitTelemetryFrame();
      // After Stop the meters keep following the reverb and delay tails until they are silent
      const sounding = [...this.trackLevels.values()].some((v) => Math.max(v.l, v.r) > DB_FLOOR);
      if ((this.isPlaying || sounding) && this.telemetryListeners.size > 0) {
        this.rafId = requestAnimationFrame(tick);
      } else {
        this.rafId = null;
      }
    };
    this.rafId = requestAnimationFrame(tick);
  }

  private emitTelemetryFrame(): void {
    const nowCycle = this.instance?.scheduler?.now?.() ?? 0;
    const relativeCycle = this.isPlaying ? Math.max(0, nowCycle - this.playOriginCycle) : this.cueCycle;
    const nowMs = performance.now();

    const dt = (nowMs - this.lastMeterMs) / 1000;
    this.lastMeterMs = nowMs;

    const trackLevels: Record<string, TrackLevel> = {};
    const trackActivity: Record<string, number> = {};
    let masterWave: Float32Array<ArrayBuffer> | null = null;
    const master = this.isPlaying ? this.getMasterTap() : null;
    if (master) {
      masterWave = new Float32Array(METER_FFT_SIZE);
      master.left.getFloatTimeDomainData(masterWave);
      master.right.getFloatTimeDomainData(this.tapBuffer);
      for (let i = 0; i < METER_FFT_SIZE; i++) masterWave[i] = (masterWave[i] + this.tapBuffer[i]) / 2;
    }

    for (const trackId of this.trackedIds) {
      let level = SILENT_LEVEL;
      if (this.audioReady) {
        this.readTrackOutput(trackId);
        level = nextLevel(this.trackLevels.get(trackId) ?? SILENT_LEVEL, this.meterL, this.meterR, dt);
      }
      this.trackLevels.set(trackId, level);
      trackLevels[trackId] = level;

      const lastTrig = this.trackLastTrigger.get(trackId) ?? 0;
      const elapsed = nowMs - lastTrig;
      trackActivity[trackId] = this.isPlaying && elapsed < 260 ? Math.max(0, 1 - elapsed / 260) : 0;
    }

    const masterTap = this.getMasterTap();
    if (masterTap) {
      masterTap.left.getFloatTimeDomainData(this.meterL);
      masterTap.right.getFloatTimeDomainData(this.meterR);
      trackLevels[MASTER_ID] = nextLevel(this.trackLevels.get(MASTER_ID) ?? SILENT_LEVEL, this.meterL, this.meterR, dt);
      this.trackLevels.set(MASTER_ID, trackLevels[MASTER_ID]);
    }

    const telemetry: EngineTelemetry = {
      cycle: relativeCycle,
      isPlaying: this.isPlaying,
      trackLevels,
      trackActivity,
      masterWave,
    };

    for (const listener of this.telemetryListeners) {
      listener(telemetry);
    }
  }
}

export const strudelEngine = new StrudelEngine();
