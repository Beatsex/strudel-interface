declare module '@strudel/core' {
  export interface StrudelReplState {
    code: string;
    activeCode: string;
    isDirty: boolean;
    pattern: unknown;
    miniLocations: Array<[number, number]>;
    widgets: unknown[];
    sliders: unknown[];
    pending: boolean;
    started: boolean;
    evalError?: Error;
    schedulerError?: Error;
    error?: Error;
  }

  export interface StrudelScheduler {
    now: () => number;
    /** Query end of the last scheduler tick, in cycles. The next tick queries from here. */
    lastEnd?: number;
    /** 0 makes the next tick start a new time checkpoint at `lastEnd`. */
    num_ticks_since_checkpoint?: number;
    cps: number;
    started: boolean;
    pattern: {
      queryArc: (begin: number, end: number) => StrudelHap[];
    } | null;
    start: () => void;
    stop: () => void;
    pause: () => void;
    setCps: (cps: number) => void;
    setPattern: (pattern: unknown, autostart?: boolean) => void;
  }

  export interface StrudelHap {
    whole?: { begin: number; end: number };
    part: { begin: number; end: number };
    value: Record<string, unknown>;
    context?: {
      locations?: Array<{ start: number; end: number }>;
      tags?: string[];
    };
    hasOnset: () => boolean;
    isActive: (time: number) => boolean;
    duration: number;
  }

  export interface StrudelReplInstance {
    scheduler: StrudelScheduler;
    evaluate: (code: string, autostart?: boolean, shouldHush?: boolean) => Promise<unknown>;
    start: () => Promise<void>;
    stop: () => void;
    pause: () => void;
    setCps: (cps: number) => void;
    setPattern: (pattern: unknown, autostart?: boolean) => Promise<void>;
    setCode: (code: string) => void;
    toggle: () => void;
    state: StrudelReplState;
  }

  export function repl(options: {
    onSchedule?: (hap: StrudelHap, time: number, cps: number) => void;
    getTime?: () => number;
    transpiler?: unknown;
    beforeEval?: (ctx: { code: string }) => Promise<void> | void;
    afterEval?: (ctx: { code: string; pattern: unknown; meta?: unknown }) => void;
    beforeStart?: () => Promise<void> | void;
    onEvalError?: (err: Error) => void;
    onToggle?: (started: boolean) => void;
    onUpdateState?: (state: StrudelReplState) => void;
    sync?: boolean;
    id?: string;
  }): StrudelReplInstance;

  export function evalScope(...modules: Array<Promise<unknown> | Record<string, unknown>>): Promise<void>;
  export function ref(accessor: () => unknown): unknown;
  export function signal(fn: (t: number, controls?: unknown) => unknown): unknown;
  export function getTime(): number;
  export function getCps(): number;
  export function getIsStarted(): boolean;
}

declare module '@strudel/transpiler' {
  export const transpiler: unknown;
}

declare module '@strudel/webaudio' {
  /** superdough's registry of every loaded sound (nanostores map). */
  export const soundMap: {
    get(): Record<string, { data?: { type?: unknown; samples?: unknown; baseUrl?: unknown } }>;
    setKey(name: string, entry: object | undefined): void;
    listen(cb: () => void): () => void;
  };
  export function getAudioContext(): AudioContext;
  export function initAudio(options?: {
    audioDeviceName?: string;
    maxPolyphony?: number;
    multiChannelOrbits?: boolean;
  }): Promise<void>;
  export function setMultiChannelOrbits(enabled: boolean): void;
  export function superdough(value: Record<string, unknown>, time: number, duration?: number, cps?: number): unknown;
  export function webaudioOutput(hap: unknown, time: number, cps: number): void;
  export function registerSynthSounds(): void;
  export function registerZZFXSounds(): void;
  export function samples(src: string | Record<string, unknown>, baseUrl?: string): Promise<void>;
  export function aliasBank(src: string | Record<string, string>): Promise<void>;
  export function getAnalyserById(id: string | number, fftSize?: number): AnalyserNode | undefined;
  /** Master output chain of superdough; `destinationGain` is replaced whenever global effects reset. */
  export function getSuperdoughAudioController(): {
    output: { destinationGain: GainNode | null; initializeAudio?: () => void };
    /** Orbits by number; each `output` carries the dry sound, reverb, delay and ducking. */
    nodes: Record<number, { output: AudioNode } | undefined>;
  };
  export function getAnalyzerData(type: 'time' | 'frequency', id: string | number): Float32Array | undefined;
  export const soundMap: {
    get: () => Record<string, unknown>;
    subscribe: (cb: (val: Record<string, unknown>) => void) => () => void;
  };
}

declare module '@strudel/mini' {
  export const m: (str: string, offset?: number) => unknown;
}

declare module '@strudel/tonal' {
  export const scale: unknown;
}

declare module '@strudel/draw' {
  export class Drawer {
    constructor(
      onDraw: (haps: unknown[], time: number, drawer: Drawer, painters: unknown[]) => void,
      drawTime?: [number, number],
    );
    start: (scheduler: unknown) => void;
    stop: () => void;
    invalidate: (scheduler: unknown) => void;
  }
  export function drawPianoroll(options: Record<string, unknown>): void;
}

declare module '@strudel/soundfonts' {
  export function registerSoundfonts(): void;
}

declare module '@strudel/midi' {
  export function enableWebMidi(options?: Record<string, unknown>): Promise<unknown>;
}

declare module '@strudel/osc' {
  export const osc: unknown;
}

declare module '@strudel/hydra' {
  export function initHydra(options?: Record<string, unknown>): Promise<unknown>;
  export function clearHydra(): void;
}

declare module 'superdough' {
  export const soundMap: { get: () => Record<string, unknown> };
  export function getAudioContext(): AudioContext;
  export function setAudioContext(ctx: AudioContext | null): void;
  export function getSuperdoughAudioController(): unknown;
  export function setSuperdoughAudioController(controller: unknown): void;
  export function resetGlobalEffects(): void;
  export function initAudio(options?: { multiChannelOrbits?: boolean; maxPolyphony?: number }): Promise<void>;
  export function superdough(
    value: Record<string, unknown>,
    time: number,
    duration?: number,
    cps?: number,
    cycle?: number,
  ): Promise<unknown>;
}

declare module '*?raw' {
  const text: string;
  export default text;
}
