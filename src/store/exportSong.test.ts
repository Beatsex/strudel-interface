import { describe, expect, it } from 'vitest';
import { compileProject } from '../compiler/compileProject';
import { fileSlug, onlyTrack, stemName } from './exportSong';
import { useProjectStore } from './useProjectStore';

describe('stems', () => {
  const project = useProjectStore.getState().project;

  it('plays one Track, on the orbit it has in the mix', () => {
    const target = project.tracks[2];
    const solo = onlyTrack({ ...project, tracks: project.tracks.map((t) => ({ ...t, mixer: { ...t.mixer, muted: true } })) }, target.id);
    expect(solo.tracks[2].mixer).toMatchObject({ muted: false, gain: target.mixer.gain });
    expect(solo.tracks.filter((t) => t.id !== target.id).every((t) => t.mixer.gain === 0 && t.clips.length === 0)).toBe(true);
    const orbit = (code: string) => code.slice(code.indexOf('pluck_arp:')).match(/orbit\((\d+)\)/)![1];
    expect(orbit(compileProject(solo).cleanCode)).toBe(orbit(compileProject(project).cleanCode));
  });

  it('names files so that a file system takes them', () => {
    expect(stemName({ ...project, tracks: [{ ...project.tracks[0], name: 'Kick / Snare?' }] }, 0)).toBe('01 Kick - Snare-.wav');
    expect(fileSlug('Über den Wolken!')).toBe('über-den-wolken');
  });
});
