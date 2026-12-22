import Link from 'next/link';
import type { ReactNode } from 'react';

/** A white sheet of rows, or a sentence when there are none. */
export function List({ children, empty }: { children: readonly ReactNode[]; empty: string }) {
  return children.length === 0 ? (
    <p className="sheet px-5 py-12 text-center text-pencil">{empty}</p>
  ) : (
    <ul className="sheet divide-y divide-line">{children}</ul>
  );
}

/** One row, laid out like an email inbox. The whole row opens the item. */
export function ListRow({
  href,
  lead,
  title,
  text,
  tag,
  time,
}: {
  href: string;
  lead: string;
  title: ReactNode;
  text?: string;
  tag: ReactNode;
  time: string;
}) {
  return (
    <li>
      <Link
        href={href}
        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1.5 px-4 py-4 hover:bg-ink/[0.035] sm:px-5 md:grid-cols-[170px_minmax(0,1fr)_140px_60px]"
      >
        <span className="truncate font-semibold">{lead}</span>
        <span className="min-w-0 max-md:order-3 max-md:col-span-2">
          <span className="block">{title}</span>
          {text !== undefined && (
            <span dir="auto" className="line-clamp-2 text-left text-pencil md:line-clamp-1">
              {text}
            </span>
          )}
        </span>
        <span className="max-md:order-4 max-md:col-span-2">{tag}</span>
        <span className="text-right text-sm whitespace-nowrap text-pencil max-md:order-2">
          {time}
        </span>
      </Link>
    </li>
  );
}

/** The kind of record in bold, then the plot and, for admins, the department. */
export function RowTitle({ kind, details }: { kind: string; details: readonly string[] }) {
  return (
    <>
      <strong>{kind}</strong>
      {details.length > 0 && <span className="text-pencil">, {details.join(', ')}</span>}
    </>
  );
}
