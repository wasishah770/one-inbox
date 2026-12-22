import { z } from 'zod';
import { DepartmentSchema, type Department } from './departments.js';
import { pagingFields, type Page } from './paging.js';
import type { Proposal, RecordType } from './records.js';
import type { RecordStatus } from './review.js';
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

/** The two lists of the inbox: messages that still need something, and finished ones. */
export const STAGES = ['TO_DO', 'DONE'] as const;
export type Stage = (typeof STAGES)[number];

export const STAGE_STATUSES: Readonly<Record<Stage, readonly MessageStatus[]>> = {
  TO_DO: ['RECEIVED', 'PROCESSING', 'FAILED', 'NEEDS_INFO', 'AWAITING_REVIEW'],
  DONE: ['COMPLETED'],
};

/** Limits for one message. The total stays under Vercel's 4.5 MB request limit. */
export const UPLOAD_LIMITS = {
  maxFiles: 4,
  maxTotalBytes: 4 * 1024 * 1024,
  /** Groq accepts images up to 4 MB after base64 encoding, which adds a third. */
  maxImageBytes: 2.9 * 1024 * 1024,
} as const;

/** Form fields often arrive as empty strings; treat those as absent. */
export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((value) => (value === '' ? undefined : value));

export const optionalPhone = optionalText(30).transform((value, context) => {
  if (value === undefined) return undefined;
  const phone = normalizePkPhone(value);
  if (phone === null) {
    context.addIssue({ code: 'custom', message: 'Not a valid Pakistani phone number' });
    return z.NEVER;
  }
  return phone;
});

/** Fields sent with POST /v1/messages. Files travel in the same form under "files". */
export const CreateMessageSchema = z.strictObject({
  channel: z.enum(MESSAGE_CHANNELS).default('WEB'),
  /** The sender's own ID for the message. Sending it again returns the first message. */
  externalId: optionalText(255),
  senderName: optionalText(120),
  senderPhone: optionalPhone,
  senderEmail: optionalText(254).pipe(z.email().optional()),
  body: optionalText(10_000),
});
export type CreateMessage = z.output<typeof CreateMessageSchema>;

export const ListMessagesSchema = z.strictObject({
  stage: z.enum(STAGES).optional(),
  /** Finds text in the message, its files, its drafts, and the sender's name or phone. */
  q: optionalText(100),
  department: DepartmentSchema.optional(),
  ...pagingFields,
});
export type ListMessages = z.output<typeof ListMessagesSchema>;

export interface DraftSummary {
  readonly id: string;
  readonly department: Department;
  readonly recordType: RecordType;
  readonly summary: string;
  readonly plotCode: string | null;
  readonly status: DraftView['status'];
}

export interface MessageSummary {
  readonly id: string;
  readonly channel: MessageChannel;
  readonly senderName: string | null;
  readonly senderPhone: string | null;
  readonly preview: string;
  readonly receivedAt: string;
  readonly status: MessageStatus;
  /** True while the message waits for the agent or is being read. */
  readonly queued: boolean;
  /** Set while a queued message waits because the allowance of the AI service is used up. */
  readonly pausedUntil: string | null;
  readonly attachmentCount: number;
  readonly drafts: readonly DraftSummary[];
}

export type MessagePage = Page<MessageSummary>;

export const OverviewQuerySchema = z.strictObject({ department: DepartmentSchema.optional() });
export type OverviewQuery = z.output<typeof OverviewQuerySchema>;

export interface InboxOverview {
  /** Messages in each list. */
  readonly stages: Readonly<Record<Stage, number>>;
  /** Drafts that wait for a decision, for each department the staff member works with. */
  readonly waiting: Readonly<Partial<Record<Department, number>>>;
  /** When the AI goes on reading, if its allowance is used up now. */
  readonly aiPausedUntil: string | null;
}

export interface AttachmentView {
  readonly id: string;
  readonly kind: 'VOICE' | 'IMAGE';
  readonly contentType: string;
  readonly sizeBytes: number;
  /** Transcript of a voice note, or the text read from an image. */
  readonly extractedText: string | null;
  readonly extractionStatus: 'PENDING' | 'SUCCEEDED' | 'FAILED';
  /** The answer it came with, or null if it came with the message itself. */
  readonly replyId: string | null;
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
  /** The official record an approval created. */
  readonly record: {
    readonly id: string;
    readonly reference: string;
    readonly status: RecordStatus;
  } | null;
}

/** An answer the sender gave to our questions. */
export interface ReplyView {
  readonly id: string;
  /** Null for an answer that is only a voice note or photo. */
  readonly body: string | null;
  /** What was asked. Empty for answers from before this was stored. */
  readonly questions: readonly string[];
  /** Null when the sender wrote it on our own page. */
  readonly addedBy: string | null;
  readonly createdAt: string;
}

export interface HistoryEntry {
  readonly at: string;
  /** Name of the staff member, "The sender", or null for the AI and the system. */
  readonly who: string | null;
  readonly action: string;
  readonly recordType: RecordType | null;
}

export interface MessageDetail extends Omit<
  MessageSummary,
  'preview' | 'attachmentCount' | 'drafts'
> {
  readonly senderEmail: string | null;
  /** Written on our own page, where the sender sees our questions and answers them. */
  readonly fromChat: boolean;
  readonly body: string | null;
  readonly attachments: readonly AttachmentView[];
  readonly replies: readonly ReplyView[];
  readonly drafts: readonly DraftView[];
  readonly history: readonly HistoryEntry[];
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
