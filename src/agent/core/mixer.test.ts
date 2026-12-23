import { describe, expect, it } from 'vitest';
import { isValidProjectDocument } from '../../types/project';
import { clipAdd, projectNew, projectSet, projectShow, trackAdd, trackRemove, trackSet } from './operations';

const two = () => trackAdd(trackAdd(projectNew().project, { name: 'Beat', kind: 'drums' }).project, { name: 'Bass' }).project;

describe('agent operations: mixer strip', () => {
  it('sets volume in dB and pan, and the code follows', () => {
    const before = two();
    const { project, result } = trackSet(before, { track: 'bass', volume: -6, pan: 50 });
    expect(result.summary).toBe('Track Bass: volume -6.0 dB, pan R50');
    expect(project.tracks[1].mixer.gain).toBeCloseTo(0.501, 3);
    expect(project.tracks[1].mixer.pan).toBe(0.75);
    expect(result.code).toContain('.gain(0.501).pan(0.75)');
    expect(before.tracks[1].mixer.gain).toBe(0.75);
    expect(isValidProjectDocument(JSON.parse(JSON.stringify(project)))).toBe(true);
  });

  it('mutes, unmutes and leaves the rest of the strip alone', () => {
    const muted = trackSet(two(), { track: 'Bass', mute: true });
    expect(muted.result.summary).toBe('Track Bass: volume -2.5 dB, muted');
    expect(projectShow(muted.project).summary).toContain('volume -2.5 dB, muted');
    expect(trackSet(muted.project, { track: 'Bass', mute: false }).project.tracks[1].mixer).toEqual(two().tracks[1].mixer);
  });

  it('warns when another solo keeps the track silent', () => {
    const { project } = trackSet(two(), { track: 'Beat', solo: true });
    expect(trackSet(project, { track: 'Bass', volume: 0 }).result.warnings).toContain('Bass is silent while Beat is soloed');
  });

  it('renames, but not to a name another track has', () => {
    expect(trackSet(two(), { track: 'Bass', name: 'Sub' }).result.summary).toContain('Track Sub (was "Bass")');
    expect(trackSet(two(), { track: 'Bass', name: 'BASS' }).result.ok).toBe(true);
    expect(trackSet(two(), { track: 'Bass', name: ' beat ' }).result.error?.candidates?.[0].name).toBe('Beat');
  });

  it('rejects an empty change and values out of range, returning the project untouched', () => {
    const project = two();
    for (const bad of [{}, { volume: 7 }, { volume: -61 }, { volume: NaN }, { pan: 101 }, { name: ' ' }]) {
      const out = trackSet(project, { track: 'Bass', ...bad });
      expect(out.result.ok).toBe(false);
      expect(out.project).toBe(project);
    }
  });

  it('removes a track, names what is left and warns about a sidechain that pointed at it', () => {
    const project = two();
    const [beat, bass] = project.tracks;
    const duck = { ...bass.nodes[0], id: 'n_duck', type: 'duck' as const, label: 'Duck', params: { duckTarget: beat.orbit } };
    const ducked = { ...project, tracks: [beat, { ...bass, nodes: [...bass.nodes, duck] }] };
    const { project: next, result } = trackRemove(ducked, { track: 'Beat' });
    expect(next.tracks.map((t) => t.name)).toEqual(['Bass']);
    expect(result.summary).toBe('Removed track Beat with 1 clip; tracks left: Bass');
    expect(result.warnings.join()).toContain(`ducks orbit ${beat.orbit}, but no track plays on it`);
    expect(trackRemove(next, { track: 'Bass' }).result.summary).toContain('tracks left: none');
  });
});

describe('agent operations: project settings', () => {
  it('sets tempo, length and loop together', () => {
    const { project, result } = projectSet(two(), { name: 'Night', bpm: 128, bars: 32, loop: '5-12' });
    expect(result.summary).toBe('Project "Night": 128 BPM, 4 beats per bar, 32 bars, loop bars 5-12');
    expect(project).toMatchObject({ loopStart: 4, loopEnd: 12, loopEnabled: true, totalBars: 32 });
    expect(result.code).toContain('setcpm(32)');
  });

  it('switches the loop off and on without losing its bars', () => {
    const { project } = projectSet(two(), { loop: '2-3' });
    const off = projectSet(project, { loop: 'off' }).project;
    expect(off.loopEnabled).toBe(false);
    expect(projectSet(off, { loop: 'on' }).project).toEqual(project);
  });

  it('refuses a length that would cut a clip or the loop, naming the clips', () => {
    const project = clipAdd(projectSet(two(), { bars: 16 }).project, { track: 'Bass', startBar: 9, lengthBars: 4 }).project;
    const cut = projectSet(project, { bars: 10 });
    expect(cut.result.error?.candidates?.map((c) => c.name)).toEqual(['Bass@9 Clip 2']);
    expect(cut.project).toBe(project);
    expect(projectSet(project, { loop: '1-17' }).result.ok).toBe(false);
    expect(projectSet(projectNew().project, { loop: '1-4', bars: 2 }).result.error?.message).toContain('loop ends at bar 4');
  });

  it('rejects bad values', () => {
    for (const bad of [{}, { bpm: 20 }, { bpm: 120.5 }, { bars: 0 }, { loop: '4-2' }, { loop: '0-4' }, { loop: 'yes' }, { name: '' }]) {
      expect(projectSet(two(), bad).result.ok).toBe(false);
    }
  });
});
