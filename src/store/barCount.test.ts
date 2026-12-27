import { beforeEach, describe, expect, it } from 'vitest';
import { clearHistory, undo } from './history';
import { useProjectStore } from './useProjectStore';
import { compileProject } from '../compiler/compileProject';
import { MAX_BARS } from '../types/project';

const s = () => useProjectStore.getState();
const project = () => s().project;

/** 16 bars with one Clip on bars 1–4. */
beforeEach(() => {
  s().newEmptyProject();
  s().addTrack('synth');
  clearHistory();
});

describe('setTotalBars', () => {
  it('makes the Project longer and leaves a loop inside the song alone', () => {
    s().setTotalBars(32);
    expect(project()).toMatchObject({ totalBars: 32, loopStart: 0, loopEnd: 8 });
  });

  it('takes a loop that reaches the end along, so playback and export follow', () => {
    s().setLoopRange(4, 16);
    s().setTotalBars(24);
    expect(project()).toMatchObject({ totalBars: 24, loopStart: 4, loopEnd: 24 });
    expect(compileProject(project()).loopLength).toBe(20);
  });

  it('follows the new length with the loop off', () => {
    s().toggleLoop();
    s().setTotalBars(24);
    expect(compileProject(project()).loopLength).toBe(24);
  });

  it('never gets shorter than the last Clip', () => {
    const clips = project().tracks[0].clips;
    s().setTotalBars(1);
    expect(project()).toMatchObject({ totalBars: 4, loopEnd: 4 });
    expect(project().tracks[0].clips).toEqual(clips);
  });

  it('never lengthens a Project whose Clip already runs past its end', () => {
    useProjectStore.setState({ project: { ...project(), totalBars: 2 } });
    s().setTotalBars(1);
    expect(project().totalBars).toBe(2);
  });

  it('pulls a loop back into a shorter song', () => {
    s().setLoopRange(10, 14);
    s().setTotalBars(8);
    expect(project()).toMatchObject({ totalBars: 8, loopStart: 7, loopEnd: 8 });
  });

  it('stops at the longest length and ignores what is no number', () => {
    s().setTotalBars(5000);
    expect(project().totalBars).toBe(MAX_BARS);
    s().setTotalBars(NaN);
    expect(project().totalBars).toBe(MAX_BARS);
  });

  it('is one Undo step, and no step when nothing changes', () => {
    const before = project();
    s().setTotalBars(16);
    expect(project()).toBe(before);
    s().setTotalBars(32);
    undo();
    expect(project()).toEqual(before);
  });
});
