'use client';

import { useRouter } from 'next/navigation';
import { send } from '@/lib/send';
import { Problem } from './problem';
import { useAction } from './use-action';

/** Closes a message that needs no record, such as an advertisement or an empty photo. */
export function DismissButton({ messageId }: { messageId: string }) {
  const router = useRouter();
  const { run, busy, error } = useAction();
  return (
    <>
      <button
        type="button"
        disabled={busy}
        className="text-link min-h-11 px-2 font-medium"
        onClick={() =>
          void run(
            () => send('POST', `messages/${messageId}/dismiss`),
            () => router.refresh(),
          )
        }
      >
        Close it, no record needed
      </button>
      <Problem text={error} />
    </>
  );
}
