import { describe, expect, it } from 'vitest';
import { dayLabel, formatPhone, spokenAmount } from './format';
import { describeEntry } from './history';
import { queryOf } from './query';

describe('dayLabel', () => {
  // 01:00 on 23 December in Pakistan, while it is still the 22nd in UTC.
  const now = new Date('2026-12-22T20:00:00Z');

  it('follows the calendar of Pakistan', () => {
    expect(dayLabel('2026-12-22T19:30:00Z', now)).toBe('Today');
    expect(dayLabel('2026-12-22T18:30:00Z', now)).toBe('Yesterday');
    expect(dayLabel('2026-12-21T10:00:00Z', now)).toBe('Monday, 21 December 2026');
  });
});

describe('amounts and phones', () => {
  it('are written the way people here write them', () => {
    expect(spokenAmount(4_400_000)).toBe('44 lakh');
    expect(spokenAmount(75_000)).toBeNull();
    expect(formatPhone('+923214455667')).toBe('0321-4455667');
  });
});

describe('describeEntry', () => {
  const at = '2026-12-22T10:00:00Z';
  it('writes a sentence for staff and for the AI', () => {
    expect(
      describeEntry({ at, who: 'Sana Malik', action: 'draft.approved', recordType: 'LEAD' }),
    ).toBe('Sana Malik approved the new lead');
    expect(describeEntry({ at, who: null, action: 'drafts.proposed', recordType: null })).toBe(
      'The AI read the message and wrote a draft',
    );
  });
});

describe('queryOf', () => {
  it('leaves out what is not set and escapes the rest', () => {
    expect(queryOf({ q: undefined })).toBe('');
    expect(queryOf({ stage: 'DONE', q: 'a & b' })).toBe('?stage=DONE&q=a+%26+b');
  });
});
