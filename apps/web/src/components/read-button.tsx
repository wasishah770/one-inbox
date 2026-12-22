'use client';

import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { messageOf, send } from '@/lib/send';

/** Starts the agent for a message that failed or was never read. */
export function ReadButton({ messageId, label }: { messageId: string; label: string }) {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState<string | null>(null);

  async function start() {
    setSending(true);
    setError(null);
    try {
      await send('POST', `messages/${messageId}/process`);
      startRefresh(() => router.refresh());
    } catch (problem) {
      setError(messageOf(problem));
    }
    setSending(false);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void start()}
        disabled={sending || refreshing}
        className="block-button block-button-primary"
      >
        {label}
      </button>
      {error !== null && (
        <p role="alert" className="mt-4 font-medium text-alarm">
          {error}
        </p>
      )}
    </>
  );
}
