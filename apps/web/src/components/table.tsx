import Link from 'next/link';
import type { ReactNode } from 'react';

export interface Column {
  readonly label: string;
  /** Width, alignment, and from which screen size the column is shown. */
  readonly className?: string;
}

/** A table with its headings. The footer holds the page numbers. */
export function Table({
  label,
  columns,
  empty,
  children,
  footer,
}: {
  /** What the table lists, for screen readers. */
  label: string;
  columns: readonly Column[];
  empty: string;
  children: readonly ReactNode[];
  footer?: ReactNode;
}) {
  return (
    <div className="sheet">
      <table className="table" aria-label={label}>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column.label} scope="col" className={column.className}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {children.length === 0 ? (
            <tr>
              <td colSpan={columns.length} className="py-12 text-center text-pencil">
                {empty}
              </td>
            </tr>
          ) : (
            children
          )}
        </tbody>
      </table>
      {footer}
    </div>
  );
}

/** The link of a row. It covers the whole row, so a click anywhere opens the item. */
export function RowLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link href={href} className="row-link">
      {children}
    </Link>
  );
}
