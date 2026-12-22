'use client';

import { DEPARTMENT_CODES, type Department } from '@one-inbox/shared';
import Form from 'next/form';
import Link from 'next/link';
import { SHORT_NAMES } from '@/lib/departments';
import { queryOf } from '@/lib/query';

export interface Tab {
  readonly code: string;
  readonly label: string;
  readonly count?: number;
}

/** The tabs of a table and its search. A page without its own department filter gets one here. */
export function Toolbar({
  path,
  param,
  tabs,
  current,
  department,
  chooseDepartment = false,
  q,
}: {
  path: '/' | '/records';
  /** The name of the address parameter that holds the tab. */
  param: 'stage' | 'status';
  tabs: readonly Tab[];
  /** Undefined during a search, which looks in all tabs. */
  current: string | undefined;
  department: Department | undefined;
  chooseDepartment?: boolean;
  q: string | undefined;
}) {
  return (
    <div className="mt-5 mb-4 flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <nav aria-label="Lists" className="flex gap-1">
        {tabs.map(({ code, label, count }) => (
          <Link
            key={code}
            href={`${path}${queryOf({ [param]: code, department })}`}
            aria-current={code === current ? 'true' : undefined}
            className={`flex min-h-11 items-center gap-2 rounded-[6px] px-4 font-semibold ${code === current ? 'bg-ink text-card' : 'hover:bg-ink/[0.07]'}`}
          >
            {label}
            {count !== undefined && <span className="tabular-nums opacity-70">{count}</span>}
          </Link>
        ))}
      </nav>
      <Form action={path} role="search" className="flex gap-3 max-sm:w-full">
        {current !== undefined && <input type="hidden" name={param} value={current} />}
        {!chooseDepartment && department !== undefined && (
          <input type="hidden" name="department" value={department} />
        )}
        {chooseDepartment && (
          <select
            name="department"
            aria-label="Department"
            defaultValue={department ?? ''}
            key={department}
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
            className="input w-auto max-sm:w-[45%]"
          >
            <option value="">All departments</option>
            {DEPARTMENT_CODES.map((code) => (
              <option key={code} value={code}>
                {SHORT_NAMES[code]}
              </option>
            ))}
          </select>
        )}
        <input
          type="search"
          name="q"
          aria-label="Search"
          placeholder="Search"
          defaultValue={q}
          // Shows the new text when a link changes the search.
          key={`q-${q ?? ''}`}
          maxLength={100}
          className="input min-w-0 flex-1 sm:w-[240px]"
        />
      </Form>
    </div>
  );
}

export function SearchNote({ q, clear }: { q: string; clear: string }) {
  return (
    <p className="mb-4">
      Results for <strong>{q}</strong>.{' '}
      <Link href={clear} className="text-link">
        Clear the search
      </Link>
    </p>
  );
}
