import { z } from 'zod';
import { DepartmentSchema, type Department } from './departments.js';

// Contracts for staff accounts: admins add people, and each person chooses their own password.

const fullName = z.string().trim().min(2, 'Please write the full name').max(120);
/** The department a person works with. Null makes them an admin, who works with everything. */
const access = DepartmentSchema.nullable();

export const PASSWORD_MIN_LENGTH = 10;
const newPassword = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Use at least ${String(PASSWORD_MIN_LENGTH)} characters`)
  .max(200);
const token = z.string().min(20).max(100);

export const AddStaffSchema = z.strictObject({
  fullName,
  email: z.string().trim().toLowerCase().pipe(z.email('This email address is not complete')),
  department: access,
});
export type AddStaff = z.output<typeof AddStaffSchema>;

export const UpdateStaffSchema = z.strictObject({
  fullName,
  department: access,
  active: z.boolean(),
});
export type UpdateStaff = z.output<typeof UpdateStaffSchema>;

export interface TeamMember {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  /** Null for admins. */
  readonly department: Department | null;
  /** INVITED: has not chosen a password yet. OFF: cannot log in. */
  readonly state: 'ACTIVE' | 'INVITED' | 'OFF';
  readonly lastLoginAt: string | null;
  /** Until when an unused password link works. */
  readonly linkExpiresAt: string | null;
}

/** Shown to the admin once. Only a hash of the token is stored. */
export interface PasswordLink {
  readonly staffId: string;
  /** Whose link it is. */
  readonly email: string;
  /** NOT_SENT: email is switched off, or this is a sample address that cannot receive any. */
  readonly delivery: 'SENT' | 'FAILED' | 'NOT_SENT';
  readonly token: string;
  readonly expiresAt: string;
}

export const CheckLinkSchema = z.strictObject({ token });
export type CheckLink = z.output<typeof CheckLinkSchema>;

export const SetPasswordSchema = z.strictObject({ token, password: newPassword });
export type SetPassword = z.output<typeof SetPasswordSchema>;

export const ChangePasswordSchema = z.strictObject({
  currentPassword: z.string().min(1).max(200),
  password: newPassword,
});
export type ChangePassword = z.output<typeof ChangePasswordSchema>;
