import { z } from 'zod';
import { optionalPhone, optionalText, type AttachmentView } from './inbox.js';

// Contracts of the public page where senders write to us. They hold only what a sender may know:
// never a draft, a name from the register, or a due.

export const CHAT_TEXT_LENGTH = 2_000;

/** Fields sent with POST /v1/chat. Files travel in the same form under "files". */
export const ChatMessageSchema = z.strictObject({
  /** Name and number are needed with the first message only. */
  senderName: optionalText(120),
  senderPhone: optionalPhone,
  body: optionalText(CHAT_TEXT_LENGTH),
});
export type ChatMessage = z.output<typeof ChatMessageSchema>;

/**
 * - READING: the AI works on it
 * - ASKING: the questions wait for an answer
 * - RECEIVED: staff continue with it
 * - CLOSED: staff have finished it
 */
export type ChatState = 'READING' | 'ASKING' | 'RECEIVED' | 'CLOSED';

export type ChatFile = Pick<AttachmentView, 'id' | 'kind'>;

export interface ChatItem {
  readonly id: string;
  readonly body: string | null;
  readonly sentAt: string;
  readonly files: readonly ChatFile[];
  readonly answers: readonly {
    readonly id: string;
    readonly questions: readonly string[];
    readonly body: string | null;
    readonly sentAt: string;
    readonly files: readonly ChatFile[];
  }[];
  readonly state: ChatState;
  /** What we need to know now. Empty unless the state is ASKING. */
  readonly questions: readonly string[];
  /** Numbers of the records that staff approved, such as CS-000012. */
  readonly references: readonly string[];
}

export interface ChatView {
  readonly senderName: string | null;
  /** Oldest first. */
  readonly items: readonly ChatItem[];
  /** True if the next text belongs to the last message instead of starting a new one. */
  readonly takesAnswer: boolean;
}
