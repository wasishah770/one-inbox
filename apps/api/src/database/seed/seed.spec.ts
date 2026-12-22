import { describe, expect, it } from 'vitest';
import { SEED_INSTALLMENT_PLANS } from './sample-data.js';
import { installmentDueDate } from './seed.js';

describe('installmentDueDate', () => {
  it('advances one calendar month per installment and crosses the year end', () => {
    const plan = SEED_INSTALLMENT_PLANS.find(({ plotCode }) => plotCode === 'B-117');
    if (plan === undefined) throw new Error('B-117 plan missing');
    const isoDate = (sequence: number) =>
      installmentDueDate(plan, sequence).toISOString().slice(0, 10);

    expect(isoDate(1)).toBe('2026-03-28');
    expect(isoDate(10)).toBe('2026-12-28');
    expect(isoDate(12)).toBe('2027-02-28');
  });

  it('uses first due days that exist in every month, so dates never spill over', () => {
    for (const plan of SEED_INSTALLMENT_PLANS) {
      expect(Number(plan.firstDueDate.slice(8))).toBeLessThanOrEqual(28);
    }
  });
});
