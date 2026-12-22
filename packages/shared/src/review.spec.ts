import { describe, expect, it } from 'vitest';
import {
  canReview,
  CloseRecordSchema,
  CreateDraftSchema,
  departmentScope,
  EditDraftSchema,
  LoginSchema,
  missingFields,
  parseRecordReference,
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

it('departmentScope limits reviewers to their department and admins to nothing', () => {
  expect(departmentScope({ role: 'REVIEWER', department: 'SALES' })).toBe('SALES');
  expect(departmentScope({ role: 'ADMIN', department: 'SALES' })).toBeNull();
});

it('recordReference is readable', () => {
  expect(recordReference('SALES', 42)).toBe('SAL-000042');
});

describe('CreateDraftSchema', () => {
  it('needs a summary and a payload of the chosen type', () => {
    const { recordType, summary, payload } = edit;
    expect(CreateDraftSchema.safeParse({ recordType, summary, payload }).success).toBe(true);
    expect(CreateDraftSchema.safeParse({ recordType, summary: ' ', payload }).success).toBe(false);
    expect(CreateDraftSchema.safeParse({ recordType: 'LEAD', summary, payload }).success).toBe(
      false,
    );
  });
});

describe('CloseRecordSchema', () => {
  it('asks for a reason only when a record is cancelled', () => {
    expect(CloseRecordSchema.safeParse({ outcome: 'DONE' }).success).toBe(true);
    expect(CloseRecordSchema.safeParse({ outcome: 'CANCELLED', note: ' ' }).success).toBe(false);
  });
});

describe('parseRecordReference', () => {
  it('reads a record number the way people type it', () => {
    const sales = { department: 'SALES', serial: 42 };
    expect(parseRecordReference('SAL-000042')).toEqual(sales);
    expect(parseRecordReference(' sal 42 ')).toEqual(sales);
    expect(parseRecordReference('cs-7')).toEqual({ department: 'CUSTOMER_SERVICE', serial: 7 });
    expect(parseRecordReference('A-118')).toBeNull();
    expect(parseRecordReference('XX-42')).toBeNull();
  });
});
