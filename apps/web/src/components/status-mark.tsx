import type { MessageStatus } from '@one-inbox/shared';
import { STATUS_LABELS } from '@/lib/format';

/** Yellow means "staff can act now", red means "something went wrong". */
const MARKS: Readonly<Record<MessageStatus, string>> = {
  RECEIVED: 'border-2 border-ink bg-card',
  PROCESSING: 'animate-pulse bg-pencil',
  NEEDS_INFO: 'border-2 border-ink bg-[linear-gradient(135deg,var(--color-marker)_50%,#fff_50%)]',
  AWAITING_REVIEW: 'border-2 border-ink bg-marker',
  COMPLETED: 'bg-ink',
  FAILED: 'bg-alarm',
};

export function StatusMark({
  status,
  label = STATUS_LABELS[status],
}: {
  status: MessageStatus;
  label?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-2 font-semibold ${status === 'FAILED' ? 'text-alarm' : ''}`}
    >
      <span aria-hidden className={`size-3 flex-none ${MARKS[status]}`} />
      {label}
    </span>
  );
}
