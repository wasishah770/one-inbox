import { RECORD_TYPE_LABELS, type HistoryEntry } from '@one-inbox/shared';

const SENTENCES: Readonly<Record<string, (what: string) => string>> = {
  'message.received': () => 'added the message',
  'chat.message_sent': () => 'sent the message on the website',
  'chat.answered': () => 'answered the question',
  'message.reply_added': () => 'added an answer from the sender',
  'message.dismissed': () => 'closed the message without a record',
  'message.processing_failed': () => 'could not read the message',
  'message.ai_limit_reached': () => 'had no free requests left and will try again later',
  'drafts.proposed': () => 'read the message and wrote a draft',
  'draft.answer_filled': (what) => `used the answer for the ${what}`,
  'draft.created': (what) => `wrote the ${what} by hand`,
  'draft.edited': (what) => `changed the ${what}`,
  'draft.approved': (what) => `approved the ${what}`,
  'draft.rejected': (what) => `rejected the ${what}`,
  'draft.reopened': (what) => `opened the ${what} again`,
  'record.done': (what) => `marked the ${what} as done`,
  'record.cancelled': (what) => `cancelled the ${what}`,
  'record.reopened': (what) => `put the ${what} back to work`,
};

/** One line of the history, such as "Sana Malik approved the plot booking". */
export function describeEntry({ who, action, recordType }: HistoryEntry): string {
  const what = recordType === null ? 'draft' : RECORD_TYPE_LABELS[recordType].toLowerCase();
  return `${who ?? 'The AI'} ${SENTENCES[action]?.(what) ?? action}`;
}
