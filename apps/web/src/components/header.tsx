'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { send } from '@/lib/send';

const PAGES = [
  { href: '/', label: 'Inbox' },
  { href: '/records', label: 'Records' },
] as const;

export function Header({ name, role }: { name: string; role: string }) {
  const path = usePathname();
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  async function logOut() {
    setLeaving(true);
    try {
      await send('POST', 'auth/logout');
      router.replace('/login');
      router.refresh();
    } catch {
      setLeaving(false);
    }
  }

  return (
    <header className="mx-auto flex max-w-[1320px] flex-wrap items-center gap-x-8 px-4 py-3 sm:px-6">
      <Link href="/" className="text-xl font-extrabold tracking-[-0.03em]">
        One Inbox
      </Link>
      <nav aria-label="Pages" className="flex gap-1">
        {PAGES.map(({ href, label }) => {
          const current = href === '/' ? !path.startsWith('/records') : path.startsWith(href);
          return (
            <Link
              key={href}
              href={href}
              aria-current={current ? 'page' : undefined}
              className={`flex min-h-11 items-center border-b-[3px] px-3 font-semibold ${current ? 'border-ink' : 'border-transparent hover:border-kerb'}`}
            >
              {label}
            </Link>
          );
        })}
      </nav>
      <div className="ml-auto flex items-center gap-4 text-sm">
        <span className="text-right leading-tight max-sm:hidden">
          <span className="block font-semibold">{name}</span>
          <span className="block text-pencil">{role}</span>
        </span>
        <button
          type="button"
          onClick={() => void logOut()}
          disabled={leaving}
          className="text-link min-h-11 px-1 font-medium"
        >
          Log out
        </button>
      </div>
    </header>
  );
}
