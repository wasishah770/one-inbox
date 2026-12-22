import type { MessageChannel, MessageStatus } from '@one-inbox/shared';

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
  AWAITING_REVIEW: 'Ready to review',
  COMPLETED: 'Done',
  FAILED: 'Could not be read',
};
