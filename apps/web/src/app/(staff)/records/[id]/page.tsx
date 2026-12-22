import { departmentLabel, RECORD_TYPE_LABELS, type RecordDetail } from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Facts } from '@/components/draft-fields';
import { PlotPlate } from '@/components/plot-plate';
import { RecordActions } from '@/components/record-actions';
import { RecordStatus } from '@/components/record-status';
import { readApi } from '@/lib/api';
import { formatTime } from '@/lib/format';

export const metadata: Metadata = { title: 'Record' };

export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = await readApi<RecordDetail>(`records/${encodeURIComponent(id)}`);

  return (
    <div className="max-w-[860px]">
      <Link
        href="/records"
        className="text-link mt-1 inline-flex min-h-11 items-center font-semibold"
      >
        Back to the records
      </Link>
      <article className="mt-3 rounded-[2px] bg-card p-5 shadow-high sm:p-8">
        <header className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 border-b-[5px] border-double border-ink pb-5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
            <PlotPlate code={record.plotCode} large />
            <div>
              <h1 className="text-[1.9rem] leading-tight font-extrabold tracking-[-0.03em]">
                {RECORD_TYPE_LABELS[record.recordType]}
              </h1>
              <p className="text-pencil">{departmentLabel(record.department)}</p>
            </div>
          </div>
          <div className="sm:text-right">
            <p className="text-xl font-extrabold tabular-nums">{record.reference}</p>
            <RecordStatus status={record.status} />
          </div>
        </header>
        <p className="mt-5 mb-6 max-w-[62ch] text-lg">{record.summary}</p>
        <Facts recordType={record.recordType} payload={record.payload} />
        <div className="border-t border-kerb pt-4">
          <p>
            Approved by {record.approvedBy}, {formatTime(record.approvedAt)}.{' '}
            <Link href={`/messages/${record.messageId}`} className="text-link font-semibold">
              See the original message
            </Link>
          </p>
          {record.closedAt !== null && (
            <p className="mt-1">
              {record.status === 'DONE' ? 'Marked as done' : 'Cancelled'} by {record.closedBy},{' '}
              {formatTime(record.closedAt)}.{record.closeNote !== null && ` "${record.closeNote}"`}
            </p>
          )}
        </div>
        <RecordActions record={record} />
      </article>
    </div>
  );
}
