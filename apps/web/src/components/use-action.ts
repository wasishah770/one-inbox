'use client';

import { useState, useTransition } from 'react';
import { messageOf } from '@/lib/send';

/** Runs a change, keeps the page busy until it shows the result, and holds the problem if any. */
export function useAction() {
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function run<T>(action: () => Promise<T>, afterwards: (result: T) => void): Promise<void> {
    setSending(true);
    setError(null);
    try {
      const result = await action();
      startRefresh(() => afterwards(result));
    } catch (problem) {
      setError(messageOf(problem));
    }
    setSending(false);
  }

  return { run, busy: sending || refreshing, error, setError };
}
