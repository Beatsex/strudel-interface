import { describe, expect, it } from 'vitest';
import { useProjectStore } from './useProjectStore';

describe('newEmptyProject', () => {
  it('opens a blank project with a fresh id and no tracks', () => {
    const before = useProjectStore.getState().project.id;
    useProjectStore.getState().newEmptyProject();
    const { project, selectedTrackId } = useProjectStore.getState();
    expect(project.tracks).toEqual([]);
    expect(project.id).not.toBe(before);
    expect(project.id).toMatch(/^prj_/);
    expect(selectedTrackId).toBe('');
  });
});
