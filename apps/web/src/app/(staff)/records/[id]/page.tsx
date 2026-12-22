import { departmentLabel, RECORD_TYPE_LABELS, type RecordDetail } from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Facts } from '@/components/draft-fields';
import { RecordActions } from '@/components/record-actions';
import { Tag } from '@/components/tag';
import { readApi } from '@/lib/api';
import { formatTime } from '@/lib/format';

export const metadata: Metadata = { title: 'Record' };

export default async function RecordPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const record = await readApi<RecordDetail>(`records/${encodeURIComponent(id)}`);

  return (
    <div className="max-w-[720px]">
      <Link
        href="/records"
        className="text-link mt-1 inline-flex min-h-11 items-center font-semibold"
      >
        Back to records
      </Link>
      <article className="sheet mt-3 p-5 sm:p-7">
        <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="text-2xl leading-tight font-extrabold tracking-[-0.02em]">
              {RECORD_TYPE_LABELS[record.recordType]}
            </h1>
            <p className="text-pencil">
              {record.reference}, {departmentLabel(record.department)}
            </p>
          </div>
          <Tag state={record.status} />
        </header>
        <p className="mt-4 mb-4">{record.summary}</p>
        <Facts recordType={record.recordType} payload={record.payload} />
        <div className="mt-4 text-pencil">
          <p>
            Approved by {record.approvedBy}, {formatTime(record.approvedAt)}.{' '}
            <Link href={`/messages/${record.messageId}`} className="text-link font-semibold">
              See the message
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
