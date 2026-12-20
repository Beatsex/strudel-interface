import { describe, expect, it } from 'vitest';
import { SAMPLE_MIME, droppedSample, isSampleDrag } from './dnd';

const transfer = (data: Record<string, string>) =>
  ({ dataTransfer: { types: Object.keys(data), getData: (k: string) => data[k] ?? '' } }) as unknown as Parameters<typeof isSampleDrag>[0];

describe('sample drag helpers', () => {
  it('recognises only browser samples', () => {
    expect(isSampleDrag(transfer({ [SAMPLE_MIME]: 'bd' }))).toBe(true);
    expect(isSampleDrag(transfer({ 'text/plain': 'bd' }))).toBe(false);
    expect(isSampleDrag({ dataTransfer: null })).toBe(false);
  });
  it('reads the name and ignores blanks', () => {
    expect(droppedSample(transfer({ [SAMPLE_MIME]: ' hh ' }))).toBe('hh');
    expect(droppedSample(transfer({ [SAMPLE_MIME]: '  ' }))).toBeNull();
    expect(droppedSample(transfer({}))).toBeNull();
  });
});
