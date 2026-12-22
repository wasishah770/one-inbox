'use client';

import { normalizePkPhone } from '@one-inbox/shared';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { DepartmentStage } from './department-stage';
import { Problem } from './problem';

export interface Person {
  readonly name: string;
  readonly phone: string;
}

const NOTHING_WAITS = {};

/** Asks who is writing, as a messenger would know it from the account. */
export function ChatStart({ onStart }: { onStart: (person: Person) => void }) {
  const [error, setError] = useState<string | null>(null);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const name = String(data.get('name')).trim();
    const phone = String(data.get('phone')).trim();
    if (name === '') return setError('Please enter your name.');
    if (normalizePkPhone(phone) === null) {
      return setError('Please enter your full mobile number. Example: 0321-4455667');
    }
    onStart({ name, phone });
  }

  return (
    <main className="grid min-h-dvh place-items-center bg-paper px-4 py-8">
      <div className="w-full max-w-[420px]">
        <DepartmentStage
          departments={['CUSTOMER_SERVICE']}
          waiting={NOTHING_WAITS}
          selected={null}
          className="h-[170px]"
        />
        <form onSubmit={submit} noValidate className="sheet p-6 sm:p-8">
          <h1 className="page-title">Chat with our office</h1>
          <p className="mt-1 text-pencil">
            Bookings, payments, complaints and questions. Tell us who you are to begin.
          </p>
          <label htmlFor="name" className="mt-5 block font-semibold">
            Your name
          </label>
          <input
            id="name"
            name="name"
            autoComplete="name"
            maxLength={120}
            autoFocus
            className="input mt-1.5"
          />
          <label htmlFor="phone" className="mt-4 block font-semibold">
            Mobile number
          </label>
          <input
            id="phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            maxLength={30}
            placeholder="0321-4455667"
            className="input mt-1.5"
          />
          <Problem text={error} />
          <button type="submit" className="block-button block-button-primary mt-6 w-full">
            Start chat
          </button>
        </form>
        <p className="mt-4 text-center text-sm">
          Do you work here?{' '}
          <Link href="/login" className="text-link font-medium">
            Staff login
          </Link>
        </p>
      </div>
    </main>
  );
}
