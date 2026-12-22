'use client';

import { canReview, RECORD_DEPARTMENT, RECORD_TYPES, type StaffView } from '@one-inbox/shared';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { send } from '@/lib/send';
import { DraftForm, type DraftChanges } from './draft-fields';
import { useAction } from './use-action';

/** Lets staff write a draft themselves, when the AI failed or overlooked something. */
export function NewDraft({
  messageId,
  staff,
  label,
}: {
  messageId: string;
  staff: StaffView;
  label: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const { run, busy, error, setError } = useAction();

  function save(draft: DraftChanges) {
    void run(
      () => send('POST', `messages/${messageId}/drafts`, draft),
      () => {
        if (!canReview(staff, RECORD_DEPARTMENT[draft.recordType])) return router.push('/');
        setOpen(false);
        router.refresh();
      },
    );
  }

  if (!open) {
    return (
      <button type="button" className="block-button" onClick={() => setOpen(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className="w-full rounded-[2px] bg-card p-5 shadow-high sm:p-8">
      <h2 className="mb-5 text-[1.9rem] leading-tight font-extrabold tracking-[-0.03em]">
        New draft
      </h2>
      <DraftForm
        start={{
          recordType:
            RECORD_TYPES.find((type) => RECORD_DEPARTMENT[type] === staff.department) ??
            'GENERAL_INQUIRY',
          summary: '',
          payload: null,
        }}
        staff={staff}
        busy={busy}
        error={error}
        saveLabel="Save the draft"
        onSave={save}
        onCancel={() => {
          setOpen(false);
          setError(null);
        }}
      />
    </div>
  );
}
