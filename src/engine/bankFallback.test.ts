import { describe, expect, it } from 'vitest';
import { withoutMissingBank } from './bankFallback';

describe('withoutMissingBank', () => {
  const sounds = { rolandtr808_bd: 1, bd: 1, '9000_cr': 1 };
  it('drops the bank only when it lacks the sound and the plain name exists', () => {
    expect(withoutMissingBank({ s: 'bd', bank: 'RolandTR808' }, sounds)).toEqual({ s: 'bd', bank: 'RolandTR808' });
    expect(withoutMissingBank({ s: '9000_cr', bank: 'RolandTR808', gain: 1 }, sounds)).toEqual({ s: '9000_cr', gain: 1 });
    expect(withoutMissingBank({ s: 'nope', bank: 'RolandTR808' }, sounds)).toEqual({ s: 'nope', bank: 'RolandTR808' });
  });
});
