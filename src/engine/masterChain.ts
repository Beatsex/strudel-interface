import { DEFAULT_MASTER, type MasterSettings } from '../types/project';
import limiterSource from './limiterProcessor.js?raw';

/** The part of superdough's output that the master section takes hold of. */
interface SuperdoughOutput {
  destinationGain: GainNode | null;
  /** Builds a fresh `destinationGain`; superdough calls it on every evaluation. */
  initializeAudio?: () => void;
}

/** How far above full scale the soft clipper's curve reaches: 18 dB. */
const CURVE_RANGE = 8;
/** Below this the soft clipper leaves the sound alone. */
const KNEE = 0.5;

/** Straight up to the knee, then bent so that it never passes full scale. */
export function softClipSample(x: number): number {
  const a = Math.abs(x);
  return a <= KNEE ? x : Math.sign(x) * (KNEE + (1 - KNEE) * Math.tanh((a - KNEE) / (1 - KNEE)));
}

/** Share of its own side and of the other one that each side gets: width 0 is mono, 1 unchanged, 2 double. */
export const widthGains = (width: number) => ({ own: (1 + width) / 2, other: (1 - width) / 2 });

const dbToGain = (db: number) => 10 ** (db / 20);

/**
 * What every Track runs through last: soft clipper, stereo width, master fader, limiter.
 * Strudel has no place for effects on the whole mix, so this sits behind superdough's output (ADR 0002).
 */
export class MasterChain {
  /** 1 while the limiter does nothing, lower the more it turns down. */
  reduction = 1;
  readonly output: AudioNode;
  private input: GainNode;
  private drive: GainNode;
  private clipped: GainNode;
  private clean: GainNode;
  private own: GainNode[];
  private other: GainNode[];
  private fader: GainNode;
  private superdough: SuperdoughOutput | null = null;
  private settings = DEFAULT_MASTER;
  private direct = false;

  /** `limiter` is null where AudioWorklets do not load. */
  private constructor(private ctx: BaseAudioContext, private limiter: AudioWorkletNode | null) {
    const gain = (value = 1) => new GainNode(ctx, { gain: value });
    this.input = new GainNode(ctx, { channelCount: 2, channelCountMode: 'explicit' });
    this.drive = gain();
    const curve = Float32Array.from({ length: 8193 }, (_, i) => softClipSample((i / 4096 - 1) * CURVE_RANGE));
    const shaper = new WaveShaperNode(ctx, { curve, oversample: '4x' });
    this.clipped = gain(0);
    this.clean = gain();
    const bus = gain();
    this.input.connect(this.drive).connect(shaper).connect(this.clipped).connect(bus);
    this.input.connect(this.clean).connect(bus);

    const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
    const merge = new ChannelMergerNode(ctx, { numberOfInputs: 2 });
    this.own = [gain(), gain()];
    this.other = [gain(0), gain(0)];
    bus.connect(split);
    for (const side of [0, 1]) {
      split.connect(this.own[side], side).connect(merge, 0, side);
      split.connect(this.other[side], side).connect(merge, 0, 1 - side);
    }
    this.fader = gain();
    merge.connect(this.fader);
    if (limiter) {
      this.fader.connect(limiter);
      limiter.port.onmessage = (e: MessageEvent<number>) => (this.reduction = e.data);
    }
    this.output = limiter ?? this.fader;
    this.output.connect(ctx.destination);
  }

  static async create(ctx: BaseAudioContext): Promise<MasterChain> {
    let limiter: AudioWorkletNode | null = null;
    try {
      await ctx.audioWorklet.addModule(`data:text/javascript;base64,${btoa(limiterSource)}`);
      limiter = new AudioWorkletNode(ctx, 'master-limiter', { outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit' });
    } catch (err) {
      console.warn('[master] no limiter', err);
    }
    return new MasterChain(ctx, limiter);
  }

  /** Puts the chain behind superdough's output, now and each time superdough rebuilds it. */
  attach(output: SuperdoughOutput) {
    this.superdough = output;
    const rebuild = output.initializeAudio;
    if (rebuild) {
      output.initializeAudio = () => {
        rebuild.call(output);
        this.route();
      };
    }
    this.route();
  }

  /** `direct`: each orbit has its own outputs, which a stereo chain would fold together, so only the fader works. */
  update(settings: MasterSettings, direct: boolean) {
    this.settings = settings;
    this.direct = direct;
    const { own, other } = widthGains(settings.width);
    this.set(this.drive.gain, dbToGain(settings.drive) / CURVE_RANGE);
    this.set(this.clipped.gain, settings.clip ? 1 : 0);
    this.set(this.clean.gain, settings.clip ? 0 : 1);
    for (const side of [0, 1]) {
      this.set(this.own[side].gain, own);
      this.set(this.other[side].gain, other);
    }
    this.set(this.fader.gain, settings.gain);
    const param = (name: string) => this.limiter!.parameters.get(name)!;
    if (this.limiter) {
      param('ceiling').value = dbToGain(settings.ceiling);
      param('release').value = settings.release;
      param('on').value = settings.limit ? 1 : 0;
    }
    this.route();
  }

  private set(param: AudioParam, value: number) {
    // Before the first sound there is nothing that could click, and an offline render has to start right
    if (this.ctx.currentTime === 0) param.value = value;
    else param.setTargetAtTime(value, this.ctx.currentTime, 0.01);
  }

  private route() {
    const from = this.superdough?.destinationGain;
    if (!from) return;
    from.gain.value = this.direct ? this.settings.gain : 1;
    try {
      from.disconnect(this.direct ? this.input : this.ctx.destination);
    } catch {
      // It was not connected there
    }
    from.connect(this.direct ? this.ctx.destination : this.input);
  }
}
