'use client';

import { PASSWORD_MIN_LENGTH } from '@one-inbox/shared';
import { useState } from 'react';

/** A new password, which can be made visible to check it. */
export function NewPasswordInput() {
  const [visible, setVisible] = useState(false);
  return (
    <>
      <label htmlFor="password" className="block font-semibold">
        New password
      </label>
      <input
        id="password"
        name="password"
        type={visible ? 'text' : 'password'}
        autoComplete="new-password"
        required
        minLength={PASSWORD_MIN_LENGTH}
        maxLength={200}
        aria-describedby="password-hint"
        className="input mt-1.5"
      />
      <p id="password-hint" className="mt-1 text-sm text-pencil">
        At least {PASSWORD_MIN_LENGTH} characters. A short sentence is easy to remember.
      </p>
      <label className="flex min-h-11 items-center gap-3">
        <input
          type="checkbox"
          checked={visible}
          onChange={(event) => setVisible(event.target.checked)}
          className="size-5 accent-ink"
        />
        Show the password
      </label>
    </>
  );
}
