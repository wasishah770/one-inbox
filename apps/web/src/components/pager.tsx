import Link from 'next/link';
import type { ReactNode } from 'react';
import { lastPage, pageSteps } from '@/lib/pages';

/** The foot of a table: which rows these are, and the way to the other pages. */
export function Pager({
  page,
  pageSize,
  total,
  href,
}: {
  page: number;
  pageSize: number;
  total: number;
  href: (page: number) => string;
}) {
  if (total === 0) return null;
  const last = lastPage(total, pageSize);
  const first = (page - 1) * pageSize + 1;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 border-t border-line px-4 py-3 sm:px-5">
      <p className="text-sm text-pencil tabular-nums">
        Showing {first}–{Math.min(page * pageSize, total)} of {total}
      </p>
      <nav aria-label="Pages of this table" className="flex items-center gap-1 font-semibold">
        <Step href={page > 1 ? href(page - 1) : null}>Previous</Step>
        {pageSteps(page, last).map((step, index) =>
          step === 'gap' ? (
            <span key={`gap-${index}`} className="px-1 text-pencil">
              …
            </span>
          ) : (
            <Link
              key={step}
              href={href(step)}
              aria-label={`Page ${step}`}
              aria-current={step === page ? 'page' : undefined}
              className={`grid size-11 place-items-center rounded-[6px] tabular-nums ${step === page ? 'bg-ink text-card' : 'hover:bg-ink/[0.07] max-sm:hidden'}`}
            >
              {step}
            </Link>
          ),
        )}
        <Step href={page < last ? href(page + 1) : null}>Next</Step>
      </nav>
    </div>
  );
}

function Step({ href, children }: { href: string | null; children: ReactNode }) {
  const look = 'flex min-h-11 items-center rounded-[6px] px-3';
  return href === null ? (
    <span className={`${look} text-pencil/60`}>{children}</span>
  ) : (
    <Link href={href} className={`${look} hover:bg-ink/[0.07]`}>
      {children}
    </Link>
  );
}
