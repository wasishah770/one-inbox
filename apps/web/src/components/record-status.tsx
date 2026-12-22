import type { RecordStatus as Status } from '@one-inbox/shared';
import { RECORD_STATUS_LABELS } from '@/lib/format';

const MARKS: Readonly<Record<Status, string>> = {
  OPEN: 'border-2 border-ink bg-marker',
  DONE: 'bg-ink',
  CANCELLED: 'border-2 border-alarm',
};

export function RecordStatus({ status }: { status: Status }) {
  return (
    <span
      className={`inline-flex items-center gap-2 font-semibold whitespace-nowrap ${status === 'CANCELLED' ? 'text-alarm' : ''}`}
    >
      <span aria-hidden className={`size-3 flex-none ${MARKS[status]}`} />
      {RECORD_STATUS_LABELS[status]}
    </span>
  );
}
