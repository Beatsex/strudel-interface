import { detectTrackGridKind, type ProjectDocument, type TimelineClip, type Track } from '../types/project';
import { compileTrackGraph, controlsInCode, escapeStr, type CompileMode } from './compileGraph';
import { compileGridToMini } from './compileGrid';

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

  // The mixer strip appends .gain()/.pan() last, which overwrites any value the patch set itself
  const warnMixerOverride = (controls: string[]): void => {
    const hit = controls.filter((c) => c === 'gain' || c === 'pan');
    if (hit.length === 0) return;
    const w = `"${track.name}" sets ${hit.map((c) => `.${c}()`).join(' and ')} in its patch or clip code. The track's mixer fader overwrites it.`;
    if (!warnings.includes(w)) warnings.push(w);
  };

  const compileClipExpr = (clip: TimelineClip): string => {
    if (clip.mode === 'code') {
      const raw = clip.rawCode.trim();
      if (raw) warnMixerOverride(controlsInCode(raw));
      return raw ? `(${raw})` : 'silence';
    }
    if (clip.mode === 'grid') {
      if (!clip.grid) return 'silence';
      const mini = compileGridToMini(clip.grid);
      if (!mini) return 'silence';
      const res = compileTrackGraph(track, mode, undefined, {
        kind: clip.grid.kind,
        mini,
      });
      if (res.hasCycle) hasCycle = true;
      for (const w of res.warnings) {
        if (!warnings.includes(w)) warnings.push(w);
      }
      return res.expression;
    }
    const override = clip.mode === 'pattern' && clip.patternOverride.trim() ? clip.patternOverride.trim() : undefined;
    const res = override
      ? compileTrackGraph(track, mode, undefined, {
          kind: detectTrackGridKind(track),
          mini: override,
        })
      : compileTrackGraph(track, mode);
    if (res.hasCycle) hasCycle = true;
    for (const w of res.warnings) {
      if (!warnings.includes(w)) warnings.push(w);
    }
    warnMixerOverride(res.controls);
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
      segments.push({ lengthBars: len, expression: compileClipExpr(clip) });
      cursor = clipEnd;
    }
  }

  if (cursor < windowEnd) {
    segments.push({ lengthBars: windowEnd - cursor, expression: 'silence' });
  }

  return { segments, hasCycle };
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

function wrapMixerChain(expr: string, track: Track, mode: CompileMode): string {
  if (expr === 'silence') {
    return 'silence';
  }
  return wrapMixerChainInner(expr, track, mode) + outputChain(track);
}

function wrapMixerChainInner(expr: string, track: Track, mode: CompileMode): string {

  if (mode === 'clean') {
    let out = expr;
    if (Math.abs(track.mixer.gain - 1) > 0.005) {
      out += `.gain(${fmtNum(track.mixer.gain)})`;
    }
    if (Math.abs(track.mixer.pan - 0.5) > 0.005) {
      out += `.pan(${fmtNum(track.mixer.pan)})`;
    }
    out += `.orbit(${track.orbit})`;
    return out;
  }

  // Runtime mode: always attach live ref()-backed gain & pan plus orbit & analyser ID
  // so mute/solo/fader/pan changes take effect instantaneously with zero re-evaluation.
  const safeId = escapeStr(track.id);
  return `${expr}.gain(uiGain("${safeId}", ${fmtNum(track.mixer.gain)})).pan(uiPan("${safeId}", ${fmtNum(track.mixer.pan)})).orbit(${track.orbit}).analyze("${safeId}")`;
}

function compileSingleMode(project: ProjectDocument, mode: CompileMode): {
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
  for (const track of project.tracks) {
    for (const node of track.nodes) {
      if (node.type !== 'duck' || node.bypassed) continue;
      const target = Math.max(1, Math.round(node.params.duckTarget ?? 2));
      if (target === track.orbit) {
        warnings.push(`"${node.label}" on "${track.name}" ducks its own orbit ${target}. Pick another track's orbit.`);
      } else if (!orbitsInUse.has(target)) {
        warnings.push(`"${node.label}" on "${track.name}" ducks orbit ${target}, but no track plays on it.`);
      }
    }
  }

  const trackResults: CompiledTrackResult[] = [];
  const activeTrackBlocks: string[] = [];
  const usedLabels = new Set<string>();

  for (const track of project.tracks) {
    const trackWarnings: string[] = [];
    const { segments, hasCycle } = buildTrackSegments(track, windowStart, windowEnd, mode, trackWarnings);
    warnings.push(...trackWarnings);

    let arrangedExpr: string;
    if (segments.length === 1) {
      arrangedExpr = segments[0].expression;
    } else {
      const entries = segments.map((s) => `  [${fmtNum(s.lengthBars)}, ${s.expression}]`).join(',\n');
      arrangedExpr = `arrange(\n${entries}\n)`;
    }

    const withMixer = wrapMixerChain(arrangedExpr, track, mode);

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
    warnings: runtime.warnings,
    loopLength: runtime.loopLength,
  };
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
