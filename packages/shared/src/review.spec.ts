import { describe, expect, it } from 'vitest';
import {
  canReview,
  EditDraftSchema,
  LoginSchema,
  missingFields,
  recordReference,
} from './review.js';

const complaint = { plotCode: null, category: 'WATER', description: 'No water', since: null };
const edit = { version: 1, recordType: 'COMPLAINT', summary: 'No water', payload: complaint };

describe('EditDraftSchema', () => {
  it('checks the payload against the chosen record type', () => {
    expect(EditDraftSchema.parse(edit).payload).toEqual(complaint);
    const wrongType = EditDraftSchema.safeParse({ ...edit, recordType: 'LEAD' });
    expect(wrongType.success).toBe(false);
  });

  it('names the wrong field', () => {
    const result = EditDraftSchema.safeParse({ ...edit, payload: { ...complaint, since: 'soon' } });
    expect(result.error?.issues[0]?.path).toEqual(['payload', 'since']);
  });
});

it('LoginSchema ignores case and spaces in the email address', () => {
  expect(LoginSchema.parse({ email: ' Sana@Staff.Example ', password: 'x' }).email).toBe(
    'sana@staff.example',
  );
});

it('missingFields lists empty required fields', () => {
  expect(
    missingFields('COMPLAINT', { ...complaint, category: 'WATER', description: null }),
  ).toEqual(['description']);
  expect(
    missingFields('RECOVERY_PROMISE', {
      plotCode: 'B-117',
      ownerName: null,
      installmentsDue: null,
      promises: [],
    }),
  ).toEqual(['promises']);
});

it('canReview allows admins everywhere and reviewers in their own department', () => {
  expect(canReview({ role: 'ADMIN', department: null }, 'SALES')).toBe(true);
  expect(canReview({ role: 'REVIEWER', department: 'SALES' }, 'SALES')).toBe(true);
  expect(canReview({ role: 'REVIEWER', department: 'SALES' }, 'FINANCE')).toBe(false);
});

it('recordReference is readable', () => {
  expect(recordReference('SALES', 42)).toBe('SAL-000042');
});
