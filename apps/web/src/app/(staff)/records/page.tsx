import {
  departmentScope,
  ListRecordsSchema,
  RECORD_TYPE_LABELS,
  type RecordPage,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { List, ListRow, RowTitle } from '@/components/list';
import { Tag } from '@/components/tag';
import { SearchNote, Toolbar } from '@/components/toolbar';
import { currentStaff, readApi } from '@/lib/api';
import { SHORT_NAMES } from '@/lib/departments';
import { formatPkr, shortTime } from '@/lib/format';
import { queryOf } from '@/lib/query';

export const metadata: Metadata = { title: 'Records' };

export default async function RecordsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  // "All departments" in the filter sends an empty value.
  const parsed = ListRecordsSchema.safeParse({ ...raw, department: raw.department || undefined });
  if (!parsed.success) notFound();
  const { department, q, cursor } = parsed.data;
  // A search looks everywhere.
  const status = q === undefined ? (parsed.data.status ?? 'OPEN') : undefined;
  const [staff, { counts, items, nextCursor }] = await Promise.all([
    currentStaff(),
    readApi<RecordPage>(`records${queryOf({ department, status, q, cursor })}`),
  ]);
  const admin = departmentScope(staff) === null;

  return (
    <>
      <h1 className="page-title flex min-h-11 items-center pt-4">Records</h1>
      <Toolbar
        path="/records"
        param="status"
        tabs={[
          { code: 'OPEN', label: 'To do', count: counts.OPEN },
          { code: 'DONE', label: 'Done' },
          { code: 'CANCELLED', label: 'Cancelled' },
        ]}
        current={status}
        department={department}
        chooseDepartment={admin}
        q={q}
      />
      {q !== undefined && <SearchNote q={q} clear={`/records${queryOf({ department })}`} />}
      <List
        empty={
          status === undefined
            ? 'No record matches this search.'
            : status === 'OPEN'
              ? 'Nothing to do. Records appear here when you approve them in the inbox.'
              : 'Nothing here yet.'
        }
      >
        {items.map((record) => (
          <ListRow
            key={record.id}
            href={`/records/${record.id}`}
            lead={record.reference}
            title={
              <RowTitle
                kind={RECORD_TYPE_LABELS[record.recordType]}
                details={[
                  ...(record.plotCode === null ? [] : [record.plotCode]),
                  ...(record.amountPkr === null ? [] : [formatPkr(record.amountPkr)]),
                  ...(admin ? [SHORT_NAMES[record.department]] : []),
                ]}
              />
            }
            text={record.summary}
            tag={<Tag state={record.status} />}
            time={shortTime(record.approvedAt, new Date())}
          />
        ))}
      </List>
      {nextCursor !== null && (
        <Link
          href={`/records${queryOf({ department, status, q, cursor: nextCursor })}`}
          className="text-link mt-5 inline-block py-2 font-semibold"
        >
          Older
        </Link>
      )}
    </>
  );
}
