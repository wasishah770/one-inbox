import { describe, expect, it } from 'vitest';
import {
  DEPARTMENT_CODES,
  DEPARTMENT_LABELS,
  DepartmentSchema,
  departmentLabel,
} from './departments.js';

describe('departments', () => {
  it('defines exactly the six departments from the brief', () => {
    expect(Object.values(DEPARTMENT_LABELS)).toEqual([
      'Sales',
      'Finance',
      'Recovery',
      'Customer Service and Complaints',
      'Marketing and Leads',
      'File Transfer and Possession',
    ]);
  });

  it('has a label for every department code', () => {
    for (const code of DEPARTMENT_CODES) {
      expect(departmentLabel(code)).toBeTruthy();
    }
  });

  it('accepts valid codes and rejects unknown or differently cased values', () => {
    expect(DepartmentSchema.parse('FINANCE')).toBe('FINANCE');
    expect(DepartmentSchema.safeParse('finance').success).toBe(false);
    expect(DepartmentSchema.safeParse('HR').success).toBe(false);
    expect(DepartmentSchema.safeParse(undefined).success).toBe(false);
  });
});
