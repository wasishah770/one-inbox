import { z } from 'zod';
import { DepartmentSchema, type Department } from './departments.js';
import {
  RECORD_PAYLOAD_SCHEMAS,
  RECORD_TYPES,
  REQUIRED_FIELDS,
  type Proposal,
  type RecordType,
} from './records.js';

// Contracts for login and for staff review of drafts.

export const LoginSchema = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email()),
  password: z.string().min(1).max(200),
});
export type Login = z.output<typeof LoginSchema>;

export interface StaffView {
  readonly id: string;
  readonly fullName: string;
  readonly email: string;
  readonly role: 'ADMIN' | 'REVIEWER';
  /** Null means every department. */
  readonly department: Department | null;
}

/** The only department this person works with, or null for admins, who work with all of them. */
export function departmentScope(staff: Pick<StaffView, 'role' | 'department'>): Department | null {
  return staff.role === 'ADMIN' ? null : staff.department;
}

export function canReview(
  staff: Pick<StaffView, 'role' | 'department'>,
  department: Department,
): boolean {
  const scope = departmentScope(staff);
  return scope === null || scope === department;
}

export const RECORD_TYPE_LABELS: Readonly<Record<RecordType, string>> = {
  PLOT_BOOKING: 'Plot booking',
  PAYMENT_RECEIPT: 'Payment received',
  PAYMENT_DISPUTE: 'Payment dispute',
  RECOVERY_PROMISE: 'Promise to pay',
  COMPLAINT: 'Complaint',
  LEAD: 'New lead',
  TRANSFER_REQUEST: 'Plot transfer',
  POSSESSION_REQUEST: 'Possession request',
  GENERAL_INQUIRY: 'General question',
};

/** The version the reviewer saw. If someone changed the draft since, the request is refused. */
const version = z.number().int().positive();

export const EditDraftSchema = z
  .strictObject({
    version,
    recordType: z.enum(RECORD_TYPES),
    summary: z.string().trim().min(1).max(500),
    payload: z.unknown(),
  })
  .transform((edit, context) => {
    const result = RECORD_PAYLOAD_SCHEMAS[edit.recordType].safeParse(edit.payload);
    if (!result.success) {
      for (const issue of result.error.issues) {
        context.addIssue({
          code: 'custom',
          message: issue.message,
          path: ['payload', ...issue.path],
        });
      }
      return z.NEVER;
    }
    return { ...edit, payload: result.data };
  });
export type EditDraft = z.output<typeof EditDraftSchema>;

export const ApproveDraftSchema = z.strictObject({ version });
export type ApproveDraft = z.output<typeof ApproveDraftSchema>;

export const RejectDraftSchema = z.strictObject({
  version,
  reason: z.string().trim().min(3, 'Please give a reason').max(1_000),
});
export type RejectDraft = z.output<typeof RejectDraftSchema>;

/** Required fields that are still empty. A draft can only be approved when there are none. */
export function missingFields(recordType: RecordType, payload: Proposal['payload']): string[] {
  const values = payload as Readonly<Record<string, unknown>>;
  return REQUIRED_FIELDS[recordType].filter((field) => {
    const value = values[field];
    return value === null || value === undefined || (Array.isArray(value) && value.length === 0);
  });
}

const REFERENCE_PREFIX: Readonly<Record<Department, string>> = {
  SALES: 'SAL',
  FINANCE: 'FIN',
  RECOVERY: 'REC',
  CUSTOMER_SERVICE: 'CS',
  MARKETING_LEADS: 'MKT',
  FILE_TRANSFER_POSSESSION: 'FTP',
};

/** Human-readable number of an official record, e.g. SAL-000042. */
export function recordReference(department: Department, serial: number): string {
  return `${REFERENCE_PREFIX[department]}-${String(serial).padStart(6, '0')}`;
}

export const ListRecordsSchema = z.strictObject({
  department: DepartmentSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
});
export type ListRecords = z.output<typeof ListRecordsSchema>;

export interface RecordView {
  readonly id: string;
  readonly reference: string;
  readonly department: Department;
  readonly recordType: RecordType;
  readonly summary: string;
  readonly plotCode: string | null;
  readonly approvedBy: string;
  readonly approvedAt: string;
  readonly messageId: string;
}

export interface RecordPage {
  readonly items: readonly RecordView[];
  readonly nextCursor: string | null;
}
