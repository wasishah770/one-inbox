'use client';

import type { RecordDetail } from '@one-inbox/shared';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { send } from '@/lib/send';
import { Problem } from './problem';
import { useAction } from './use-action';

/** What the department can still do with a record after its approval. */
export function RecordActions({ record }: { record: RecordDetail }) {
  const router = useRouter();
  const [closing, setClosing] = useState<'DONE' | 'CANCELLED' | null>(null);
  const { run, busy, error, setError } = useAction();

  function finish() {
    setClosing(null);
    router.refresh();
  }

  function choose(outcome: typeof closing) {
    setClosing(outcome);
    setError(null);
  }

  function close(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const note = String(new FormData(event.currentTarget).get('note')).trim();
    if (closing === 'CANCELLED' && note.length < 3) {
      return setError('Please write why, so that others understand it later.');
    }
    void run(() => send('POST', `records/${record.id}/close`, { outcome: closing, note }), finish);
  }

  if (record.status === 'CANCELLED') {
    return (
      <p className="mt-6 border-t-2 border-ink pt-5">
        A cancelled record stays as it is. If it was a mistake, open the original message and add a
        new draft.
      </p>
    );
  }
  if (record.status === 'DONE') {
    return (
      <div className="mt-6 border-t-2 border-ink pt-5 pb-1">
        <button
          type="button"
          disabled={busy}
          className="block-button"
          onClick={() => void run(() => send('POST', `records/${record.id}/reopen`), finish)}
        >
          Not done after all
        </button>
        <Problem text={error} />
      </div>
    );
  }
  if (closing === null) {
    return (
      <div className="mt-6 flex flex-wrap items-center gap-4 border-t-2 border-ink pt-5 pb-1">
        <button
          type="button"
          className="block-button block-button-primary"
          onClick={() => choose('DONE')}
        >
          Mark as done
        </button>
        <button
          type="button"
          className="text-link min-h-11 px-2 font-medium"
          onClick={() => choose('CANCELLED')}
        >
          Cancel this record
        </button>
      </div>
    );
  }
  const cancelling = closing === 'CANCELLED';
  return (
    // The key gives each of the two forms its own empty note.
    <form key={closing} onSubmit={close} className="mt-6 border-t-2 border-ink pt-5">
      {cancelling && record.recordType === 'PLOT_BOOKING' && (
        <p className="mb-4 bg-marker px-3 py-2 font-medium">
          Plot {record.plotCode} becomes available for sale again.
        </p>
      )}
      <label htmlFor="note" className="block font-semibold">
        {cancelling ? 'Why is it cancelled?' : 'What was done? (optional)'}
      </label>
      <textarea
        id="note"
        name="note"
        rows={2}
        maxLength={1_000}
        className="input mt-1.5"
        autoFocus
      />
      <Problem text={error} />
      <div className="mt-5 flex flex-wrap items-center gap-5 pb-1">
        <button
          type="submit"
          disabled={busy}
          className={`block-button ${cancelling ? '' : 'block-button-primary'}`}
        >
          {busy ? 'Saving' : cancelling ? 'Cancel the record' : 'Mark as done'}
        </button>
        <button
          type="button"
          disabled={busy}
          className="text-link min-h-11 font-medium"
          onClick={() => choose(null)}
        >
          Go back
        </button>
      </div>
    </form>
  );
}
