import { mkdirSync, writeFileSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { carriesCode } from '../../store/carriesCode';
import type { ProjectDocument } from '../../types/project';
import { failResult, okResult, type OperationResult } from '../core/result';
import { analyze, decodeWav, type Analysis } from './analyze';
import { spectrogram } from './spectrogram';

export interface RenderOptions {
  /** Where the project file is; the output folder defaults to a sibling. */
  projectPath: string;
  out?: string;
  /** Also render each track alone and compare their loudness. */
  tracks?: boolean;
  /** Run the code the Project carries, which has the same access as this process. */
  allowCode?: boolean;
}

const fmt = (x: number | null, unit = '') => (x === null ? 'silent' : `${x}${unit}`);

/** "bar 5" for a time in the render; bars count from 1 and the render starts at the loop window. */
function barAt(project: ProjectDocument, seconds: number): number {
  const barSeconds = (60 / project.bpm) * project.beatsPerCycle;
  const windowStart = project.loopEnabled ? Math.max(0, project.loopStart) : 0;
  return windowStart + 1 + Math.floor(seconds / barSeconds + 1e-6);
}

export function describe(project: ProjectDocument, a: Analysis): string[] {
  const lines = [
    `${a.durationSeconds} s at ${project.bpm} bpm: peak ${fmt(a.peakDb, ' dBFS')}, RMS ${fmt(a.rmsDb, ' dBFS')}, loudness ${fmt(a.lufs, ' LUFS')}.`,
    a.clippedSamples > 0
      ? `Clipping: ${a.clippedSamples} samples at full scale. Lower track gains or the master.`
      : 'No clipping.',
    `Balance (share of the energy): low ${fmt(a.lowDb, ' dB')}, mid ${fmt(a.midDb, ' dB')}, high ${fmt(a.highDb, ' dB')} (low is under 250 Hz, high over 4 kHz).`,
  ];
  if (a.silentRanges.length) {
    lines.push(
      `Silence: ${a.silentRanges.map((r) => `from bar ${barAt(project, r.fromSeconds)} (${r.fromSeconds} s) to ${r.toSeconds} s`).join('; ')}.`,
    );
  } else lines.push('No silent stretch of half a second or more.');
  lines.push(
    a.onsets.count
      ? `${a.onsets.count} hits found, ${Math.round((a.onsets.onGridRatio ?? 0) * 100)}% within ${a.onsets.toleranceMs} ms of the 16th-note grid.`
      : 'No hits found.',
  );
  return lines;
}

/** The `render` Operation: WAV, spectrogram and measurements for a Project file, so an agent can check what it made. */
export async function render(project: ProjectDocument, opts: RenderOptions): Promise<OperationResult> {
  if (!project.tracks.length) return failResult('The project has no tracks to render');
  if (!opts.allowCode && carriesCode(project)) {
    return failResult(
      'This project carries code (a code module, code clip or Hydra sketch), and rendering would run it on this computer with full access. If you wrote or have read that code, render again with allow-code (on the command line: --allow-code).',
    );
  }
  // The Node audio stand-in loads on demand: reading and editing projects never needs it
  let renderProjectWav: typeof import('./nodeAudio').renderProjectWav;
  try {
    ({ renderProjectWav } = await import('./nodeAudio'));
  } catch (e) {
    return failResult(`Rendering needs the node-web-audio-api package (npm install): ${(e as Error).message}`);
  }

  const stem = basename(opts.projectPath, extname(opts.projectPath));
  const dir = opts.out ?? join(dirname(opts.projectPath), `${stem}-render`);
  mkdirSync(dir, { recursive: true });

  let master;
  try {
    master = await renderProjectWav(project);
  } catch (e) {
    return failResult(`Render failed: ${(e as Error).message}`);
  }
  const pcm = decodeWav(master.wav);
  const analysis = analyze(pcm, project.bpm);
  const wavPath = join(dir, `${stem}.wav`);
  const pngPath = join(dir, `${stem}-spectrogram.png`);
  const jsonPath = join(dir, `${stem}-analysis.json`);
  writeFileSync(wavPath, master.wav);
  writeFileSync(pngPath, spectrogram(pcm).png);

  const lines = describe(project, analysis);
  const warnings = [...master.warnings];
  const trackStats: { track: string; lufs: number | null; rmsDb: number | null; peakDb: number | null }[] = [];
  if (opts.tracks) {
    for (const track of project.tracks) {
      try {
        const stemWav = await renderProjectWav(project, { trackIds: [track.id] });
        const a = analyze(decodeWav(stemWav.wav), project.bpm);
        trackStats.push({ track: track.name, lufs: a.lufs, rmsDb: a.rmsDb, peakDb: a.peakDb });
      } catch (e) {
        warnings.push(`Could not render track ${track.name}: ${(e as Error).message}`);
      }
    }
    const loudest = Math.max(...trackStats.map((t) => t.rmsDb ?? -Infinity));
    if (trackStats.length) {
      lines.push(
        `Tracks alone (RMS, relative to the loudest): ${trackStats
          .map((t) => `${t.track} ${fmt(t.rmsDb, ' dB')} (${t.rmsDb === null ? 'silent' : `${(t.rmsDb - loudest).toFixed(1)} dB`})`)
          .join(', ')}.`,
      );
    }
  }
  writeFileSync(jsonPath, `${JSON.stringify({ analysis, tracks: trackStats }, null, 2)}\n`);

  return okResult(lines.join(' '), {
    warnings,
    data: { files: { wav: wavPath, spectrogram: pngPath, analysis: jsonPath }, analysis, ...(opts.tracks ? { tracks: trackStats } : {}) },
  });
}
