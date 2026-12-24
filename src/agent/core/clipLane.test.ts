import { describe, expect, it } from 'vitest';
import { isValidProjectDocument, type ProjectDocument } from '../../types/project';
import { clipAdd, clipRemove, clipSet, laneAdd, laneSetPitch, laneSetStep, projectNew, trackAdd } from './operations';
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

  describe('clip set and clip remove', () => {
    const fresh = () => trackAdd(projectNew().project, { name: 'Beat', kind: 'drums' }).project;

    it("turns a new track's starter clip into a grid you can edit, without a second clip", () => {
      const { project, result } = run(
        fresh(),
        (p) => clipSet(p, { clip: 'Beat@1', grid: 'drums', name: 'Groove' }),
        (p) => laneSetStep(p, { clip: 'Groove', lane: 'sd', step: 5 }),
      );
      expect(result.code).toContain('~ ~ ~ ~ sd');
      const track = project.tracks.find((t) => t.name === 'Beat')!;
      expect(track.clips).toHaveLength(1);
      expect(track.clips[0]).toMatchObject({ name: 'Groove', mode: 'grid', startBar: 0, lengthBars: 4 });
      expect(isValidProjectDocument(project)).toBe(true);
    });

    it('moves and resizes, refusing an overlap with the other clips and naming them', () => {
      const two = run(beat(), (p) => clipAdd(p, { track: 'Beat', startBar: 9, lengthBars: 1, grid: 'drums' })).project;
      const moved = clipSet(two, { clip: 'Beat@9', startBar: 6, lengthBars: 2 });
      expect(moved.result.ok).toBe(true);
      expect(moved.result.summary).toContain('moved to bar 6, 2 bars long');
      const clash = clipSet(two, { clip: 'Beat@9', startBar: 5 });
      expect(clash.result.ok).toBe(false);
      expect(clash.result.error!.candidates!.map((c) => c.name)).toEqual(['Beat@5 Clip 2']);
      expect(clash.project).toBe(two);
    });

    it('keeps the same kind of grid, replaces a different one, and can switch to code or the patch', () => {
      const withHit = run(beat(), (p) => laneSetStep(p, { clip: 'Beat@5', lane: 'sd', step: 5 })).project;
      // A recorded Clip starts in the middle of its pattern; new content does not
      const recorded = { ...withHit, tracks: withHit.tracks.map((t) => ({ ...t, clips: t.clips.map((c) => ({ ...c, offsetBars: 2 })) })) };
      const offsets = (r: ReturnType<typeof clipSet>) => r.project.tracks.flatMap((t) => t.clips.map((c) => c.offsetBars));
      expect(offsets(clipSet(recorded, { clip: 'Beat@5', name: 'New' }))).toContain(2);
      expect(clipSet(recorded, { clip: 'Beat@5', code: 's("bd")' }).project.tracks.flatMap((t) => t.clips).find((c) => c.startBar === 4)?.offsetBars).toBeUndefined();
      const same = clipSet(withHit, { clip: 'Beat@5', grid: 'drums' });
      expect(same.result.summary).toContain('still a drums grid');
      expect(same.result.code).toContain('sd');
      const other = clipSet(withHit, { clip: 'Beat@5', grid: 'melodic' });
      expect(other.result.summary).toContain('now an empty melodic grid');
      const code = clipSet(withHit, { clip: 'Beat@5', code: 's("bd*4")' });
      expect(code.result.code).toContain('bd*4');
      expect(clipSet(code.project, { clip: 'Beat@5', patch: true }).result.summary).toContain("plays the track's patch");
    });

    it('grows the project when a clip is moved past its end, and warns when it leaves the loop', () => {
      const { project, result } = clipSet(beat(), { clip: 'Beat@5', startBar: 20 });
      expect(project.totalBars).toBeGreaterThanOrEqual(20);
      expect(result.warnings.join(' ')).toContain('outside the loop');
    });

    it('rejects an empty change, several contents at once and bad numbers', () => {
      const p = beat();
      expect(clipSet(p, { clip: 'Beat@5' }).result.error!.message).toContain('Nothing to change');
      expect(clipSet(p, { clip: 'Beat@5', grid: 'drums', code: 'x' }).result.error!.message).toContain('not several');
      expect(clipSet(p, { clip: 'Beat@5', startBar: 0 }).result.ok).toBe(false);
      expect(clipSet(p, { clip: 'Beat@5', lengthBars: 1.5 }).result.ok).toBe(false);
      expect(clipSet(p, { clip: 'Beat@5', name: '  ' }).result.ok).toBe(false);
      expect(clipSet(p, { clip: 'Nope@1', name: 'x' }).result.error!.candidates?.length).toBeGreaterThan(0);
    });

    it('removes a clip and says what is left; an unknown clip lists the candidates', () => {
      const { project, result } = clipRemove(beat(), { clip: 'Beat@5' });
      expect(result.summary).toContain('Removed clip Beat@5');
      expect(result.summary).toContain('1 clip left');
      expect(project.tracks.find((t) => t.name === 'Beat')!.clips.map((c) => c.startBar)).toEqual([0]);
      const missing = clipRemove(beat(), { clip: 'Beat@7' });
      expect(missing.result.ok).toBe(false);
      expect(missing.result.error!.candidates).toHaveLength(2);
    });
  });
});
