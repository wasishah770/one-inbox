'use client';

import { useRouter } from 'next/navigation';
import { send } from '@/lib/send';
import { Problem } from './problem';
import { useAction } from './use-action';

/** Has the AI read messages that are new or failed. */
export function ReadButton({
  messageIds,
  label,
  asLink = false,
}: {
  messageIds: readonly string[];
  label: string;
  asLink?: boolean;
}) {
  const router = useRouter();
  const { run, busy, error } = useAction();

  async function start() {
    // One after the other: the messages are read in the order of the list.
    for (const id of messageIds) await send('POST', `messages/${id}/process`);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void run(start, () => router.refresh())}
        disabled={busy}
        className={asLink ? 'text-link font-medium' : 'block-button block-button-primary'}
      >
        {busy ? 'Starting' : label}
      </button>
      <Problem text={error} />
    </>
  );
}
