'use client';

import {
  canReview,
  departmentLabel,
  missingFields,
  RECORD_DEPARTMENT,
  RECORD_TYPE_LABELS,
  type DraftView,
  type StaffView,
} from '@one-inbox/shared';
import { useRouter } from 'next/navigation';
import { useState, useTransition, type FormEvent } from 'react';
import { fieldLabel } from '@/lib/fields';
import { messageOf, send } from '@/lib/send';
import { CopyButton } from './copy-button';
import { DraftFacts, DraftForm, type DraftChanges } from './draft-fields';

/** One drafted record on its sheet of paper, with the decision staff can take about it. */
export function DraftSheet({ draft, staff }: { draft: DraftView; staff: StaffView }) {
  const router = useRouter();
  const [mode, setMode] = useState<'view' | 'edit' | 'reject'>('view');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [stamped, setStamped] = useState(false);
  const busy = sending || refreshing;

  const decided = draft.status === 'APPROVED' || draft.status === 'REJECTED';
  const missing = missingFields(draft.recordType, draft.payload);

  async function act(action: () => Promise<unknown>, afterwards: () => void) {
    setSending(true);
    setError(null);
    try {
      await action();
      startRefresh(() => {
        afterwards();
      });
    } catch (problem) {
      setError(messageOf(problem));
    }
    setSending(false);
  }

  function showDecision() {
    setMode('view');
    setStamped(true);
    router.refresh();
  }

  function save(changes: DraftChanges) {
    void act(
      () => send('PATCH', `drafts/${draft.id}`, changes),
      () => {
        // A draft handed to another department is no longer visible here.
        if (!canReview(staff, RECORD_DEPARTMENT[changes.recordType])) return router.push('/');
        setMode('view');
        router.refresh();
      },
    );
  }

  function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason')).trim();
    if (reason.length < 3) return setError('Please write why, so that others understand it later.');
    void act(
      () => send('POST', `drafts/${draft.id}/reject`, { version: draft.version, reason }),
      showDecision,
    );
  }

  return (
    <article className="relative rounded-[2px] bg-card p-5 shadow-high sm:p-8">
      <header className={decided ? 'pr-0 sm:pr-56' : ''}>
        <p className="font-semibold text-pencil">{departmentLabel(draft.department)}</p>
        <h2 className="mt-0.5 text-[clamp(1.7rem,3vw,2.4rem)] leading-tight font-extrabold tracking-[-0.03em]">
          {RECORD_TYPE_LABELS[draft.recordType]}
        </h2>
        {mode !== 'edit' && <p className="mt-2 max-w-[60ch] text-lg">{draft.summary}</p>}
      </header>

      {decided && (
        <p
          className={`stamp mt-5 inline-block bg-card px-4 py-2 text-center leading-tight sm:absolute sm:top-8 sm:right-8 sm:mt-0 ${draft.status === 'REJECTED' ? 'text-alarm' : ''} ${stamped ? 'stamp-press' : ''}`}
        >
          <span className="block text-2xl font-extrabold">
            {draft.status === 'APPROVED' ? 'Approved' : 'Rejected'}
          </span>
          {draft.recordReference !== null && (
            <span className="block font-bold tabular-nums">{draft.recordReference}</span>
          )}
          <span className="block text-sm font-semibold">{draft.reviewedBy}</span>
        </p>
      )}
      {draft.reviewNote !== null && (
        <p className="mt-5">
          <span className="font-semibold">Reason:</span> {draft.reviewNote}
        </p>
      )}

      {!decided && draft.warnings.length > 0 && (
        <div className="mt-6 border-2 border-alarm px-4 py-3">
          <h3 className="font-bold text-alarm">Check before you approve</h3>
          <ul className="mt-1 list-disc pl-5">
            {draft.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {!decided && draft.openQuestions.length > 0 && mode !== 'edit' && (
        <div className="mt-6 bg-marker px-4 py-3">
          <h3 className="font-bold">Ask the sender</h3>
          <ul className="mt-1 list-disc pl-5">
            {draft.openQuestions.map((question) => (
              <li key={question}>{question}</li>
            ))}
          </ul>
          <CopyButton text={draft.openQuestions.join('\n')} label="Copy to send as a reply" />
        </div>
      )}

      <div className="mt-6">
        {mode === 'edit' ? (
          <DraftForm
            draft={draft}
            busy={busy}
            error={error}
            onSave={save}
            staff={staff}
            onCancel={() => {
              setMode('view');
              setError(null);
            }}
          />
        ) : (
          <DraftFacts draft={draft} />
        )}
      </div>

      {!decided && mode === 'reject' && (
        <form onSubmit={reject} className="mt-6 border-t-2 border-ink pt-5">
          <label htmlFor={`reason-${draft.id}`} className="block font-semibold">
            Why is this draft wrong?
          </label>
          <textarea
            id={`reason-${draft.id}`}
            name="reason"
            rows={2}
            maxLength={1_000}
            className="input mt-1.5"
            autoFocus
          />
          {error !== null && (
            <p role="alert" className="mt-3 font-medium text-alarm">
              {error}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-5 pb-1">
            <button type="submit" disabled={busy} className="block-button">
              {busy ? 'Saving' : 'Reject the draft'}
            </button>
            <button
              type="button"
              disabled={busy}
              className="text-link min-h-11 font-medium"
              onClick={() => {
                setMode('view');
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {!decided && mode === 'view' && (
        <div className="mt-6 border-t-2 border-ink pt-5">
          {missing.length > 0 && (
            <p className="mb-4">
              Before you can approve this, fill in:{' '}
              <strong>{missing.map(fieldLabel).join(', ')}</strong>
            </p>
          )}
          {error !== null && (
            <p role="alert" className="mb-4 font-medium text-alarm">
              {error}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-4 pb-1">
            {missing.length === 0 && (
              <button
                type="button"
                disabled={busy}
                className="block-button block-button-primary min-w-36"
                onClick={() =>
                  void act(
                    () => send('POST', `drafts/${draft.id}/approve`, { version: draft.version }),
                    showDecision,
                  )
                }
              >
                {busy ? 'Saving' : 'Approve'}
              </button>
            )}
            <button
              type="button"
              disabled={busy}
              className={`block-button ${missing.length > 0 ? 'block-button-primary' : ''}`}
              onClick={() => {
                setMode('edit');
                setError(null);
              }}
            >
              {missing.length > 0 ? 'Fill in the details' : 'Edit'}
            </button>
            <button
              type="button"
              disabled={busy}
              className="text-link min-h-11 px-2 font-medium"
              onClick={() => {
                setMode('reject');
                setError(null);
              }}
            >
              Reject
            </button>
          </div>
        </div>
      )}
    </article>
  );
}
