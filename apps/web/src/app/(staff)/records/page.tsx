import {
  departmentScope,
  ListRecordsSchema,
  RECORD_TYPE_LABELS,
  type RecordPage,
  type RecordView,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import { notFound, redirect } from 'next/navigation';
import { Pager } from '@/components/pager';
import { RowLink, Table, type Column } from '@/components/table';
import { Tag } from '@/components/tag';
import { SearchNote, Toolbar } from '@/components/toolbar';
import { currentStaff, readApi } from '@/lib/api';
import { SHORT_NAMES } from '@/lib/departments';
import { formatPkr, shortTime } from '@/lib/format';
import { lastPage } from '@/lib/pages';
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
  const { department, q, page, limit } = parsed.data;
  // A search looks everywhere.
  const status = q === undefined ? (parsed.data.status ?? 'OPEN') : undefined;
  const [staff, { counts, items, total }] = await Promise.all([
    currentStaff(),
    readApi<RecordPage>(`records${queryOf({ department, status, q, page, limit })}`),
  ]);
  const pageHref = (number: number) =>
    `/records${queryOf({ department, status, q, page: number === 1 ? undefined : number })}`;
  // The last row of the last page was closed in the meantime.
  if (items.length === 0 && page > 1) redirect(pageHref(lastPage(total, limit)));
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
      <Table
        label="Records"
        columns={admin ? COLUMNS : COLUMNS.filter(({ label }) => label !== 'Department')}
        empty={
          status === undefined
            ? 'No record matches this search.'
            : status === 'OPEN'
              ? 'Nothing to do. Records appear here when you approve them in the inbox.'
              : 'Nothing here yet.'
        }
        footer={<Pager page={page} pageSize={limit} total={total} href={pageHref} />}
      >
        {items.map((record) => (
          <RecordRow key={record.id} record={record} showDepartment={admin} />
        ))}
      </Table>
    </>
  );
}

const COLUMNS: readonly Column[] = [
  { label: 'Number', className: 'w-[105px] sm:w-[125px]' },
  { label: 'Record' },
  { label: 'Plot', className: 'max-md:hidden w-[80px]' },
  { label: 'Department', className: 'max-lg:hidden w-[150px]' },
  { label: 'Amount', className: 'max-md:hidden w-[135px] text-right' },
  { label: 'Status', className: 'w-[100px]' },
  { label: 'Approved', className: 'max-md:hidden w-[95px]' },
];

function RecordRow({ record, showDepartment }: { record: RecordView; showDepartment: boolean }) {
  const amount = record.amountPkr === null ? null : formatPkr(record.amountPkr);
  return (
    <tr>
      <td className="whitespace-nowrap tabular-nums max-sm:text-sm">{record.reference}</td>
      <td>
        <RowLink href={`/records/${record.id}`}>
          <span className="font-semibold">{RECORD_TYPE_LABELS[record.recordType]}</span>
        </RowLink>
        <span className="block md:hidden">
          {[record.plotCode, amount]
            .filter((value) => value !== null)
            .map((value) => (
              <span key={value} className="block whitespace-nowrap">
                {value}
              </span>
            ))}
        </span>
        <span className="line-clamp-2 text-pencil md:line-clamp-1">{record.summary}</span>
      </td>
      <td className="whitespace-nowrap max-md:hidden">{record.plotCode ?? '–'}</td>
      {showDepartment && (
        <td className="whitespace-nowrap max-lg:hidden">{SHORT_NAMES[record.department]}</td>
      )}
      <td className="text-right whitespace-nowrap tabular-nums max-md:hidden">{amount ?? '–'}</td>
      <td>
        <Tag state={record.status} />
      </td>
      <td className="whitespace-nowrap text-pencil max-md:hidden">
        {shortTime(record.approvedAt, new Date())}
      </td>
    </tr>
  );
}
