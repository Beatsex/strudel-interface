import { detectTrackGridKind, masterOf, type AutomationPoint, type AutomationTarget, type ProjectDocument, type TimelineClip, type Track } from '../types/project';
import { AUTOMATION_HELPER, FILTER_RANGE, isModuleTarget, lanesOf, moduleKnob } from './automation';
import { compileTrackGraph, controlsInCode, escapeStr, type CompileMode, type OrbitPlan, KNOB_SIGNALS, type KnobSignals } from './compileGraph';
import { compileRegions } from './compileAudio';
import { compileGridLayers, compileGridToMini } from './compileGrid';
import { clipFades, FADE_HELPER, RAMP_HELPER } from './fades';
import { audioBars, audioRegions, cutOf, rejoinClips } from './splitClip';
import { barQuarters, signatureLabel } from './timeSignature';

export interface CompiledTrackResult {
  trackId: string;
  trackName: string;
  expression: string;
  warnings: string[];
  hasCycle: boolean;
}

/** Where the code of a Clip stands, as offsets into the generated text. */
export interface ClipRange {
  trackId: string;
  clipId: string;
  start: number;
  end: number;
}

/** Generated text and the Clips inside it; the offsets move along as more text is put around it. */
export interface CodePiece {
  code: string;
  clips: ClipRange[];
}

const plain = (code: string): CodePiece => ({ code, clips: [] });

const wrap = (before: string, piece: CodePiece, after: string): CodePiece => ({
  code: before + piece.code + after,
  clips: piece.clips.map((c) => ({ ...c, start: c.start + before.length, end: c.end + before.length })),
});

const join = (pieces: CodePiece[], separator: string): CodePiece =>
  pieces.reduce((all, piece, i) => {
    const next = wrap(all.code + (i ? separator : ''), piece, '');
    return { code: next.code, clips: [...all.clips, ...next.clips] };
  }, plain(''));

export interface CompiledProjectResult {
  cleanCode: string;
  /** The Clips in `cleanCode`; Clips outside the loop or hidden by another have no code. */
  clipRanges: ClipRange[];
  runtimeCode: string;
  runtimeClips: ClipRange[];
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
  // U+2028 and U+2029 end a line in JavaScript too
  return value.replace(/[\r\n\u2028\u2029]+/g, ' ').replace(/\*\//g, '* /');
}

interface ArrangementSegment {
  lengthBars: number;
  piece: CodePiece;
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
  secondsPerBar: number,
  orbits?: OrbitPlan,
): { expression: string; hasCycle: boolean } {
  if (clip.mode === 'audio') {
    const expression = compileRegions(audioRegions(clip), audioBars(clip), secondsPerBar);
    if (expression === 'silence') return { expression, hasCycle: false };
    const res = compileTrackGraph(track, mode, undefined, { kind: 'drums', mini: '', expression }, orbits);
    for (const w of res.warnings) {
      if (!warnings.includes(w)) warnings.push(w);
    }
    return { expression: res.expression, hasCycle: res.hasCycle };
  }
  if (clip.mode === 'code') {
    const raw = clip.rawCode.trim();
    if (raw) warnMixerOverride(track, controlsInCode(raw), warnings);
    return { expression: raw ? `(${raw})${orbits?.explicit ? `.orbit(${orbits.base})` : ''}` : 'silence', hasCycle: false };
  }
  if (clip.mode === 'grid') {
    if (!clip.grid) return { expression: 'silence', hasCycle: false };
    const mini = compileGridToMini(clip.grid);
    if (!mini) return { expression: 'silence', hasCycle: false };
    const res = compileTrackGraph(track, mode, undefined, { kind: clip.grid.kind, mini, layers: compileGridLayers(clip.grid), grid: clip.grid }, orbits);
    for (const w of res.warnings) {
      if (!warnings.includes(w)) warnings.push(w);
    }
    return { expression: res.expression, hasCycle: res.hasCycle };
  }
  const override = clip.mode === 'pattern' && clip.patternOverride.trim() ? clip.patternOverride.trim() : undefined;
  const res = override
    ? compileTrackGraph(track, mode, undefined, { kind: detectTrackGridKind(track), mini: override }, orbits)
    : compileTrackGraph(track, mode, undefined, undefined, orbits);
  for (const w of res.warnings) {
    if (!warnings.includes(w)) warnings.push(w);
  }
  warnMixerOverride(track, res.controls, warnings);
  return { expression: res.expression, hasCycle: res.hasCycle };
}

/**
 * A split half in the Arrangement: `arrange` gives a section its own clock, which moves on by the section's length with
 * every pass. The half has to move on by the whole Clip's length instead, to hit the same alternations and chance.
 */
function cutExpression(expression: string, cut: { from: number; of: number }, bars: number): string {
  if (cut.from === 0 && cut.of === bars) return expression;
  const of = fmtNum(cut.of);
  return `(${expression}).fast(${of}).zoom(${fmtNum(cut.from)}/${of}, ${fmtNum(cut.from + bars)}/${of}).slow(${fmtNum(bars)})`;
}

/** `bars` is the length of the Clip's section in the Arrangement; a Live slot has none. */
function clipPiece(track: Track, clip: TimelineClip, expression: string, bars?: number, ids = [clip.id]): CodePiece {
  let code = expression;
  // A split audio Clip has its cut in the Regions already, unless it is a recording
  const cut = clip.mode === 'audio' && clip.offsetBars === undefined ? null : cutOf(clip);
  if (expression !== 'silence') {
    // A recording repeats as it was played (see the ribbon below), so like a Live slot it only needs the start
    if (cut && clip.offsetBars === undefined && bars !== undefined) code = cutExpression(expression, cut, bars);
    else {
      const early = (clip.offsetBars ?? 0) + (cut?.from ?? 0);
      if (early) code = `(${expression}).early(${fmtNum(early)})`;
    }
  }
  return { code, clips: ids.map((clipId) => ({ trackId: track.id, clipId, start: 0, end: code.length })) };
}

/** The Clip's piece with its fades, when the Arrangement plays `span` bars of it after leaving out the first `skip`. */
function fadePiece(track: Track, clip: TimelineClip, piece: CodePiece, span: number, skip: number, secondsPerBar: number): CodePiece {
  const { fadeIn, fadeOut } = clipFades(clip);
  if ((!fadeIn && !fadeOut) || piece.code === 'silence') return piece;
  // MIDI and OSC notes never pass through the app's own gain stage
  const control = track.output && track.output.target !== 'audio' ? 'velocity' : 'postgain';
  const numbers = [span, skip, clip.lengthBars, fadeIn, fadeOut, secondsPerBar].map(fmtNum).join(', ');
  return wrap('fadeClip(', piece, `, ${numbers}, '${control}')`);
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
  secondsPerBar: number,
  orbits?: OrbitPlan,
): { segments: ArrangementSegment[]; hasCycle: boolean; hasFade: boolean } {
  const windowLength = Math.max(1, windowEnd - windowStart);
  let hasCycle = false;
  let hasFade = false;

  // Split halves are joined up first: the loop may start or end inside a Clip
  const overlappingClips = rejoinClips(track.clips.filter((c) => c.lengthBars > 0).sort((a, b) => a.startBar - b.startBar))
    .filter(({ clip: c }) => c.startBar < windowEnd && c.startBar + c.lengthBars > windowStart);

  if (overlappingClips.length === 0) {
    return { segments: [{ lengthBars: windowLength, piece: plain('silence') }], hasCycle: false, hasFade: false };
  }

  const segments: ArrangementSegment[] = [];
  let cursor = windowStart;

  const compileClipExpr = (clip: TimelineClip, bars: number, ids: string[]): CodePiece => {
    const res = compileClipExpression(track, clip, mode, warnings, secondsPerBar, orbits);
    if (res.hasCycle) hasCycle = true;
    return clipPiece(track, clip, res.expression, bars, ids);
  };

  for (const { clip, ids } of overlappingClips) {
    const clipStart = Math.max(windowStart, clip.startBar);
    const clipEnd = Math.min(windowEnd, clip.startBar + clip.lengthBars);
    if (clipEnd <= cursor) {
      warnings.push(`Clip "${clip.name}" on "${track.name}" is hidden by an overlapping clip.`);
      continue;
    }

    if (clipStart < cursor) {
      warnings.push(`Clip "${clip.name}" on "${track.name}" overlaps an earlier clip and was trimmed.`);
    } else if (clipStart > cursor) {
      segments.push({ lengthBars: clipStart - cursor, piece: plain('silence') });
    }

    const effectiveStart = Math.max(cursor, clipStart);
    const len = clipEnd - effectiveStart;
    if (len > 0) {
      const piece = compileClipExpr(clip, len, ids);
      const faded = fadePiece(track, clip, piece, len, effectiveStart - clip.startBar, secondsPerBar);
      if (faded !== piece) hasFade = true;
      segments.push({ lengthBars: len, piece: faded });
      cursor = clipEnd;
    }
  }

  if (cursor < windowEnd) {
    segments.push({ lengthBars: windowEnd - cursor, piece: plain('silence') });
  }

  return { segments, hasCycle, hasFade };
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
  secondsPerBar: number,
  orbits?: OrbitPlan,
): { piece: CodePiece; hasCycle: boolean } {
  let hasCycle = false;
  const silence = plain('silence');
  const clipAt = (clipId: string | null, from: number): CodePiece => {
    const clip = clipId ? track.clips.find((c) => c.id === clipId) : undefined;
    if (!clip) return silence;
    const res = compileClipExpression(track, clip, mode, warnings, secondsPerBar, orbits);
    if (res.hasCycle) hasCycle = true;
    if (res.expression === 'silence') return silence;
    const piece = clipPiece(track, clip, res.expression);
    return from ? wrap('(', piece, `).late(${fmtNum(from)})`) : piece;
  };
  const current = clipAt(slot?.clipId ?? null, slot?.from ?? 0);
  if (!slot?.queued) return { piece: current, hasCycle };

  // Both sides live in one pattern, so the hand-over is sample-exact however late the eval lands
  const at = fmtNum(slot.queued.at);
  const next = clipAt(slot.queued.clipId, slot.queued.at);
  const parts: CodePiece[] = [];
  if (current !== silence) parts.push(wrap('(', current, `).filterWhen((t) => t < ${at})`));
  if (next !== silence) parts.push(wrap('(', next, `).filterWhen((t) => t >= ${at})`));
  const piece = parts.length === 0 ? silence : parts.length === 1 ? parts[0] : wrap('stack(', join(parts, ', '), ')');
  return { piece, hasCycle };
}

function arrangeSegments(segments: ArrangementSegment[]): CodePiece {
  if (segments.length === 1) return segments[0].piece;
  const entries = segments.map((s) => wrap(`  [${fmtNum(s.lengthBars)}, `, s.piece, ']'));
  return wrap('arrange(\n', join(entries, ',\n'), '\n)');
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

const lineArgs = (points: AutomationPoint[], { from, length }: Automation) =>
  `[${points.map(([bar, value]) => `[${fmtNum(bar)},${fmtNum(value)}]`).join(',')}], ${fmtNum(from)}, ${fmtNum(length)}`;

/** The Track with its automated knobs following their lanes. */
function withKnobSignals(track: Track, automation: Automation): Track {
  const signals: KnobSignals = new Map();
  for (const [target, points] of lanesOf(track)) {
    const knob = moduleKnob(track, target);
    if (!knob) continue;
    const range = `${knob.log ? 'rangex' : 'range'}(${fmtNum(knob.min)}, ${fmtNum(knob.max)})`;
    signals.set(knob.node.id, { ...signals.get(knob.node.id), [knob.param]: `autoLine(${lineArgs(points, automation)}).${range}` });
  }
  return signals.size ? ({ ...track, [KNOB_SIGNALS]: signals } as Track) : track;
}

function wrapMixerChain(piece: CodePiece, track: Track, mode: CompileMode, ownsOrbit: boolean, automation?: Automation): CodePiece {
  if (piece.code === 'silence') return piece;
  const lanes = automation ? lanesOf(track) : [];
  const line = (points: AutomationPoint[]) => lineArgs(points, automation!);
  const pan = lanes.find(([target]) => target === 'pan');
  let chain = mixerChain(track, mode, ownsOrbit, /\.(jux|juxBy|pan)\(/.test(piece.code), pan && `autoLine(${line(pan[1])})`);
  let volume: AutomationPoint[] | undefined;
  for (const [target, points] of lanes) {
    // A knob's lane is written where its Module is
    if (isModuleTarget(target)) continue;
    if (target === 'volume') volume = points;
    else if (target === 'lpf' || target === 'hpf') chain += `.${target}(autoLine(${line(points)}).rangex(${FILTER_RANGE[target].join(', ')}))`;
    else if (target !== 'pan') chain += `.${target}(autoLine(${line(points)}))`;
  }
  const mixed = wrap('', piece, chain);
  if (!volume) return wrap('', mixed, outputChain(track));
  // MIDI and OSC notes never pass through the app's own gain stage
  const control = track.output && track.output.target !== 'audio' ? 'velocity' : 'postgain';
  return wrap('autoVolume(', mixed, `, ${line(volume)}, ${fmtNum(automation!.barSeconds)}, '${control}')` + outputChain(track));
}

/** The bars the Arrangement plays. Live mode has no timeline, so nothing to automate. */
interface Automation {
  from: number;
  length: number;
  barSeconds: number;
}

/**
 * `ownsOrbit`: the patch already put `.orbit(n)` on its branches, and an outer one would overwrite them.
 * `ownsPan`: the patch places sounds left and right itself (`.jux()`, ping-pong), so the mixer shifts them all.
 */
function mixerChain(track: Track, mode: CompileMode, ownsOrbit: boolean, ownsPan: boolean, panLine?: string): string {
  const orbit = ownsOrbit ? '' : `.orbit(${track.orbit})`;

  if (mode === 'clean') {
    let out = '';
    if (Math.abs(track.mixer.gain - 1) > 0.005) {
      out += `.gain(${fmtNum(track.mixer.gain)})`;
    }
    if (panLine) {
      out += ownsPan ? `.keep(pan(0.5)).add(pan(${panLine}.sub(0.5)))` : `.pan(${panLine})`;
    } else if (Math.abs(track.mixer.pan - 0.5) > 0.005) {
      out += ownsPan ? `.keep(pan(0.5)).add(pan(${fmtNum(track.mixer.pan - 0.5)}))` : `.pan(${fmtNum(track.mixer.pan)})`;
    }
    out += orbit;
    return out;
  }

  // Runtime mode: always attach live ref()-backed gain & pan plus orbit & analyser ID
  // so mute/solo/fader/pan changes take effect instantaneously with zero re-evaluation.
  const safeId = escapeStr(track.id);
  const pan = panLine ?? `uiPan('${safeId}', ${fmtNum(track.mixer.pan)})`;
  return `.gain(uiGain('${safeId}', ${fmtNum(track.mixer.gain)}))${ownsPan ? `.keep(pan(0.5)).add(pan(-0.5)).add(pan(${pan}))` : `.pan(${pan})`}${orbit}.analyze('${safeId}')`;
}

const SYNTH_NAMES = /^(sbd|sine|sawtooth|saw|square|sqr|triangle|tri|supersaw|pulse|user|one|white|pink|brown|crackle|bytebeat|z_\w+)$/;

/**
 * A bank prefixes every sound, so a synth in a banked pattern (`sbd` with `RolandTR909`) names a sound that
 * does not exist. The app falls back to the plain synth (bankFallback.ts); elsewhere an alias does the same.
 */
function synthsInBanks(blocks: string[]): string[] {
  const aliases = new Set<string>();
  for (const code of blocks) {
    const banks = [...code.matchAll(/\.bank\('(\w+)'\)/g)].map((m) => m[1]);
    const words = [...code.matchAll(/\bs\("([^"]*)"\)/g)].flatMap((m) => m[1].split(/\W+/));
    for (const name of words) if (SYNTH_NAMES.test(name)) for (const bank of banks) aliases.add(`soundAlias('${name}', '${`${bank}_${name}`.toLowerCase()}')`);
  }
  return [...aliases];
}

function compileSingleMode(project: ProjectDocument, mode: CompileMode, live?: Record<string, LiveSlot>): {
  piece: CodePiece;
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
  const cpm = project.bpm / barQuarters(project.beatsPerCycle);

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
  const orbitPlanFor = (track: Track): OrbitPlan | undefined => {
    const probe = compileTrackGraph(track, 'clean', undefined, undefined, { base: track.orbit, alloc: (i) => -1 - i });
    if (!probe.orbitsApplied) return undefined;
    const extras: number[] = [];
    return { base: track.orbit, alloc: (i) => (extras[i] ??= nextExtraOrbit++), explicit: true };
  };

  const trackResults: CompiledTrackResult[] = [];
  const activeTrackBlocks: CodePiece[] = [];
  const usedLabels = new Set<string>();
  let usesFades = false;
  let usesAutomation = false;
  let usesVolumeRamps = false;

  for (const track of project.tracks) {
    const trackWarnings = duckWarnings(track);
    const automation = live ? undefined : { from: windowStart, length: loopLength, barSeconds: 60 / cpm };
    const source = automation ? withKnobSignals(track, automation) : track;
    const orbits = orbitPlanFor(source);
    let arranged: CodePiece;
    let hasCycle: boolean;
    if (live) {
      ({ piece: arranged, hasCycle } = liveTrackExpression(track, live[track.id], mode, trackWarnings, 60 / cpm, orbits));
      warnings.push(...trackWarnings);
    } else {
      const built = buildTrackSegments(source, windowStart, windowEnd, mode, trackWarnings, 60 / cpm, orbits);
      warnings.push(...trackWarnings);
      hasCycle = built.hasCycle;
      usesFades ||= built.hasFade;
      arranged = arrangeSegments(built.segments);
      // Patterns run on when the song repeats; a recording has to repeat as it was played
      if (arranged.code !== 'silence' && track.clips.some((c) => c.offsetBars !== undefined)) arranged = wrap('', arranged, `.ribbon(0, ${fmtNum(loopLength)})`);
    }

    const withMixer = wrapMixerChain(arranged, track, mode, Boolean(orbits), automation);
    if (automation && withMixer.code !== 'silence') {
      const targets = lanesOf(track).map(([target]) => target);
      usesAutomation ||= targets.length > 0;
      usesVolumeRamps ||= targets.includes('volume' satisfies AutomationTarget);
    }

    trackResults.push({
      trackId: track.id,
      trackName: track.name,
      expression: withMixer.code,
      warnings: trackWarnings,
      hasCycle,
    });

    if (withMixer.code !== 'silence') {
      if (mode === 'clean') {
        const label = makeUniqueTrackLabel(track, usedLabels, hasAnySolo);
        const visual = project.exportVisuals ? '._punchcard()' : '';
        activeTrackBlocks.push(wrap(`${label}: `, withMixer, visual));
      } else {
        const label = track.name
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '_')
          .replace(/^_+|_+$/g, '') || track.id.replace(/[^a-z0-9_]+/gi, '_');
        activeTrackBlocks.push(wrap(`  // ${sanitizeComment(track.name)} (orbit ${track.orbit})\n  `, withMixer, ` /* ${label} */`));
      }
    }
  }

  const customSampleLines: string[] = [];
  for (const src of project.customSamples ?? []) {
    if (src.kind === 'url' && src.url.trim()) {
      customSampleLines.push(`samples('${escapeStr(src.url.trim())}')`);
    } else if (src.kind === 'file' && mode === 'clean') {
      customSampleLines.push(
        `// Local sample "${sanitizeComment(src.name)}" (${sanitizeComment(src.fileName)})${typeof src.root === 'number' ? `, root note ${Math.round(src.root)}` : ''} - host via strudel.json or github: to play on strudel.cc`,
      );
    }
  }

  // Use ASCII punctuation so strudel.cc's atob() hash decoder never produces mojibake
  const headerLines = [
    `// ${sanitizeComment(project.name)} - ${project.bpm} BPM (${signatureLabel(project)}) | Bars ${windowStart + 1}-${windowEnd}`,
    `setcpm(${fmtNum(cpm)})`,
    ...customSampleLines,
  ];

  if (mode === 'clean') headerLines.push(...synthsInBanks(activeTrackBlocks.map((b) => b.code)));

  const hydra = project.hydraCode?.trim();
  // The app shows the sketch itself (hydraView.ts), so a mistake in it cannot stop the music
  if (hydra && mode === 'clean') {
    headerLines.push('', '// Hydra visuals', 'await initHydra({ detectAudio: true })', hydra);
  }
  if (project.multiChannelOrbits && mode === 'clean') {
    headerLines.push('// Multi-channel orbits: enable "Multi Channel Orbits" in the strudel.cc settings');
  }
  const master = masterOf(project);
  if (mode === 'clean') {
    const appOnly = [master.clip && 'soft clipper', Math.abs(master.width - 1) > 0.005 && 'stereo width', master.limit && 'limiter'].filter(Boolean);
    if (appOnly.length > 0) headerLines.push(`// The master ${appOnly.join(' and ')} only run${appOnly.length === 1 ? 's' : ''} in Strudel Interface`);
    // A held note's fade ramp is relative to its level, and superdough reads a level of 0 as 1
    const gain = usesFades || usesVolumeRamps ? Math.max(0.001, master.gain) : master.gain;
    if (Math.abs(master.gain - 1) > 0.005) headerLines.push(`all(x => x.mul(postgain(${fmtNum(gain)})))`);
  }
  if (usesFades || usesVolumeRamps) headerLines.push('', RAMP_HELPER);
  if (usesFades) headerLines.push('', FADE_HELPER);
  if (usesAutomation) headerLines.push('', AUTOMATION_HELPER);
  headerLines.push('');

  let body: CodePiece;
  if (activeTrackBlocks.length === 0) {
    body = plain('silence');
  } else if (mode === 'clean') {
    body = join(activeTrackBlocks, '\n\n');
  } else {
    body = wrap('stack(\n', join(activeTrackBlocks, ',\n\n'), '\n)');
  }

  return {
    piece: wrap(headerLines.join('\n'), body, '\n'),
    tracks: trackResults,
    warnings,
    loopLength,
  };
}

/** A single Track's expression with the helpers it calls, which the Project's program defines at its top. */
export function withHelpers(expression: string): string {
  const volume = expression.includes('autoVolume(');
  const fades = expression.includes('fadeClip(');
  const helpers = [(volume || fades) && RAMP_HELPER, fades && FADE_HELPER, (volume || expression.includes('autoLine(')) && AUTOMATION_HELPER];
  return [...helpers.filter(Boolean), expression].join('\n');
}

export function compileProject(project: ProjectDocument): CompiledProjectResult {
  const clean = compileSingleMode(project, 'clean');
  const runtime = compileSingleMode(project, 'runtime');

  return {
    cleanCode: clean.piece.code,
    clipRanges: clean.piece.clips,
    runtimeCode: runtime.piece.code,
    runtimeClips: runtime.piece.clips,
    tracks: runtime.tracks,
    cleanTracks: clean.tracks,
    warnings: runtime.warnings,
    loopLength: runtime.loopLength,
  };
}

/** Runtime code for live performance mode: each track loops its launched clip instead of the arrangement. */
export function compileLiveRuntime(project: ProjectDocument, slots: Record<string, LiveSlot>): CodePiece {
  return compileSingleMode(project, 'runtime', slots).piece;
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
