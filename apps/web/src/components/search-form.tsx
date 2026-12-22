import type { ReactNode } from 'react';

/** An ordinary form that puts the search into the address, so that it works everywhere. */
export function SearchForm({
  action,
  label,
  placeholder,
  q,
  children,
}: {
  action: string;
  label: string;
  placeholder: string;
  q: string | undefined;
  children?: ReactNode;
}) {
  return (
    <form action={action} role="search" className="flex flex-wrap items-center gap-3 max-sm:w-full">
      <input
        type="search"
        name="q"
        aria-label={label}
        placeholder={placeholder}
        defaultValue={q}
        // Shows the new text when a link changes the search.
        key={q}
        maxLength={100}
        className={`input min-w-0 sm:w-[340px] ${children ? 'max-sm:basis-full' : 'max-sm:flex-1'}`}
      />
      {children}
      <button type="submit" className="block-button">
        Search
      </button>
    </form>
  );
}
