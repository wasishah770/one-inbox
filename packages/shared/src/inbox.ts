import { z } from 'zod';
import { DepartmentSchema, type Department } from './departments.js';
import type { Proposal, RecordType } from './records.js';
import { normalizePkPhone } from './text.js';

// Contracts of the inbox API, shared by the API and the web app.

export const MESSAGE_CHANNELS = ['WHATSAPP', 'SMS', 'EMAIL', 'WEB'] as const;
export type MessageChannel = (typeof MESSAGE_CHANNELS)[number];

export const MESSAGE_STATUSES = [
  'RECEIVED',
  'PROCESSING',
  'NEEDS_INFO',
  'AWAITING_REVIEW',
  'COMPLETED',
  'FAILED',
] as const;
export type MessageStatus = (typeof MESSAGE_STATUSES)[number];

/** Limits for one message. The total stays under Vercel's 4.5 MB request limit. */
export const UPLOAD_LIMITS = {
  maxFiles: 4,
  maxTotalBytes: 4 * 1024 * 1024,
  /** Groq accepts images up to 4 MB after base64 encoding, which adds a third. */
  maxImageBytes: 2.9 * 1024 * 1024,
} as const;

/** Form fields often arrive as empty strings; treat those as absent. */
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === '' ? undefined : value));

/** Fields sent with POST /v1/messages. Files travel in the same form under "files". */
export const CreateMessageSchema = z.strictObject({
  channel: z.enum(MESSAGE_CHANNELS).default('WEB'),
  /** The sender's own ID for the message. Sending it again returns the first message. */
  externalId: optionalText(255),
  senderName: optionalText(120),
  senderPhone: optionalText(30).transform((value, context) => {
    if (value === undefined) return undefined;
    const phone = normalizePkPhone(value);
    if (phone === null) {
      context.addIssue({ code: 'custom', message: 'Not a valid Pakistani phone number' });
      return z.NEVER;
    }
    return phone;
  }),
  senderEmail: optionalText(254).pipe(z.email().optional()),
  body: optionalText(10_000),
});
export type CreateMessage = z.output<typeof CreateMessageSchema>;

export const ListMessagesSchema = z.strictObject({
  status: z.enum(MESSAGE_STATUSES).optional(),
  department: DepartmentSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  /** The nextCursor of the previous page. */
  cursor: z.uuid().optional(),
});
export type ListMessages = z.output<typeof ListMessagesSchema>;

export interface MessageSummary {
  readonly id: string;
  readonly channel: MessageChannel;
  readonly senderName: string | null;
  readonly senderPhone: string | null;
  readonly preview: string;
  readonly receivedAt: string;
  readonly status: MessageStatus;
  readonly attachmentCount: number;
  readonly departments: readonly Department[];
}

export interface MessagePage {
  readonly items: readonly MessageSummary[];
  readonly nextCursor: string | null;
}

/** Drafts that wait for a decision, for each department the staff member works with. */
export interface InboxOverview {
  readonly waiting: Readonly<Partial<Record<Department, number>>>;
}

export interface AttachmentView {
  readonly id: string;
  readonly kind: 'VOICE' | 'IMAGE';
  readonly contentType: string;
  readonly sizeBytes: number;
  /** Transcript of a voice note, or the text read from an image. */
  readonly extractedText: string | null;
  readonly extractionStatus: 'PENDING' | 'SUCCEEDED' | 'FAILED';
}

export interface DraftView {
  readonly id: string;
  readonly department: Department;
  readonly recordType: RecordType;
  readonly payload: Proposal['payload'];
  readonly summary: string;
  readonly openQuestions: readonly string[];
  readonly warnings: readonly string[];
  readonly status: 'PENDING_REVIEW' | 'NEEDS_INFO' | 'APPROVED' | 'REJECTED';
  readonly version: number;
  readonly reviewedBy: string | null;
  readonly reviewNote: string | null;
  /** Reference of the official record, once approved. */
  readonly recordReference: string | null;
}

export interface MessageDetail extends Omit<MessageSummary, 'preview' | 'attachmentCount'> {
  readonly senderEmail: string | null;
  /** True while the message waits for the agent or is being read. */
  readonly queued: boolean;
  readonly body: string | null;
  readonly attachments: readonly AttachmentView[];
  readonly drafts: readonly DraftView[];
  /** What the agent looked up in its latest run. */
  readonly lookups: readonly {
    readonly tool: string;
    readonly arguments: unknown;
    readonly result: unknown;
  }[];
}

export interface MessageReceipt {
  readonly id: string;
  readonly status: MessageStatus;
  /** True if this externalId was already received; nothing new was stored. */
  readonly duplicate: boolean;
}
