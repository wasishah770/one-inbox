'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useState } from 'react';
import { send } from '@/lib/send';

const PAGES = [
  { href: '/', label: 'Inbox' },
  { href: '/records', label: 'Records' },
] as const;
const TEAM = { href: '/team', label: 'Team' } as const;

export function Header({ name, role, admin }: { name: string; role: string; admin: boolean }) {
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
    <header className="border-b border-line bg-card">
      <div className="mx-auto flex max-w-[1120px] flex-wrap items-center gap-x-8 px-4 py-2 sm:px-6">
        <Link href="/" className="text-xl font-extrabold tracking-[-0.03em]">
          One Inbox
        </Link>
        <nav aria-label="Pages" className="flex gap-1">
          {(admin ? [...PAGES, TEAM] : PAGES).map(({ href, label }) => {
            const current =
              href === '/' ? path === '/' || path.startsWith('/messages') : path.startsWith(href);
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
          <Link
            href="/account"
            aria-label={`Your account, ${name}`}
            className="flex min-h-11 flex-col justify-center text-right leading-tight"
          >
            <span className="text-link font-semibold max-sm:hidden">{name}</span>
            <span className="text-pencil max-sm:hidden">{role}</span>
            <span className="text-link font-medium sm:hidden">Account</span>
          </Link>
          <button
            type="button"
            onClick={() => void logOut()}
            disabled={leaving}
            className="text-link min-h-11 px-1 font-medium"
          >
            Log out
          </button>
        </div>
      </div>
    </header>
  );
}
