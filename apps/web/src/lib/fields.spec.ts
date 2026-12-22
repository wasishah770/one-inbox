import { RECORD_TYPES, type RecordPayload } from '@one-inbox/shared';
import { describe, expect, it } from 'vitest';
import { displayValue, fieldsOf, fromForm, parseMoney, toForm } from './fields';

const booking: RecordPayload<'PLOT_BOOKING'> = {
  plotCode: 'A-118',
  clientName: 'Usman Tariq',
  clientPhone: '+923214455667',
  pricePkr: 4_400_000,
  tokenPkr: 300_000,
  tokenMethod: 'CASH',
  installmentMonths: 36,
  dealerName: null,
  dealerAgency: null,
};
const promise: RecordPayload<'RECOVERY_PROMISE'> = {
  plotCode: 'B-117',
  ownerName: 'Zubair Ahmed',
  installmentsDue: 3,
  promises: [
    { amountPkr: 100_000, dueBy: '2026-12-25', note: null },
    { amountPkr: null, dueBy: '2027-01-31', note: 'the rest' },
  ],
};

describe('the edit form', () => {
  it('gives back exactly the payload it was opened with', () => {
    expect(fromForm('PLOT_BOOKING', toForm(booking))).toEqual({ ok: true, payload: booking });
    expect(fromForm('RECOVERY_PROMISE', toForm(promise))).toEqual({ ok: true, payload: promise });
  });

  it('accepts an empty form for every record type', () => {
    for (const recordType of RECORD_TYPES) {
      expect(fromForm(recordType, { values: {}, promises: [] }).ok).toBe(true);
    }
  });

  it('keeps the shared fields when the record type changes, and drops the others', () => {
    const result = fromForm('COMPLAINT', toForm(booking));
    expect(result).toEqual({
      ok: true,
      payload: { plotCode: 'A-118', category: 'OTHER', description: null, since: null },
    });
  });

  it('names the field that is wrong', () => {
    const form = toForm(promise);
    const wrong = {
      values: { ...form.values, installmentsDue: 'three' },
      promises: [{ amountPkr: 'some', dueBy: '', note: '' }],
    };
    expect(fromForm('RECOVERY_PROMISE', wrong)).toEqual({
      ok: false,
      errors: {
        installmentsDue: 'Write a whole number',
        'promises.0.amountPkr': 'Write an amount, such as 4,400,000 or 44 lakh',
      },
    });
  });
});

describe('parseMoney', () => {
  it.each([
    ['4,400,000', 4_400_000],
    ['PKR 75000', 75_000],
    ['Rs. 75,000', 75_000],
    ['44 lakh', 4_400_000],
    ['44 lac', 4_400_000],
    ['1.25 crore', 12_500_000],
    ['', null],
  ])('reads %j', (text, amount) => {
    expect(parseMoney(text)).toBe(amount);
  });

  it.each(['about right', '44 lakh or 45 lakh', '-5'])('refuses %j', (text) => {
    expect(fromForm('PAYMENT_RECEIPT', { values: { amountPkr: text }, promises: [] }).ok).toBe(
      false,
    );
  });
});

describe('displayValue', () => {
  it('writes values the way staff read them', () => {
    expect(displayValue('pricePkr', 4_400_000)).toBe('PKR 4,400,000 (44 lakh)');
    expect(displayValue('amountPkr', 75_000)).toBe('PKR 75,000');
    expect(displayValue('paidOn', '2026-12-05')).toBe('5 Dec 2026');
    expect(displayValue('tokenMethod', 'BANK_DEPOSIT')).toBe('Bank deposit');
    expect(displayValue('callRequested', false)).toBe('No');
    expect(displayValue('clientPhone', '+923214455667')).toBe('0321-4455667');
    expect(displayValue('clientName', null)).toBeNull();
  });

  it('knows every field of every record type', () => {
    for (const recordType of RECORD_TYPES) {
      for (const name of fieldsOf(recordType)) expect(displayValue(name, 'x')).not.toBe('');
    }
  });
});
