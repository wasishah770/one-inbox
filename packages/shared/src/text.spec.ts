import { describe, expect, it } from 'vitest';
import { amountsInText, normalizePkPhone, normalizePlotCode } from './text.js';

describe('normalizePkPhone', () => {
  it.each([
    ['0321-4455667', '+923214455667'],
    ['+92 321 4455667', '+923214455667'],
    ['0092 (321) 4455667', '+923214455667'],
    ['923214455667', '+923214455667'],
    ['042-35761234', '+924235761234'],
  ])('converts %s', (input, expected) => {
    expect(normalizePkPhone(input)).toBe(expected);
  });

  it.each(['0321-445566', '12345', 'call me', '', '+1 202 555 0100'])('rejects %j', (input) => {
    expect(normalizePkPhone(input)).toBeNull();
  });
});

describe('normalizePlotCode', () => {
  it.each(['A-118', 'a118', 'A 118', 'plot A-118', 'Plot no. a-0118'])('reads %s', (input) => {
    expect(normalizePlotCode(input)).toBe('A-118');
  });

  it.each(['118', 'Block D', 'A-0', 'A-118; DROP TABLE plots'])('rejects %s', (input) => {
    expect(normalizePlotCode(input)).toBeNull();
  });
});

describe('amountsInText', () => {
  it.each([
    ['Price 44 lac, token 3 lac cash', [4_400_000, 300_000]],
    ['budget 75 se 80 lac', [7_500_000, 8_000_000]],
    ['1.5 crore', [15_000_000]],
    ['PKR 75,000 received', [75_000]],
    ['50k and 20 hazar', [50_000, 20_000]],
    ['بجٹ 75 سے 80 لاکھ', [7_500_000, 8_000_000]],
    ['۵۰ ہزار', [50_000]],
  ])('finds the amounts in %j', (input, expected) => {
    const amounts = amountsInText(input);
    for (const amount of expected) expect(amounts).toContain(amount);
  });

  it('does not invent amounts', () => {
    expect(amountsInText('1 lakh dene ka wada')).not.toContain(150_000);
    expect(amountsInText('koi raqam nahi')).toHaveLength(0);
  });
});
