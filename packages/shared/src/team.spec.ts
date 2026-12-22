import { describe, expect, it } from 'vitest';
import { AddStaffSchema, SetPasswordSchema } from './team.js';

describe('staff accounts', () => {
  it('cleans up the name and the email address', () => {
    expect(
      AddStaffSchema.parse({
        fullName: ' Bilal ',
        email: ' Bilal@Staff.Example ',
        department: null,
      }),
    ).toEqual({ fullName: 'Bilal', email: 'bilal@staff.example', department: null });
  });

  it('refuses unknown departments, short passwords, and fields nobody may set', () => {
    const person = { fullName: 'Bilal', email: 'b@staff.example', department: 'SALES' };
    expect(AddStaffSchema.safeParse({ ...person, department: 'IT' }).success).toBe(false);
    expect(AddStaffSchema.safeParse({ ...person, role: 'ADMIN' }).success).toBe(false);
    const token = 'x'.repeat(43);
    expect(SetPasswordSchema.safeParse({ token, password: '123456789' }).success).toBe(false);
    expect(SetPasswordSchema.safeParse({ token, password: '1234567890' }).success).toBe(true);
  });
});
