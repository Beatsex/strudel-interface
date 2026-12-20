import { describe, expect, it } from 'vitest';
import { isValidProjectDocument } from '../../types/project';
import { PRESET_PROJECTS } from '../../store/presets';
import { checkCode, projectCompile, projectNew, projectShow, trackAdd, trackList } from './operations';
import { resolveClip, resolveTrack } from './resolve';

const preset = PRESET_PROJECTS[0];

describe('agent operations: project and track', () => {
  it('project new copies a preset under a fresh id, and the result is a valid project file', () => {
    const { project, result } = projectNew({ preset: preset.id, name: 'Night drive' });
    expect(result.ok).toBe(true);
    expect(project.id).not.toBe(preset.id);
    expect(project.name).toBe('Night drive');
    expect(project.tracks.map((t) => t.name)).toEqual(preset.tracks.map((t) => t.name));
    expect(isValidProjectDocument(JSON.parse(JSON.stringify(project)))).toBe(true);
  });

  it('project new accepts a preset name and lists presets for an unknown one', () => {
    expect(projectNew({ preset: preset.name.toUpperCase() }).result.ok).toBe(true);
    const { result } = projectNew({ preset: 'no such preset' });
    expect(result.ok).toBe(false);
    expect(result.error?.candidates?.length).toBe(PRESET_PROJECTS.length);
  });

  it('a blank project has no tracks and compiles', () => {
    const { project } = projectNew();
    expect(project.tracks).toEqual([]);
    expect(projectCompile(project).ok).toBe(true);
  });

  it('compiles a preset to code the parser accepts', () => {
    const { project } = projectNew({ preset: preset.id });
    const result = projectCompile(project);
    expect(result.code?.length).toBeGreaterThan(20);
    expect(result.warnings.filter((w) => w.includes('does not parse'))).toEqual([]);
  });

  it('the parser check flags broken mini-notation', () => {
    expect(checkCode('s("bd sd")')).toEqual([]);
    expect(checkCode('s("bd [sd")')[0]).toContain('does not parse');
  });

  it('show and list name every track with its kind and clips', () => {
    const { project } = projectNew({ preset: preset.id });
    const shown = projectShow(project).summary;
    expect(shown).toContain(`${project.bpm} BPM`);
    for (const t of project.tracks) expect(shown).toContain(t.name);
    expect(trackList(project).summary.split('\n')).toHaveLength(project.tracks.length);
  });

  it('track add builds the starter patch, returns its code and leaves the input untouched', () => {
    const { project } = projectNew();
    const { project: next, result } = trackAdd(project, { name: 'Beat', kind: 'drums' });
    expect(result.ok).toBe(true);
    expect(result.summary).toContain('Beat (drums');
    expect(result.code).toContain('s(');
    expect(next.tracks).toHaveLength(1);
    expect(project.tracks).toHaveLength(0);
  });

  it('track add refuses a name that exists, ignoring case', () => {
    const { project } = trackAdd(projectNew().project, { name: 'Bass' });
    const { project: same, result } = trackAdd(project, { name: ' bass ' });
    expect(result.ok).toBe(false);
    expect(result.error?.candidates).toEqual([{ id: project.tracks[0].id, name: 'Bass' }]);
    expect(same).toBe(project);
  });
});

describe('agent name resolution', () => {
  const twoBass = () => {
    const { project } = trackAdd(projectNew().project, { name: 'Bass' });
    // The app allows equal names; only the agent refuses to create them
    return { ...project, tracks: [...project.tracks, { ...project.tracks[0], id: 'trk_other' }] };
  };

  it('an ambiguous track name fails with both candidates, an id still works', () => {
    const project = twoBass();
    const hit = resolveTrack(project, 'bass');
    expect('failed' in hit && hit.failed.error?.candidates?.map((c) => c.id)).toEqual([project.tracks[0].id, 'trk_other']);
    const byId = resolveTrack(project, 'trk_other');
    expect('found' in byId && byId.found.id).toBe('trk_other');
  });

  it('an unknown track lists every track', () => {
    const { project } = projectNew({ preset: preset.id });
    const hit = resolveTrack(project, 'nope');
    expect('failed' in hit && hit.failed.error?.candidates?.length).toBe(project.tracks.length);
  });

  it('a clip resolves as Track@bar, counting bars from 1', () => {
    const { project } = trackAdd({ ...projectNew().project, loopStart: 4, loopEnd: 8 }, { name: 'Lead' });
    const clip = project.tracks[0].clips[0];
    const hit = resolveClip(project, 'Lead@5');
    expect('found' in hit && hit.found.clip.id).toBe(clip.id);
    const miss = resolveClip(project, 'Lead@1');
    expect('failed' in miss && miss.failed.error?.candidates?.[0].name).toBe('Lead@5 Clip 1');
  });

  it('an ambiguous clip name lists its candidates as Track@bar', () => {
    const { project } = projectNew({ preset: preset.id });
    const hit = resolveClip(project, 'Clip that is not there');
    expect('failed' in hit && hit.failed.error?.candidates?.every((c) => /@\d+ /.test(c.name))).toBe(true);
  });
});
