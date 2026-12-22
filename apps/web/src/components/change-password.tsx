'use client';

import { useState, type FormEvent } from 'react';
import { send } from '@/lib/send';
import { NewPasswordInput } from './password-input';
import { Problem } from './problem';
import { useAction } from './use-action';

export function ChangePassword() {
  const { run, busy, error } = useAction();
  const [changed, setChanged] = useState(false);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const { currentPassword, password } = Object.fromEntries(new FormData(form));
    setChanged(false);
    void run(
      () => send('POST', 'auth/password', { currentPassword, password }),
      () => {
        form.reset();
        setChanged(true);
      },
    );
  }

  return (
    <form onSubmit={submit} className="mt-8 bg-card p-5 shadow-card sm:p-8">
      <h2 className="mb-5 text-2xl font-extrabold tracking-[-0.02em]">Change your password</h2>
      <label htmlFor="currentPassword" className="block font-semibold">
        Current password
      </label>
      <input
        id="currentPassword"
        name="currentPassword"
        type="password"
        autoComplete="current-password"
        required
        className="input mt-1.5 mb-4"
      />
      <NewPasswordInput />
      <Problem text={error} />
      {changed && (
        <p role="status" className="mt-4 bg-marker px-3 py-2 font-medium">
          Your password is changed. Other devices were logged out.
        </p>
      )}
      <div className="mt-4 pb-1">
        <button type="submit" disabled={busy} className="block-button block-button-primary">
          {busy ? 'Saving' : 'Change the password'}
        </button>
      </div>
    </form>
  );
}
