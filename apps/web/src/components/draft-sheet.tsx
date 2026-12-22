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
import { send } from '@/lib/send';
import { AskSender, type ChatWith } from './ask-sender';
import { DraftForm, Facts, type DraftChanges } from './draft-fields';
import { Problem } from './problem';
import { Tag } from './tag';
import { useAction } from './use-action';

/** One drafted record, with the decision staff can take about it. */
export function DraftSheet({
  draft,
  staff,
  chat,
}: {
  draft: DraftView;
  staff: StaffView;
  chat: ChatWith;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<'view' | 'edit' | 'reject'>('view');
  // Kept from the moment editing began, so that a change someone else makes meanwhile is noticed
  // instead of overwritten.
  const [version, setVersion] = useState(draft.version);
  const { run, busy, error, setError } = useAction();

  const decided = draft.status === 'APPROVED' || draft.status === 'REJECTED';
  const missing = missingFields(draft.recordType, draft.payload);

  function show(next: typeof mode) {
    setMode(next);
    setVersion(draft.version);
    setError(null);
  }

  function showDecision() {
    setMode('view');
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
    <article className="sheet p-5 sm:p-7">
      <header className="mb-4 flex flex-wrap items-start justify-between gap-x-6 gap-y-2">
        <div>
          <h2 className="text-2xl leading-tight font-extrabold tracking-[-0.02em]">
            {RECORD_TYPE_LABELS[draft.recordType]}
          </h2>
          <p className="text-pencil">{departmentLabel(draft.department)}</p>
        </div>
        {decided && (
          <Tag
            state={draft.status === 'APPROVED' ? 'COMPLETED' : 'FAILED'}
            text={`${draft.status === 'APPROVED' ? 'Approved' : 'Rejected'} by ${draft.reviewedBy ?? 'staff'}`}
          />
        )}
      </header>
      {draft.reviewNote !== null && (
        <p className="mb-4">
          <span className="font-semibold">Reason:</span> {draft.reviewNote}
        </p>
      )}

      {!decided && draft.warnings.length > 0 && (
        <div className="mb-4 rounded-[6px] bg-alarm/10 px-4 py-3">
          <h3 className="font-bold text-alarm">Please check</h3>
          <ul className="list-disc pl-5">
            {draft.warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      {!decided && draft.openQuestions.length > 0 && mode === 'view' && (
        <AskSender draft={draft} chat={chat} />
      )}

      <div>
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
        <form onSubmit={reject} className="mt-6">
          <label htmlFor={`reason-${draft.id}`} className="block font-semibold">
            Why is this wrong?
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
          <div className="mt-5 flex flex-wrap items-center gap-5">
            <button type="submit" disabled={busy} className="block-button">
              {busy ? 'Saving' : 'Reject'}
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
        <div className="mt-6">
          <div className="flex flex-wrap items-center gap-4">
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
              className="block-button"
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
        <p className="mt-5">
          <Link href={`/records/${draft.record.id}`} className="text-link font-semibold">
            Open record {draft.record.reference}
          </Link>
        </p>
      )}
      {draft.status === 'REJECTED' && (
        <div className="mt-6 flex flex-wrap items-center gap-4">
          <button
            type="button"
            disabled={busy}
            className="block-button"
            onClick={() =>
              void run(
                () => send('POST', `drafts/${draft.id}/reopen`, { version: draft.version }),
                () => router.refresh(),
              )
            }
          >
            Undo the rejection
          </button>
          <Problem text={error} />
        </div>
      )}
    </article>
  );
}
