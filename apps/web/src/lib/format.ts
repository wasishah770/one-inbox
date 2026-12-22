import type { MessageChannel, MessageStatus, RecordStatus, Stage } from '@one-inbox/shared';

const TIME_ZONE = 'Asia/Karachi';

export function formatPkr(amount: number): string {
  return `PKR ${amount.toLocaleString('en-US')}`;
}

/** The amount as people say it, e.g. "44 lakh", or null when it has no short form. */
export function spokenAmount(amount: number): string | null {
  for (const [unit, name] of [
    [10_000_000, 'crore'],
    [100_000, 'lakh'],
  ] as const) {
    if (amount >= unit) {
      const value = amount / unit;
      return Number.isInteger(value * 100) ? `${value} ${name}` : null;
    }
  }
  return null;
}

/** +923214455667 as it is written here: 0321-4455667. Other numbers stay as they are. */
export function formatPhone(phone: string): string {
  return phone.replace(/^\+92(3\d{2})(\d{7})$/, '0$1-$2');
}

export function senderLabel(sender: {
  readonly senderName: string | null;
  readonly senderPhone: string | null;
}): string {
  if (sender.senderName !== null) return sender.senderName;
  return sender.senderPhone === null ? 'Unknown sender' : formatPhone(sender.senderPhone);
}

/** A calendar date such as 2026-12-05, which has no time zone. */
export function formatDate(date: string): string {
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatTime(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  });
}

export function formatClock(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: TIME_ZONE,
  });
}

/** "Today", "Yesterday" or "Monday, 21 December 2026", by the calendar of Pakistan. */
export function dayLabel(iso: string, now: Date): string {
  const day = (instant: Date) => instant.toLocaleDateString('en-CA', { timeZone: TIME_ZONE });
  const received = new Date(iso);
  if (day(received) === day(now)) return 'Today';
  if (day(received) === day(new Date(now.getTime() - 24 * 60 * 60 * 1000))) return 'Yesterday';
  const [weekday, date] = [{ weekday: 'long' }, { dateStyle: 'long' }].map((options) =>
    received.toLocaleDateString('en-GB', {
      ...(options as Intl.DateTimeFormatOptions),
      timeZone: TIME_ZONE,
    }),
  );
  return `${weekday}, ${date}`;
}

export const CHANNEL_LABELS: Readonly<Record<MessageChannel, string>> = {
  WHATSAPP: 'WhatsApp',
  SMS: 'SMS',
  EMAIL: 'Email',
  WEB: 'Web form',
};

export const STATUS_LABELS: Readonly<Record<MessageStatus, string>> = {
  RECEIVED: 'New',
  PROCESSING: 'Being read',
  NEEDS_INFO: 'Details missing',
  AWAITING_REVIEW: 'Ready to check',
  COMPLETED: 'Done',
  FAILED: 'Could not be read',
};

/** The three steps of the inbox, with the one thing to know about each. */
export const STAGE_TEXT: Readonly<
  Record<Stage, { readonly name: string; readonly hint: string; readonly empty: string }>
> = {
  TO_READ: {
    name: 'New',
    hint: 'The AI reads these and writes a draft.',
    empty: 'No new messages. Everything has been read.',
  },
  TO_CHECK: {
    name: 'To check',
    hint: 'A draft is ready. You decide.',
    empty: 'Nothing waits for a decision.',
  },
  DONE: {
    name: 'Done',
    hint: 'Approved or rejected by a person.',
    empty: 'Nothing is finished yet.',
  },
};

export const RECORD_STATUS_LABELS: Readonly<Record<RecordStatus, string>> = {
  OPEN: 'To do',
  DONE: 'Done',
  CANCELLED: 'Cancelled',
};
