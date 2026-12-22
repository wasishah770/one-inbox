'use client';

import type { StaffView } from '@one-inbox/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState, type FormEvent } from 'react';
import { messageOf, send } from '@/lib/send';
import { NewPasswordInput } from './password-input';
import { Problem } from './problem';
import { useAction } from './use-action';

type LinkState =
  | { readonly kind: 'checking' }
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'ready'; readonly token: string; readonly person: Person };
type Person = Pick<StaffView, 'fullName' | 'email'>;

/** Where a password link leads: a new colleague, or someone who forgot their password. */
export function SetPassword() {
  const router = useRouter();
  const [link, setLink] = useState<LinkState>({ kind: 'checking' });
  const { run, busy, error } = useAction();

  useEffect(() => {
    // The secret stands after the #, which browsers keep to themselves.
    const token = window.location.hash.slice(1);
    send<Person>('POST', 'auth/link', { token }).then(
      (person) => setLink({ kind: 'ready', token, person }),
      (problem: unknown) => setLink({ kind: 'refused', reason: messageOf(problem) }),
    );
  }, []);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (link.kind !== 'ready') return;
    const password = new FormData(event.currentTarget).get('password');
    void run(
      () => send('POST', 'auth/link/password', { token: link.token, password }),
      () => {
        router.replace('/');
        router.refresh();
      },
    );
  }

  return (
    <main className="mx-auto grid min-h-dvh max-w-[460px] content-center px-4 py-10">
      <p className="mb-4 text-xl font-extrabold tracking-[-0.03em]">One Inbox</p>
      <div className="rounded-[3px] bg-card p-6 shadow-high sm:p-8">
        {link.kind === 'checking' && <p role="status">Checking your link</p>}
        {link.kind === 'refused' && (
          <>
            <h1 className="text-3xl font-extrabold tracking-[-0.03em]">This link does not work</h1>
            <p className="mt-3" role="alert">
              {link.reason}
            </p>
            <Link href="/login" className="block-button mt-6 mb-1">
              Go to the login page
            </Link>
          </>
        )}
        {link.kind === 'ready' && (
          <form onSubmit={submit}>
            <h1 className="text-3xl font-extrabold tracking-[-0.03em]">
              Welcome, {link.person.fullName}
            </h1>
            <p className="mt-3 mb-6">
              Choose your password. From now on you log in with{' '}
              <strong className="break-all">{link.person.email}</strong>.
            </p>
            {/* Lets password managers store the right name with the password. */}
            <input type="email" autoComplete="username" value={link.person.email} readOnly hidden />
            <NewPasswordInput />
            <Problem text={error} />
            <button
              type="submit"
              disabled={busy}
              className="block-button block-button-primary mt-4 mb-1 w-full"
            >
              {busy ? 'Opening the inbox' : 'Save and open the inbox'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
