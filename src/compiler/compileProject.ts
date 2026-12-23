import { detectTrackGridKind, type ProjectDocument, type TimelineClip, type Track } from '../types/project';
import { compileTrackGraph, controlsInCode, escapeStr, type CompileMode, type DuckOrbits, type OrbitPlan } from './compileGraph';
import { compileGridLayers, compileGridToMini } from './compileGrid';

export interface CompiledTrackResult {
  trackId: string;
  trackName: string;
  expression: string;
  warnings: string[];
  hasCycle: boolean;
}

export interface CompiledProjectResult {
  cleanCode: string;
  runtimeCode: string;
  tracks: CompiledTrackResult[];
  /** Per-track expressions as exported (no UI gain/pan hooks or analyzers). */
  cleanTracks: CompiledTrackResult[];
  warnings: string[];
  loopLength: number;
}

function fmtNum(val: number): string {
  const rounded = Math.round(val * 1000) / 1000;
  return String(rounded);
}

function sanitizeComment(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').replace(/\*\//g, '* /');
}

interface ArrangementSegment {
  lengthBars: number;
  expression: string;
}

// The mixer strip appends .gain()/.pan() last, which overwrites any value the patch set itself
function warnMixerOverride(track: Track, controls: string[], warnings: string[]): void {
  const hit = controls.filter((c) => c === 'gain' || c === 'pan');
  if (hit.length === 0) return;
  const w = `"${track.name}" sets ${hit.map((c) => `.${c}()`).join(' and ')} in its patch or clip code. The track's mixer fader overwrites it.`;
  if (!warnings.includes(w)) warnings.push(w);
}

/** One clip's pattern expression (without mixer chain), as it plays inside the arrangement or a live slot. */
function compileClipExpression(
  track: Track,
  clip: TimelineClip,
  mode: CompileMode,
  warnings: string[],
  orbits?: OrbitPlan,
  duckOrbits?: DuckOrbits,
): { expression: string; hasCycle: boolean } {
  if (clip.mode === 'code') {
    const raw = clip.rawCode.trim();
    if (raw) warnMixerOverride(track, controlsInCode(raw), warnings);
    return { expression: raw ? `(${raw})${orbits?.explicit ? `.orbit(${orbits.base})` : ''}` : 'silence', hasCycle: false };
  }
  if (clip.mode === 'grid') {
    if (!clip.grid) return { expression: 'silence', hasCycle: false };
    const mini = compileGridToMini(clip.grid);
    if (!mini) return { expression: 'silence', hasCycle: false };
    const banked = Boolean(track.nodes.find((n) => n.type === 'drumPattern')?.params.bank?.trim());
    const layers = compileGridLayers(clip.grid, { banked, seedBase: track.orbit * 100 });
    const res = compileTrackGraph(track, mode, undefined, { kind: clip.grid.kind, mini, layers }, orbits, duckOrbits);
    for (const w of res.warnings) {
      if (!warnings.includes(w)) warnings.push(w);
    }
    return { expression: res.expression, hasCycle: res.hasCycle };
  }
  const override = clip.mode === 'pattern' && clip.patternOverride.trim() ? clip.patternOverride.trim() : undefined;
  const res = override
    ? compileTrackGraph(track, mode, undefined, { kind: detectTrackGridKind(track), mini: override }, orbits, duckOrbits)
    : compileTrackGraph(track, mode, undefined, undefined, orbits, duckOrbits);
  for (const w of res.warnings) {
    if (!warnings.includes(w)) warnings.push(w);
  }
  warnMixerOverride(track, res.controls, warnings);
  return { expression: res.expression, hasCycle: res.hasCycle };
}

/**
 * A clip's pattern as it sounds from `offset` bars into the clip, for `length` bars. `arrange` plays each
 * section on a clock of its own that starts at the section, so a clip cut at its start has to be shifted.
 * A grid that does not fit the length a whole number of times also has to restart on each pass of the loop.
 */
function fromClipBar(expression: string, clip: TimelineClip, offset: number, length: number): string {
  if (expression === 'silence') return expression;
  const period = clip.mode === 'grid' ? clip.grid?.bars : undefined;
  if (period && length % period !== 0) return `${expression}.ribbon(${fmtNum(offset)}, ${fmtNum(length)})`;
  return (period ? offset % period : offset) > 0 ? `${expression}.early(${fmtNum(offset)})` : expression;
}

/**
 * Slice a track's clips onto [windowStart, windowEnd), clamping overlaps cleanly
 * and inserting `silence` gaps where no clip is active.
 */
function buildTrackSegments(
  track: Track,
  windowStart: number,
  windowEnd: number,
  mode: CompileMode,
  warnings: string[],
  orbits?: OrbitPlan,
  duckOrbits?: DuckOrbits,
): { segments: ArrangementSegment[]; hasCycle: boolean } {
  const windowLength = Math.max(1, windowEnd - windowStart);
  let hasCycle = false;

  const overlappingClips = track.clips
    .filter((c) => c.lengthBars > 0 && c.startBar < windowEnd && c.startBar + c.lengthBars > windowStart)
    .sort((a, b) => a.startBar - b.startBar);

  if (overlappingClips.length === 0) {
    return { segments: [{ lengthBars: windowLength, expression: 'silence' }], hasCycle: false };
  }

  const segments: ArrangementSegment[] = [];
  let cursor = windowStart;

  const compileClipExpr = (clip: TimelineClip): string => {
    const res = compileClipExpression(track, clip, mode, warnings, orbits, duckOrbits);
    if (res.hasCycle) hasCycle = true;
    return res.expression;
  };

  for (const clip of overlappingClips) {
    const clipStart = Math.max(windowStart, clip.startBar);
    const clipEnd = Math.min(windowEnd, clip.startBar + clip.lengthBars);
    if (clipEnd <= cursor) {
      warnings.push(`Clip "${clip.name}" on "${track.name}" is hidden by an overlapping clip.`);
      continue;
    }

    if (clipStart < cursor) {
      warnings.push(`Clip "${clip.name}" on "${track.name}" overlaps an earlier clip and was trimmed.`);
    } else if (clipStart > cursor) {
      segments.push({ lengthBars: clipStart - cursor, expression: 'silence' });
    }

    const effectiveStart = Math.max(cursor, clipStart);
    const len = clipEnd - effectiveStart;
    if (len > 0) {
      segments.push({ lengthBars: len, expression: fromClipBar(compileClipExpr(clip), clip, effectiveStart - clip.startBar, len) });
      cursor = clipEnd;
    }
  }

  if (cursor < windowEnd) {
    segments.push({ lengthBars: windowEnd - cursor, expression: 'silence' });
  }

  return { segments, hasCycle };
}

/** One track's slot in live performance mode. */
export interface LiveSlot {
  /** Clip looping now (null = stopped); its first bar lands on absolute cycle `from`. */
  clipId: string | null;
  from: number;
  /** A launch or stop that takes over at absolute cycle `at` (a bar line). */
  queued?: { clipId: string | null; at: number };
}

function liveTrackExpression(
  track: Track,
  slot: LiveSlot | undefined,
  mode: CompileMode,
  warnings: string[],
  orbits?: OrbitPlan,
  duckOrbits?: DuckOrbits,
): { expression: string; hasCycle: boolean } {
  let hasCycle = false;
  const clipAt = (clipId: string | null, from: number): string => {
    const clip = clipId ? track.clips.find((c) => c.id === clipId) : undefined;
    if (!clip) return 'silence';
    const res = compileClipExpression(track, clip, mode, warnings, orbits, duckOrbits);
    if (res.hasCycle) hasCycle = true;
    if (res.expression === 'silence') return 'silence';
    return from ? `(${res.expression}).late(${fmtNum(from)})` : res.expression;
  };
  const current = clipAt(slot?.clipId ?? null, slot?.from ?? 0);
  if (!slot?.queued) return { expression: current, hasCycle };

  // Both sides live in one pattern, so the hand-over is sample-exact however late the eval lands
  const at = fmtNum(slot.queued.at);
  const next = clipAt(slot.queued.clipId, slot.queued.at);
  const parts: string[] = [];
  if (current !== 'silence') parts.push(`(${current}).filterWhen((t) => t < ${at})`);
  if (next !== 'silence') parts.push(`(${next}).filterWhen((t) => t >= ${at})`);
  const expression = parts.length === 0 ? 'silence' : parts.length === 1 ? parts[0] : `stack(${parts.join(', ')})`;
  return { expression, hasCycle };
}

function arrangeSegments(segments: ArrangementSegment[]): string {
  if (segments.length === 1) return segments[0].expression;
  const entries = segments.map((s) => `  [${fmtNum(s.lengthBars)}, ${s.expression}]`).join(',\n');
  return `arrange(\n${entries}\n)`;
}

const JS_RESERVED = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default',
  'delete', 'do', 'else', 'enum', 'export', 'extends', 'false', 'finally', 'for',
  'function', 'if', 'import', 'in', 'instanceof', 'let', 'new', 'null', 'return',
  'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var', 'void',
  'while', 'with', 'yield', 'await', 'static',
]);

function makeUniqueTrackLabel(
  track: Track,
  used: Set<string>,
  hasAnySolo: boolean,
): string {
  let base = track.name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!base || /^[0-9]/.test(base) || JS_RESERVED.has(base)) {
    base = `t_${base || 'track'}`;
  }
  // Strudel label conventions: `_name:` mutes; `Sname:` solos when any track is soloed
  const prefix =
    hasAnySolo && track.mixer.solo
      ? 'S'
      : track.mixer.muted
        ? '_'
        : '';

  let candidate = `${prefix}${base}`;
  let suffix = 2;
  while (used.has(candidate)) {
    candidate = `${prefix}${base}_${suffix}`;
    suffix += 1;
  }
  used.add(candidate);
  return candidate;
}

/** Route a track's events to WebMIDI or OSC instead of (or in place of) superdough audio. */
function outputChain(track: Track): string {
  const out = track.output;
  if (!out || out.target === 'audio') return '';
  if (out.target === 'osc') return '.osc()';
  const ch = Math.max(1, Math.min(16, Math.round(out.midiChannel ?? 1)));
  const port = out.midiPort?.trim();
  return `.midichan(${ch}).midi(${port ? `'${escapeStr(port)}'` : ''})`;
}

function wrapMixerChain(expr: string, track: Track, mode: CompileMode, ownsOrbit: boolean): string {
  if (expr === 'silence') {
    return 'silence';
  }
  return wrapMixerChainInner(expr, track, mode, ownsOrbit) + outputChain(track);
}

/** `.pan()` for the mixer strip. `jux` works by panning each side, so there the strip shifts that instead of replacing it. */
function panCall(expr: string, pan: string): string {
  return /\.jux(By)?\(/.test(expr) ? `.keep(pan(0.5)).add(pan(${pan})).sub(pan(0.5))` : `.pan(${pan})`;
}

/** `ownsOrbit`: the patch already put `.orbit(n)` on its branches, and an outer one would overwrite them. */
function wrapMixerChainInner(expr: string, track: Track, mode: CompileMode, ownsOrbit: boolean): string {
  const orbit = ownsOrbit ? '' : `.orbit(${track.orbit})`;

  if (mode === 'clean') {
    // Always written: Strudel's default gain is 0.8, not 1
    let out = `${expr}.gain(${fmtNum(track.mixer.gain)})`;
    if (Math.abs(track.mixer.pan - 0.5) > 0.005) {
      out += panCall(expr, fmtNum(track.mixer.pan));
    }
    out += orbit;
    return out;
  }

  // Runtime mode: always attach live ref()-backed gain & pan plus orbit & analyser ID
  // so mute/solo/fader/pan changes take effect instantaneously with zero re-evaluation.
  const safeId = escapeStr(track.id);
  return `${expr}.gain(uiGain('${safeId}', ${fmtNum(track.mixer.gain)}))${panCall(expr, `uiPan('${safeId}', ${fmtNum(track.mixer.pan)})`)}${orbit}.analyze('${safeId}')`;
}

function compileSingleMode(project: ProjectDocument, mode: CompileMode, live?: Record<string, LiveSlot>): {
  code: string;
  tracks: CompiledTrackResult[];
  warnings: string[];
  loopLength: number;
} {
  const warnings: string[] = [];
  const windowStart = project.loopEnabled ? Math.max(0, project.loopStart) : 0;
  const windowEnd = project.loopEnabled
    ? Math.max(windowStart + 1, project.loopEnd)
    : Math.max(1, project.totalBars);
  const loopLength = windowEnd - windowStart;

  const hasAnySolo = project.tracks.some((t) => t.mixer.solo);
  const cpm = project.bpm / Math.max(1, project.beatsPerCycle);

  // Sidechain ducking only works on an orbit another track actually plays on
  const orbitsInUse = new Set(project.tracks.map((t) => t.orbit));
  const duckWarnings = (track: Track): string[] => {
    const found: string[] = [];
    for (const node of track.nodes) {
      if (node.type !== 'duck' || node.bypassed) continue;
      const target = Math.max(1, Math.round(node.params.duckTarget ?? 2));
      if (target === track.orbit) {
        found.push(`"${node.label}" on "${track.name}" ducks its own orbit ${target}. Pick another track's orbit.`);
      } else if (!orbitsInUse.has(target)) {
        found.push(`"${node.label}" on "${track.name}" ducks orbit ${target}, but no track plays on it.`);
      }
    }
    return found;
  };

  // Parallel branches with their own delay/reverb get extra orbits above every track's own
  let nextExtraOrbit = Math.max(0, ...project.tracks.map((t) => t.orbit)) + 1;
  const orbitPlanFor = (track: Track): (OrbitPlan & { extras: number[] }) | undefined => {
    const probe = compileTrackGraph(track, 'clean', undefined, undefined, { base: track.orbit, alloc: (i) => -1 - i });
    if (!probe.orbitsApplied) return undefined;
    const extras = probe.extraOrbits.map(() => nextExtraOrbit++);
    return { base: track.orbit, alloc: (i) => (extras[i] ??= nextExtraOrbit++), explicit: true, extras };
  };

  // Planned for every track up front, because a duck has to name the extra orbits of a later track too
  const plans = new Map(project.tracks.map((t) => [t.id, orbitPlanFor(t)]));
  const duckOrbits: DuckOrbits = new Map();
  for (const t of project.tracks) {
    duckOrbits.set(t.orbit, [...new Set([...(duckOrbits.get(t.orbit) ?? [t.orbit]), ...(plans.get(t.id)?.extras ?? [])])]);
  }

  const trackResults: CompiledTrackResult[] = [];
  const activeTrackBlocks: string[] = [];
  const usedLabels = new Set<string>();

  for (const track of project.tracks) {
    const trackWarnings = duckWarnings(track);
    const orbits = plans.get(track.id);
    let arrangedExpr: string;
    let hasCycle: boolean;
    if (live) {
      ({ expression: arrangedExpr, hasCycle } = liveTrackExpression(track, live[track.id], mode, trackWarnings, orbits, duckOrbits));
      warnings.push(...trackWarnings);
    } else {
      const built = buildTrackSegments(track, windowStart, windowEnd, mode, trackWarnings, orbits, duckOrbits);
      warnings.push(...trackWarnings);
      hasCycle = built.hasCycle;
      arrangedExpr = arrangeSegments(built.segments);
    }


    const withMixer = wrapMixerChain(arrangedExpr, track, mode, Boolean(orbits));

    trackResults.push({
      trackId: track.id,
      trackName: track.name,
      expression: withMixer,
      warnings: trackWarnings,
      hasCycle,
    });

    if (withMixer !== 'silence') {
      if (mode === 'clean') {
        const label = makeUniqueTrackLabel(track, usedLabels, hasAnySolo);
        const visual = project.exportVisuals ? '._punchcard()' : '';
        activeTrackBlocks.push(`${label}: ${withMixer}${visual}`);
      } else {
        const label = track.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '') || track.id.replace(/[^a-z0-9_]+/gi, '_');
        activeTrackBlocks.push(`  // ${sanitizeComment(track.name)} (orbit ${track.orbit})\n  ${withMixer} /* ${label} */`);
      }
    }
  }

  const customSampleLines: string[] = [];
  for (const src of project.customSamples ?? []) {
    if (src.kind === 'url' && src.url.trim()) {
      customSampleLines.push(`samples('${escapeStr(src.url.trim())}')`);
    } else if (src.kind === 'file' && mode === 'clean') {
      customSampleLines.push(
        `// Local sample "${sanitizeComment(src.name)}" (${sanitizeComment(src.fileName)}) - host via strudel.json or github: to play on strudel.cc`,
      );
    }
  }

  // Use ASCII punctuation so strudel.cc's atob() hash decoder never produces mojibake
  const headerLines = [
    `// ${sanitizeComment(project.name)} - ${project.bpm} BPM (${project.beatsPerCycle}/4) | Bars ${windowStart + 1}-${windowEnd}`,
    `setcpm(${fmtNum(cpm)})`,
    ...customSampleLines,
  ];

  const hydra = project.hydraCode?.trim();
  if (hydra) {
    headerLines.push('', '// Hydra visuals', 'await initHydra({ detectAudio: true })', hydra);
  }
  if (project.multiChannelOrbits && mode === 'clean') {
    headerLines.push('// Multi-channel orbits: enable "Multi Channel Orbits" in the strudel.cc settings');
  }
  headerLines.push('');

  let body: string;
  if (activeTrackBlocks.length === 0) {
    body = 'silence';
  } else if (mode === 'clean') {
    body = activeTrackBlocks.join('\n\n');
  } else if (activeTrackBlocks.length === 1) {
    body = `stack(\n${activeTrackBlocks[0]}\n)`;
  } else {
    body = `stack(\n${activeTrackBlocks.join(',\n\n')}\n)`;
  }

  return {
    code: `${headerLines.join('\n')}${body}\n`,
    tracks: trackResults,
    warnings,
    loopLength,
  };
}

export function compileProject(project: ProjectDocument): CompiledProjectResult {
  const clean = compileSingleMode(project, 'clean');
  const runtime = compileSingleMode(project, 'runtime');

  return {
    cleanCode: clean.code,
    runtimeCode: runtime.code,
    tracks: runtime.tracks,
    cleanTracks: clean.tracks,
    warnings: runtime.warnings,
    loopLength: runtime.loopLength,
  };
}

/** Runtime code for live performance mode: each track loops its launched clip instead of the arrangement. */
export function compileLiveRuntime(project: ProjectDocument, slots: Record<string, LiveSlot>): string {
  return compileSingleMode(project, 'runtime', slots).code;
}

/**
 * Build a UTF-8-safe https://strudel.cc/#<base64> share URL for the clean compiled Strudel code.
 */
export function buildStrudelUrl(cleanCode: string): string {
  const bytes = new TextEncoder().encode(cleanCode);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return `https://strudel.cc/#${encodeURIComponent(btoa(binary))}`;
}
