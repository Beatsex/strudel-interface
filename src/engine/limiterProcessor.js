/**
 * Look-ahead peak limiter. Loaded as text into an AudioWorklet (see masterChain.ts), so it must not import anything.
 * No sample leaves above the ceiling. shortcut: sample peaks, oversample the detector if true peak is needed.
 */
export const LOOKAHEAD_SECONDS = 0.002;

export class Limiter {
  constructor(sampleRate) {
    this.sampleRate = sampleRate;
    const n = Math.max(2, Math.round(sampleRate * LOOKAHEAD_SECONDS));
    this.delay = [new Float32Array(n), new Float32Array(n)];
    this.need = new Float64Array(n).fill(1);
    this.held = new Float64Array(n).fill(1);
    this.sum = n;
    this.gain = 1;
    this.at = 0;
  }

  /** Limits one stereo block into `out` and returns the lowest gain it applied. */
  process(input, out, ceiling, release, on) {
    const { delay, need, held } = this;
    const n = need.length;
    const recover = 1 - Math.exp(-1 / (release * this.sampleRate));
    let lowest = 1;
    for (let i = 0; i < out[0].length; i++) {
      const at = this.at;
      let peak = 0;
      for (let c = 0; c < 2; c++) {
        const x = input[c]?.[i];
        // One NaN from a broken filter would otherwise silence the output for good
        delay[c][at] = Number.isFinite(x) ? x : 0;
        peak = Math.max(peak, Math.abs(delay[c][at]));
      }
      need[at] = on && peak > ceiling ? ceiling / peak : 1;
      // The lowest gain any sample still in the delay needs, reached in a ramp that ends when that sample leaves
      let target = 1;
      for (let k = 0; k < n; k++) if (need[k] < target) target = need[k];
      this.gain = target < this.gain ? target : this.gain + (target - this.gain) * recover;
      this.sum += this.gain - held[at];
      held[at] = this.gain;
      this.at = (at + 1) % n;
      const g = this.sum / n;
      if (g < lowest) lowest = g;
      for (let c = 0; c < 2; c++) out[c][i] = delay[c][this.at] * g;
    }
    return lowest;
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor(
    'master-limiter',
    class extends AudioWorkletProcessor {
      static get parameterDescriptors() {
        return [
          { name: 'ceiling', defaultValue: 1, minValue: 0.01, maxValue: 1, automationRate: 'k-rate' },
          { name: 'release', defaultValue: 0.1, minValue: 0.01, maxValue: 2, automationRate: 'k-rate' },
          { name: 'on', defaultValue: 1, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
        ];
      }

      constructor() {
        super();
        this.limiter = new Limiter(sampleRate);
        this.lowest = 1;
        this.blocks = 0;
        this.sent = 1;
      }

      process([input], [out], { ceiling, release, on }) {
        this.lowest = Math.min(this.lowest, this.limiter.process(input, out, ceiling[0], release[0], on[0] > 0.5));
        // About 23 times a second, and not while nothing changes
        if (++this.blocks >= 16) {
          if (this.lowest !== this.sent) this.port.postMessage((this.sent = this.lowest));
          this.lowest = 1;
          this.blocks = 0;
        }
        return true;
      }
    },
  );
}
