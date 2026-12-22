import { DEPARTMENT_CODES } from '@one-inbox/shared';
import { describe, expect, it } from 'vitest';
import { Department } from '../generated/prisma/enums.js';

describe('Department enum', () => {
  it('has the same codes in the database as in the shared contract', () => {
    expect(Object.values(Department)).toEqual([...DEPARTMENT_CODES]);
  });
});
