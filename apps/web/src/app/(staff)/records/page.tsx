import {
  DEPARTMENT_CODES,
  departmentLabel,
  departmentScope,
  ListRecordsSchema,
  RECORD_TYPE_LABELS,
  type Department,
  type RecordPage,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { currentStaff, readApi } from '@/lib/api';
import { SHORT_NAMES } from '@/lib/departments';
import { formatTime } from '@/lib/format';

export const metadata: Metadata = { title: 'Records' };

function recordsLink(department?: Department, cursor?: string): string {
  const query = new URLSearchParams();
  if (department !== undefined) query.set('department', department);
  if (cursor !== undefined) query.set('cursor', cursor);
  return query.size === 0 ? '/records' : `/records?${query}`;
}

export default async function RecordsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = ListRecordsSchema.safeParse(await searchParams);
  if (!parsed.success) notFound();
  const { department, cursor } = parsed.data;
  const [staff, { items, nextCursor }] = await Promise.all([
    currentStaff(),
    readApi<RecordPage>(recordsLink(department, cursor).slice(1)),
  ]);
  const own = departmentScope(staff);

  return (
    <>
      <h1 className="pt-6 text-[clamp(2rem,4.6vw,3.6rem)] leading-none font-extrabold tracking-[-0.04em]">
        Records
      </h1>
      <p className="mt-3 max-w-[62ch] text-lg">
        {own === null
          ? 'Everything staff approved.'
          : `Everything approved for ${departmentLabel(own)}.`}{' '}
        A record is only created when a person approves a draft.
      </p>
      {own === null ? (
        <nav aria-label="Filter by department" className="mt-8 flex gap-1 overflow-x-auto">
          {[undefined, ...DEPARTMENT_CODES].map((code) => (
            <Link
              key={code ?? 'ALL'}
              href={recordsLink(code)}
              aria-current={code === department ? 'true' : undefined}
              className={`flex min-h-11 flex-none items-center rounded-t-[3px] px-4 font-semibold ${code === department ? 'bg-card' : 'hover:bg-kerb'}`}
            >
              {code === undefined ? 'All' : SHORT_NAMES[code]}
            </Link>
          ))}
        </nav>
      ) : (
        <div className="mt-8" />
      )}
      <div className="overflow-x-auto bg-card shadow-card">
        {items.length === 0 ? (
          <p className="px-5 py-14 text-lg">
            Nothing has been approved here yet.{' '}
            <Link href="/" className="text-link">
              Go to the inbox
            </Link>
          </p>
        ) : (
          <table className="w-full text-left">
            <thead className="border-b-2 border-ink text-sm">
              <tr>
                <th className="px-5 py-3 font-semibold">Number</th>
                <th className="px-3 py-3 font-semibold">Record</th>
                <th className="px-3 py-3 font-semibold max-sm:hidden">Plot</th>
                <th className="px-3 py-3 pr-5 font-semibold max-md:hidden">Approved by</th>
              </tr>
            </thead>
            <tbody>
              {items.map((record) => (
                <tr key={record.id} className="border-b border-kerb align-top last:border-b-0">
                  <td className="px-5 py-4 font-semibold whitespace-nowrap tabular-nums">
                    <Link href={`/messages/${record.messageId}`} className="text-link">
                      {record.reference}
                    </Link>
                  </td>
                  <td className="px-3 py-4">
                    <span className="block font-semibold">
                      {RECORD_TYPE_LABELS[record.recordType]}
                    </span>
                    <span className="block max-w-[70ch]">{record.summary}</span>
                  </td>
                  <td className="px-3 py-4 whitespace-nowrap max-sm:hidden">
                    {record.plotCode ?? ''}
                  </td>
                  <td className="px-3 py-4 pr-5 whitespace-nowrap max-md:hidden">
                    <span className="block">{record.approvedBy}</span>
                    <span className="block text-sm text-pencil">
                      {formatTime(record.approvedAt)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {nextCursor !== null && (
        <Link
          href={recordsLink(department, nextCursor)}
          className="text-link mt-5 inline-block py-2 font-semibold"
        >
          Older records
        </Link>
      )}
    </>
  );
}
