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
      ({ read, aiLimited, stillMissing }) => {
        setText('');
        if (!read) {
          setNote(
            aiLimited
              ? 'The answer is saved, but the free AI requests are used up for now. Please fill in the details by hand.'
              : 'The answer is saved, but the AI could not use it. Please fill in the details by hand.',
          );
        } else if (stillMissing > 0) {
          setNote('The answer is saved. Some details are still missing.');
        }
        router.refresh();
      },
    );
  }

  return (
    <div className="mb-4 rounded-[6px] bg-marker/25 px-4 py-4">
      <h3 className="font-bold">Ask the sender</h3>
      <ul className="list-disc pl-5">
        {draft.openQuestions.map((question) => (
          <li key={question}>{question}</li>
        ))}
      </ul>
      <CopyButton text={draft.openQuestions.join('\n')} label="Copy the questions" />
      <form onSubmit={submit} className="mt-3">
        <label htmlFor={id} className="block font-bold">
          Their answer
        </label>
        <textarea
          id={id}
          rows={2}
          maxLength={2_000}
          value={text}
          onChange={(event) => setText(event.target.value)}
          className="input mt-1.5"
        />
        <button type="submit" disabled={busy} className="block-button block-button-primary mt-2">
          {busy ? 'Reading the answer' : 'Use this answer'}
        </button>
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
