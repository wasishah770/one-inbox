'use client';

import type { DraftView, ReplyResult } from '@one-inbox/shared';
import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { send } from '@/lib/send';
import { CopyButton } from './copy-button';
import { Problem } from './problem';
import { useAction } from './use-action';

/** The questions for the sender, and the place where their answer comes back. */
export function AskSender({ draft }: { draft: DraftView }) {
  const router = useRouter();
  const id = useId();
  const [text, setText] = useState('');
  const { run, busy, error, setError } = useAction();
  const [note, setNote] = useState<string | null>(null);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (text.trim() === '') return setError('Paste the answer first.');
    setNote(null);
    void run(
      () => send<ReplyResult>('POST', `drafts/${draft.id}/reply`, { version: draft.version, text }),
      ({ read, stillMissing }) => {
        setText('');
        if (!read) {
          setNote(
            'The answer is saved, but the AI could not use it. Please fill in the details by hand.',
          );
        } else if (stillMissing > 0) {
          setNote('The answer is saved. Some details are still missing.');
        }
        router.refresh();
      },
    );
  }

  return (
    <div className="mt-6 border-2 border-ink">
      <div className="bg-marker px-4 py-3">
        <h3 className="font-bold">1. Ask the sender</h3>
        <ul className="mt-1 list-disc pl-5">
          {draft.openQuestions.map((question) => (
            <li key={question}>{question}</li>
          ))}
        </ul>
        <CopyButton text={draft.openQuestions.join('\n')} label="Copy the questions" />
      </div>
      <form onSubmit={submit} className="px-4 pt-3 pb-4">
        <label htmlFor={id} className="block font-bold">
          2. Paste their answer
        </label>
        <textarea
          id={id}
          rows={2}
          maxLength={2_000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="input mt-1.5"
        />
        <div className="mt-3 flex flex-wrap items-center gap-4 pb-1">
          <button type="submit" disabled={busy} className="block-button">
            {busy ? 'Reading the answer' : 'Fill in from this answer'}
          </button>
          <span className="text-sm text-pencil">Only empty details are filled.</span>
        </div>
        <Problem text={error} />
        {note !== null && (
          <p role="status" className="mt-3 font-medium">
            {note}
          </p>
        )}
      </form>
    </div>
  );
}
