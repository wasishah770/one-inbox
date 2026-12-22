import { z } from 'zod';
import { DEPARTMENT_CODES, DepartmentSchema, type Department } from './departments.js';
import { pagingFields, type Page } from './paging.js';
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

const draftFields = {
  recordType: z.enum(RECORD_TYPES),
  summary: z.string().trim().min(1, 'Please write a summary').max(500),
  payload: z.unknown(),
};

/** Checks the payload against the chosen record type. */
function withPayload<T extends { recordType: RecordType; payload: unknown }>(
  draft: T,
  context: z.core.$RefinementCtx,
): Omit<T, 'payload'> & { payload: Proposal['payload'] } {
  const result = RECORD_PAYLOAD_SCHEMAS[draft.recordType].safeParse(draft.payload);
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
  return { ...draft, payload: result.data };
}

export const EditDraftSchema = z.strictObject({ version, ...draftFields }).transform(withPayload);
export type EditDraft = z.output<typeof EditDraftSchema>;

/** A draft that staff write themselves, for example when the AI could not read the message. */
export const CreateDraftSchema = z.strictObject(draftFields).transform(withPayload);
export type CreateDraft = z.output<typeof CreateDraftSchema>;

/** The sender's answer to the open questions of a draft. */
export const ReplySchema = z.strictObject({
  version,
  text: z.string().trim().min(1, 'Paste the answer first').max(2_000),
});
export type Reply = z.output<typeof ReplySchema>;

export interface ReplyResult {
  /** False if the AI could not read the answer. It is stored either way. */
  readonly read: boolean;
  /** True if the reason is that the allowance of the AI service is used up. */
  readonly aiLimited: boolean;
  readonly stillMissing: number;
}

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

/** Reads a record number the way people type it: "SAL-000042", "sal 42". */
export function parseRecordReference(
  input: string,
): { department: Department; serial: number } | null {
  const [, prefix, serial] = /^([a-z]{2,3})[\s-]*(\d{1,9})$/i.exec(input.trim()) ?? [];
  if (prefix === undefined || serial === undefined) return null;
  const department = DEPARTMENT_CODES.find(
    (code) => REFERENCE_PREFIX[code] === prefix.toUpperCase(),
  );
  return department === undefined ? null : { department, serial: Number(serial) };
}

/** What happened to an official record after its approval. */
export const RECORD_STATUSES = ['OPEN', 'DONE', 'CANCELLED'] as const;
export type RecordStatus = (typeof RECORD_STATUSES)[number];

export const CloseRecordSchema = z
  .strictObject({
    outcome: z.enum(['DONE', 'CANCELLED']),
    note: z.string().trim().max(1_000).default(''),
  })
  .refine(({ outcome, note }) => outcome === 'DONE' || note.length >= 3, {
    path: ['note'],
    error: 'Please give a reason',
  });
export type CloseRecord = z.output<typeof CloseRecordSchema>;

export const ListRecordsSchema = z.strictObject({
  status: z.enum(RECORD_STATUSES).optional(),
  /** Finds a number such as SAL-000042, a plot, or words of the summary. */
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((value) => (value === '' ? undefined : value)),
  department: DepartmentSchema.optional(),
  ...pagingFields,
});
export type ListRecords = z.output<typeof ListRecordsSchema>;

export interface RecordView {
  readonly id: string;
  readonly reference: string;
  readonly department: Department;
  readonly recordType: RecordType;
  readonly summary: string;
  readonly plotCode: string | null;
  /** The main amount of the record, if it has one. */
  readonly amountPkr: number | null;
  readonly status: RecordStatus;
  readonly approvedBy: string;
  readonly approvedAt: string;
  readonly messageId: string;
}

export interface RecordDetail extends RecordView {
  readonly payload: Proposal['payload'];
  readonly closedBy: string | null;
  readonly closedAt: string | null;
  readonly closeNote: string | null;
}

export interface RecordPage extends Page<RecordView> {
  /** Records per status, for the same department and search. */
  readonly counts: Readonly<Record<RecordStatus, number>>;
}
