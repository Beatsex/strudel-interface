import type { TimelineClip } from '../types/project';

/** The Clip's fades in bars, as they play: never longer than the Clip, and the fade-in goes first. */
export function clipFades(clip: Pick<TimelineClip, 'lengthBars' | 'fadeInBars' | 'fadeOutBars'>): { fadeIn: number; fadeOut: number } {
  const within = (value: unknown, max: number) => (typeof value === 'number' && value > 0 ? Math.min(value, Math.max(0, max)) : 0);
  const fadeIn = within(clip.fadeInBars, clip.lengthBars);
  return { fadeIn, fadeOut: within(clip.fadeOutBars, clip.lengthBars - fadeIn) };
}

/**
 * Written into the program of a Project that uses fades, so the code also runs on strudel.cc.
 * Each note starts at the level the fade has there. A note that is held on gets one straight ramp per bend of the fade
 * on top (RAMP_HELPER), because a value of the note itself never moves again.
 */
export const RAMP_HELPER = `// Sets a note's level and, when the line bends while it sounds, ramps it (the same thing the Mod Envelope uses)
const rampNote = (hap, control, level, bendsAt, barSeconds, id) => {
  const bars = Number(hap.duration.valueOf())
  const bends = bendsAt.filter((t) => t > 0 && t < bars)
  const points = [0, ...[...new Set(bends)].sort((a, b) => a - b), bars]
  // Silent all the way through: 0, not the tiny level a ramp needs to start from
  const silent = points.every((t) => level(t) === 0)
  const start = silent ? 0 : Math.max(0.001, level(0))
  // Strudel sends a MIDI note with velocity 0.9 when none is given
  const given = hap.value[control] ?? (control === 'velocity' ? 0.9 : 1)
  const value = { ...hap.value, [control]: given * start }
  // A muted note gets no ramp: superdough reads a level of 0 as 1 and would turn it up
  if (control === 'postgain' && given && start) {
    const slopes = points.slice(1).map((t, i) => (level(t) - level(points[i])) / (t - points[i] || 1))
    slopes.forEach((slope, i) => {
      const change = (slope - (slopes[i + 1] ?? 0)) * points[i + 1]
      if (Math.abs(change) < 0.01) return
      const env = { ...value.env, __ids: new Set(value.env?.__ids) }
      env.__ids.add(id + i)
      env[id + i] = { control, attack: points[i + 1] * barSeconds, decay: 0, sustain: 1, release: 0, depth: change / start }
      value.env = env
    })
  }
  return hap.withValue(() => value)
};`;

/** Needs RAMP_HELPER before it. */
export const FADE_HELPER = `// fadeClip(pattern, bars it plays, Clip bars before them, Clip bars, fade-in, fade-out, seconds per bar, control)
const fadeClip = (pattern, span, skip, length, fadeIn, fadeOut, barSeconds, control) => {
  const level = (bar) => Math.max(0, Math.min(1, fadeIn ? bar / fadeIn : 1, fadeOut ? (length - bar) / fadeOut : 1))
  return pattern.withHap((hap) => {
    if (!hap.whole || typeof hap.value !== 'object') return hap
    const at = skip + ((Number(hap.whole.begin.valueOf()) % span) + span) % span
    const bends = [fadeIn, length - fadeOut, length].map((bar) => bar - at)
    return rampNote(hap, control, (t) => level(at + t), bends, barSeconds, 'fade')
  })
};`;
