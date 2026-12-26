import { sanitizeSampleName, type AudioRegion } from '../types/project';

const num = (v: number) => String(Math.round(v * 1e6) / 1e6);
const finite = (v: unknown, fallback: number) => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);

/**
 * An audio Clip's Regions as Strudel code: one event per bar and Region, each starting at its own place in the file,
 * because Strudel only starts a sample at the beginning of an event. Regions come from Project files anyone can write,
 * so only clean sample names and finite numbers reach the code.
 */
export function compileRegions(regions: AudioRegion[], lengthBars: number, secondsPerBar: number): string {
  const bars: string[][] = Array.from({ length: Math.max(1, Math.min(4096, Math.ceil(finite(lengthBars, 1)))) }, () => []);
  for (const r of regions) {
    if (typeof r?.sample !== 'string' || sanitizeSampleName(r.sample) !== r.sample) continue;
    const duration = finite(r.duration, 0);
    const start = Math.max(0, finite(r.start, 0));
    const at = finite(r.at, 0);
    const pitch = 2 ** (finite(r.pitch, 0) / 12);
    const warped = finite(r.barSeconds, 0) > 0;
    // File seconds that pass per second of playing: unwarped, the pitch sets it; warped, the Project's tempo does
    const speed = warped ? r.barSeconds! / secondsPerBar : pitch;
    const inFile = (warped ? finite(r.bars, 0) * r.barSeconds! : finite(r.seconds, 0));
    const length = Math.min(inFile, duration - start) / speed / secondsPerBar;
    if (!(duration > 0) || !(length > 0) || !(speed > 0)) continue;

    let calls = Math.abs(speed - 1) > 0.0005 ? `.speed(${num(speed)})` : '';
    // Live keeps the pitch when it warps, except in Re-Pitch mode; same scale as the Pitch Shift Module
    const shift = pitch / speed;
    if (warped && !r.repitch && Math.abs(shift - 1) > 0.005) calls += `.stretch(${num(shift > 1 ? shift - 1 : (shift - 1) * 4)})`;
    // Events meet at bar lines: crossfade them. The stretcher starts each event late, so there they overlap longer
    calls = (calls.includes('.stretch') ? '.attack(0.025).release(0.04)' : '.attack(0.01).release(0.01)') + calls;
    const gain = finite(r.gain, 1);
    if (Math.abs(gain - 1) > 0.005) calls += `.postgain(${num(Math.max(0, Math.min(4, gain)))})`;

    for (let bar = Math.max(0, Math.floor(at)); bar < bars.length && bar < at + length - 1e-6; bar++) {
      const from = Math.max(at, bar);
      const to = Math.min(at + length, bar + 1);
      if (to - from < 1e-6) continue;
      const fileAt = (position: number) => num(Math.min(1, (start + (position - at) * secondsPerBar * speed) / duration));
      const squeeze = from - bar > 1e-6 || bar + 1 - to > 1e-6 ? `.compress(${num(from - bar)}, ${num(to - bar)})` : '';
      bars[bar].push(`s("${r.sample}").begin(${fileAt(from)}).end(${fileAt(to)})${calls}${squeeze}`);
    }
  }
  const code = bars.map((events) => (events.length === 0 ? 'silence' : events.length === 1 ? events[0] : `stack(${events.join(', ')})`));
  if (code.every((c) => c === 'silence')) return 'silence';
  return code.length === 1 ? code[0] : `cat(${code.join(', ')})`;
}
