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
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { fieldLabel } from '@/lib/fields';
import { send } from '@/lib/send';
import { AskSender } from './ask-sender';
import { DraftForm, Facts, type DraftChanges } from './draft-fields';
import { PlotPlate } from './plot-plate';
import { Problem } from './problem';
import { useAction } from './use-action';

/** One drafted record on its sheet of paper, with the decision staff can take about it. */
export function DraftSheet({ draft, staff }: { draft: DraftView; staff: StaffView }) {
  const router = useRouter();
  const [mode, setMode] = useState<'view' | 'edit' | 'reject'>('view');
  // Kept from the moment editing began, so that a change someone else makes meanwhile is noticed
  // instead of overwritten.
  const [version, setVersion] = useState(draft.version);
  const [stamped, setStamped] = useState(false);
  const { run, busy, error, setError } = useAction();

  const decided = draft.status === 'APPROVED' || draft.status === 'REJECTED';
  const missing = missingFields(draft.recordType, draft.payload);
  const plotCode = draft.payload.plotCode;

  function show(next: typeof mode) {
    setMode(next);
    setVersion(draft.version);
    setError(null);
  }

  function showDecision() {
    setMode('view');
    setStamped(true);
    router.refresh();
  }

  function save(changes: DraftChanges) {
    void run(
      () => send('PATCH', `drafts/${draft.id}`, { version, ...changes }),
      () => {
        // A draft handed to another department is no longer visible here.
        if (!canReview(staff, RECORD_DEPARTMENT[changes.recordType])) return router.push('/');
        show('view');
        router.refresh();
      },
    );
  }

  function reject(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = String(new FormData(event.currentTarget).get('reason')).trim();
    if (reason.length < 3) return setError('Please write why, so that others understand it later.');
    void run(
      () => send('POST', `drafts/${draft.id}/reject`, { version: draft.version, reason }),
      showDecision,
    );
  }

  return (
    <article className="relative rounded-[2px] bg-card p-5 shadow-high sm:p-8">
      <header className={decided ? 'pr-0 sm:pr-56' : ''}>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <PlotPlate code={plotCode} large />
          <div>
            <h2 className="text-[1.9rem] leading-tight font-extrabold tracking-[-0.03em]">
              {RECORD_TYPE_LABELS[draft.recordType]}
            </h2>
            <p className="text-pencil">for {departmentLabel(draft.department)}</p>
          </div>
        </div>
        {mode !== 'edit' && <p className="mt-4 max-w-[60ch] text-lg">{draft.summary}</p>}
      </header>

      {decided && (
        <p
          className={`stamp mt-5 inline-block bg-card px-4 py-2 text-center leading-tight sm:absolute sm:top-8 sm:right-8 sm:mt-0 ${draft.status === 'REJECTED' ? 'text-alarm' : ''} ${stamped ? 'stamp-press' : ''}`}
        >
          <span className="block text-2xl font-extrabold">
            {draft.status === 'APPROVED' ? 'Approved' : 'Rejected'}
          </span>
          {draft.record !== null && (
            <span className="block font-bold tabular-nums">{draft.record.reference}</span>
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

      {!decided && draft.openQuestions.length > 0 && mode === 'view' && <AskSender draft={draft} />}

      <div className="mt-6">
        {mode === 'edit' ? (
          <DraftForm
            start={draft}
            busy={busy}
            error={error}
            saveLabel="Save changes"
            onSave={save}
            staff={staff}
            onCancel={() => show('view')}
          />
        ) : (
          <Facts recordType={draft.recordType} payload={draft.payload} />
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
          <Problem text={error} />
          <div className="mt-5 flex flex-wrap items-center gap-5 pb-1">
            <button type="submit" disabled={busy} className="block-button">
              {busy ? 'Saving' : 'Reject the draft'}
            </button>
            <button
              type="button"
              disabled={busy}
              className="text-link min-h-11 font-medium"
              onClick={() => show('view')}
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
          <div className="flex flex-wrap items-center gap-4 pb-1">
            {missing.length === 0 && (
              <button
                type="button"
                disabled={busy}
                className="block-button block-button-primary min-w-36"
                onClick={() =>
                  void run(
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
              onClick={() => show('edit')}
            >
              {missing.length > 0 ? 'Fill in by hand' : 'Edit'}
            </button>
            <button
              type="button"
              disabled={busy}
              className="text-link min-h-11 px-2 font-medium"
              onClick={() => show('reject')}
            >
              Reject
            </button>
          </div>
          <Problem text={error} />
        </div>
      )}

      {draft.record !== null && (
        <p className="mt-6 border-t-2 border-ink pt-4">
          <Link href={`/records/${draft.record.id}`} className="text-link font-semibold">
            Open record {draft.record.reference}
          </Link>
          {draft.record.status === 'OPEN' && ' to mark it as done or cancel it.'}
          {draft.record.status === 'DONE' && ', which is done.'}
          {draft.record.status === 'CANCELLED' && ', which was cancelled.'}
        </p>
      )}
      {draft.status === 'REJECTED' && (
        <div className="mt-6 flex flex-wrap items-center gap-4 border-t-2 border-ink pt-5 pb-1">
          <button
            type="button"
            disabled={busy}
            className="block-button"
            onClick={() =>
              void run(
                () => send('POST', `drafts/${draft.id}/reopen`, { version: draft.version }),
                () => {
                  setStamped(false);
                  router.refresh();
                },
              )
            }
          >
            Open this draft again
          </button>
          <span className="text-pencil">Rejected by mistake? Nothing was deleted.</span>
          <Problem text={error} />
        </div>
      )}
    </article>
  );
}
