import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearHistory, undo } from '../store/history';
import { useProjectStore } from '../store/useProjectStore';
import { compileProject } from './compileProject';
import { formatPosition, signatureLabel } from './timeSignature';

const s = () => useProjectStore.getState();

describe('time signature', () => {
  it('names a bar by its beat unit, and by the coarsest fitting unit when none is saved', () => {
    expect(signatureLabel({ beatsPerCycle: 4 })).toBe('4/4');
    expect(signatureLabel({ beatsPerCycle: 3 })).toBe('3/4');
    expect(signatureLabel({ beatsPerCycle: 3, beatUnit: 8 })).toBe('6/8');
    expect(signatureLabel({ beatsPerCycle: 3.5 })).toBe('7/8');
    expect(signatureLabel({ beatsPerCycle: 4, beatUnit: 2 })).toBe('2/2');
  });

  it('ignores a unit from a file that does not fit the bar', () => {
    expect(signatureLabel({ beatsPerCycle: 3.5, beatUnit: 4 })).toBe('7/8');
    expect(signatureLabel({ beatsPerCycle: 4, beatUnit: 0 })).toBe('4/4');
    expect(signatureLabel({ beatsPerCycle: 0 })).toBe('1/4');
  });

  it('counts beats of the signature and sixteenths inside them', () => {
    expect(formatPosition(0, { beatsPerCycle: 4 })).toBe('01:1:1');
    expect(formatPosition(1.8125, { beatsPerCycle: 4 })).toBe('02:4:2');
    expect(formatPosition(2 / 3, { beatsPerCycle: 3 })).toBe('01:3:1');
    expect(formatPosition(11 / 12, { beatsPerCycle: 3, beatUnit: 8 })).toBe('01:6:2');
    for (let beat = 0; beat < 7; beat++) expect(formatPosition(9 + beat / 7, { beatsPerCycle: 3.5, beatUnit: 8 })).toBe(`10:${beat + 1}:1`);
  });
});

it('plays bars shorter than a quarter note at their real length', () => {
  const project = { ...useProjectStore.getState().project, bpm: 120, beatsPerCycle: 0.75, beatUnit: 16 };
  expect(compileProject(project).cleanCode).toMatch(/\(3\/16\)[^\n]*\nsetcpm\(160\)/);
});

describe('changing the time signature', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    s().loadPreset('midnight-electro');
    clearHistory();
    vi.advanceTimersByTime(1000);
  });

  it('keeps the tempo, changes the bar length and can be undone', () => {
    s().setBpm(120);
    vi.advanceTimersByTime(1000);
    s().setTimeSignature('6/8');
    expect(s().project).toMatchObject({ bpm: 120, beatsPerCycle: 3, beatUnit: 8 });
    // 120 quarter notes a minute, three to the bar
    expect(compileProject(s().project).cleanCode).toMatch(/120 BPM \(6\/8\)[^\n]*\nsetcpm\(40\)/);
    undo();
    expect(signatureLabel(s().project)).toBe('4/4');
    expect(s().project.bpm).toBe(120);
  });
});
