import { describe, expect, it } from 'vitest';
import { isValidProjectDocument, type ProjectDocument } from '../../types/project';
import { clipAdd, laneAdd, laneSetPitch, laneSetStep, projectNew, trackAdd } from './operations';
import type { Applied } from './result';

/** Run Operations in a row, failing the test on the first one that fails. */
function run(project: ProjectDocument, ...steps: ((p: ProjectDocument) => Applied)[]): Applied {
  let last: Applied = { project, result: { ok: true, summary: '', warnings: [] } };
  for (const step of steps) {
    last = step(last.project);
    if (!last.result.ok) throw new Error(last.result.summary);
  }
  return last;
}

const beat = () =>
  run(
    projectNew().project,
    (p) => trackAdd(p, { name: 'Beat', kind: 'drums' }),
    // The new track's own clip covers bars 1-4, so the grid clip starts at bar 5
    (p) => clipAdd(p, { track: 'Beat', startBar: 5, lengthBars: 1, grid: 'drums' }),
  ).project;

describe('agent operations: clips and lanes', () => {
  it('builds a four-on-the-floor with a backbeat and returns the track code', () => {
    const { project, result } = run(
      beat(),
      ...[1, 5, 9, 13].map((step) => (p: ProjectDocument) => laneSetStep(p, { clip: 'Beat@5', lane: 'sbd', step })),
      ...[5, 13].map((step) => (p: ProjectDocument) => laneSetStep(p, { clip: 'Beat@5', lane: 'sd', step })),
    );
    expect(result.summary).toBe('Lane sd in Beat@5 (16 steps/bar): bar 1: 5, 13');
    expect(result.code).toContain('sbd ~ ~ ~ sbd ~ ~ ~ sbd ~ ~ ~ sbd ~ ~ ~');
    expect(result.warnings).toEqual([]);
    expect(isValidProjectDocument(JSON.parse(JSON.stringify(project)))).toBe(true);
  });

  it('a step switched off disappears', () => {
    const { result } = run(
      beat(),
      (p) => laneSetStep(p, { clip: 'Beat@5', lane: 'sd', step: 5 }),
      (p) => laneSetStep(p, { clip: 'Beat@5', lane: 'sd', step: 5, on: false }),
    );
    expect(result.summary).toContain('bar 1: empty');
  });

  it('tuning a hit compiles to s().note() with its length', () => {
    const { result } = run(beat(), (p) => laneSetPitch(p, { clip: 'Beat@5', lane: 'sbd', step: 9, pitch: 'eb2', length: 4 }));
    expect(result.summary).toContain('9:eb2@4');
    expect(result.code).toContain('.note("');
    expect(result.code).toContain('eb2@4');
    expect(result.code).toContain('.clip(1)');
  });

  it('pitch c2 is the sample itself and is not stored', () => {
    const { project } = run(beat(), (p) => laneSetPitch(p, { clip: 'Beat@5', lane: 'sbd', step: 1, pitch: 'C2' }));
    const lane = project.tracks[0].clips[1].grid!.drumLanes.find((l) => l.sound === 'sbd')!;
    expect(lane.steps).toEqual([0]);
    expect(lane.pitch?.[0]).toBeUndefined();
  });

  it('chords only on pitched lanes', () => {
    const sample = laneSetPitch(beat(), { clip: 'Beat@5', lane: 'sd', step: 1, pitch: 'c3,e3,g3' });
    expect(sample.result.ok).toBe(false);
    const { result } = run(
      beat(),
      (p) => laneAdd(p, { clip: 'Beat@5', sound: 'supersaw' }),
      (p) => laneSetPitch(p, { clip: 'Beat@5', lane: 'supersaw', step: 1, pitch: 'c3,e3,g3', length: 4 }),
    );
    expect(result.code).toContain('[c3,e3,g3]@4');
  });

  it('on an 8-step grid, step 5 is the fifth grid step', () => {
    const p = beat();
    const clip = p.tracks[0].clips[1];
    const eight = { ...p, tracks: [{ ...p.tracks[0], clips: [p.tracks[0].clips[0], { ...clip, grid: { ...clip.grid!, stepsPerBar: 8 as const } }] }] };
    const { project, result } = laneSetStep(eight, { clip: 'Beat@5', lane: 'sd', step: 5 });
    expect(project.tracks[0].clips[1].grid!.drumLanes.find((l) => l.sound === 'sd')!.steps).toEqual([4]);
    expect(result.summary).toContain('(8 steps/bar): bar 1: 5');
    expect(laneSetStep(eight, { clip: 'Beat@5', lane: 'sd', step: 9 }).result.error?.message).toBe('step must be 1-8 in this grid');
  });

  it('multi-bar grids take a bar and a step within it', () => {
    const p = run(
      projectNew().project,
      (q) => trackAdd(q, { name: 'Beat', kind: 'drums' }),
      (q) => clipAdd(q, { track: 'Beat', startBar: 5, lengthBars: 2, grid: 'drums' }),
      (q) => laneSetStep(q, { clip: 'Beat@5', lane: 'hh', bar: 2, step: 3 }),
    );
    expect(p.result.summary).toContain('bar 1: empty; bar 2: 3');
  });

  it('refuses overlapping clips, unknown lanes and lane edits on non-grid clips', () => {
    const p = beat();
    const overlap = clipAdd(p, { track: 'Beat', startBar: 3, lengthBars: 4 });
    expect(overlap.result.ok).toBe(false);
    expect(overlap.result.error?.candidates?.map((c) => c.name)).toEqual(['Beat@1 Clip 1', expect.stringMatching(/^Beat@5 /)]);
    expect(laneSetStep(p, { clip: 'Beat@5', lane: 'cowbell', step: 1 }).result.error?.candidates?.map((c) => c.name)).toContain('sd');
    expect(laneSetStep(p, { clip: 'Beat@1', lane: 'sd', step: 1 }).result.error?.message).toContain('is not a drum grid');
  });

  it('a code clip keeps its code; broken mini-notation is a warning, not a failure', () => {
    const p = run(projectNew().project, (q) => trackAdd(q, { name: 'Raw', kind: 'code' })).project;
    const { result } = clipAdd(p, { track: 'Raw', startBar: 5, lengthBars: 2, code: 's("bd [sd")' });
    expect(result.ok).toBe(true);
    expect(result.warnings.join()).toContain('does not parse');
  });

  it('warns when a clip lies outside the loop and so is not in the compiled code', () => {
    const { result } = clipAdd(beat(), { track: 'Beat', startBar: 9, lengthBars: 2, code: 's("cp*4")' });
    expect(result.ok).toBe(true);
    expect(result.code).not.toContain('cp*4');
    expect(result.warnings.join()).toContain('outside the loop (bars 1-8)');
  });

  it('a clip past the end grows the project', () => {
    const p = beat();
    const { project, result } = clipAdd(p, { track: 'Beat', startBar: 20, lengthBars: 4, grid: 'melodic' });
    expect(project.totalBars).toBe(23);
    expect(result.warnings.join()).toContain('outside the loop');
    expect(project.tracks[0].clips.at(-1)!.grid).toMatchObject({ kind: 'melodic', bars: 4 });
  });
});
