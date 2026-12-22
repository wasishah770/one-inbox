import {
  DEPARTMENT_CODES,
  departmentLabel,
  departmentScope,
  ListRecordsSchema,
  RECORD_STATUSES,
  type RecordPage,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { RecordTable } from '@/components/record-table';
import { SearchForm } from '@/components/search-form';
import { currentStaff, readApi } from '@/lib/api';
import { SHORT_NAMES } from '@/lib/departments';
import { RECORD_STATUS_LABELS } from '@/lib/format';
import { queryOf } from '@/lib/query';

export const metadata: Metadata = { title: 'Records' };

export default async function RecordsPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  // "All departments" in the list below sends an empty value.
  const parsed = ListRecordsSchema.safeParse({ ...raw, department: raw.department || undefined });
  if (!parsed.success) notFound();
  const { department, status, q, cursor } = parsed.data;
  const [staff, { counts, items, nextCursor }] = await Promise.all([
    currentStaff(),
    readApi<RecordPage>(`records${queryOf({ department, status, q, cursor })}`),
  ]);
  const own = departmentScope(staff);
  const filtered = q !== undefined || department !== undefined || status !== undefined;

  return (
    <>
      <h1 className="pt-4 text-[2.1rem] leading-tight font-extrabold tracking-[-0.035em]">
        Records
      </h1>
      <p className="text-pencil">
        {own === null
          ? 'Everything your staff approved.'
          : `Everything approved for ${departmentLabel(own)}.`}{' '}
        Open a record to mark it as done or cancel it.
      </p>

      <nav aria-label="Filter by status" className="mt-6 flex gap-1.5 overflow-x-auto">
        {[undefined, ...RECORD_STATUSES].map((code) => {
          const count =
            code === undefined ? counts.OPEN + counts.DONE + counts.CANCELLED : counts[code];
          return (
            <Link
              key={code ?? 'ALL'}
              href={`/records${queryOf({ department, status: code, q })}`}
              aria-current={code === status ? 'true' : undefined}
              className={`flex min-h-12 flex-none items-center gap-1.5 rounded-t-[4px] px-2.5 font-bold max-sm:text-[15px] sm:px-6 ${code === status ? 'bg-card' : 'bg-[#cbcac2] hover:bg-[#e6e5df]'}`}
            >
              {code === undefined ? 'All' : RECORD_STATUS_LABELS[code]}
              <span className="font-medium tabular-nums">({count})</span>
            </Link>
          );
        })}
      </nav>
      <div className="bg-card shadow-card">
        <div className="flex flex-wrap items-center gap-4 px-4 pt-5 pb-3">
          <SearchForm
            action="/records"
            label="Search records"
            placeholder="Number, plot, name or words"
            q={q}
          >
            {status !== undefined && <input type="hidden" name="status" value={status} />}
            {own === null && (
              <select
                name="department"
                aria-label="Department"
                defaultValue={department ?? ''}
                key={department}
                className="input w-auto"
              >
                <option value="">All departments</option>
                {DEPARTMENT_CODES.map((code) => (
                  <option key={code} value={code}>
                    {SHORT_NAMES[code]}
                  </option>
                ))}
              </select>
            )}
          </SearchForm>
          {filtered && (
            <Link href="/records" className="text-link">
              Show all records
            </Link>
          )}
        </div>
        {items.length === 0 ? (
          <p className="border-t border-kerb px-5 py-14 text-lg">
            {filtered
              ? 'No record matches this.'
              : 'Nothing has been approved yet. A record is created when a person approves a draft.'}
          </p>
        ) : (
          <RecordTable records={items} showDepartments={own === null} />
        )}
      </div>
      {nextCursor !== null && (
        <Link
          href={`/records${queryOf({ department, status, q, cursor: nextCursor })}`}
          className="text-link mt-5 inline-block py-2 font-semibold"
        >
          Older records
        </Link>
      )}
    </>
  );
}
