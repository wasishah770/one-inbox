'use client';

import { MESSAGE_CHANNELS, normalizePkPhone, type MessageReceipt } from '@one-inbox/shared';
import { useRouter } from 'next/navigation';
import { useRef, useState, type FormEvent } from 'react';
import { CHANNEL_LABELS } from '@/lib/format';
import { messageOf, send } from '@/lib/send';
import { AttachFiles, problemWithFiles } from './attach-files';

export function NewMessage() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="block-button block-button-primary"
        onClick={() => {
          setOpen(true);
          dialog.current?.showModal();
        }}
      >
        New message
      </button>
      <dialog
        ref={dialog}
        onClose={() => setOpen(false)}
        aria-labelledby="new-message"
        className="m-auto w-[min(640px,calc(100vw-24px))] rounded-[8px] bg-card p-0 text-ink shadow-high"
      >
        {open && <MessageForm onCancel={() => dialog.current?.close()} />}
      </dialog>
    </>
  );
}

function MessageForm({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const [files, setFiles] = useState<readonly File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const phone = String(form.get('senderPhone')).trim();
    if (String(form.get('body')).trim() === '' && files.length === 0) {
      return setError('Write a text, or add a voice note or a photo.');
    }
    if (phone !== '' && normalizePkPhone(phone) === null) {
      return setError('That phone number is not complete. Example: 0321-4455667');
    }
    const problem = problemWithFiles(files);
    if (problem !== null) return setError(problem);
    for (const file of files) form.append('files', file);
    setSending(true);
    setError(null);
    try {
      const { id } = await send<MessageReceipt>('POST', 'messages', form);
      router.push(`/messages/${id}`);
    } catch (problem) {
      setError(messageOf(problem));
      setSending(false);
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="p-5 sm:p-8">
      <h2 id="new-message" className="text-3xl font-extrabold tracking-[-0.03em]">
        New message
      </h2>
      <label htmlFor="body" className="mt-4 block">
        Paste the message, or add a voice note or photo.
      </label>
      <textarea id="body" name="body" rows={5} maxLength={10_000} className="input mt-1.5" />

      <AttachFiles files={files} onChange={setFiles} />

      <details className="mt-4">
        <summary className="text-link min-h-11 py-2 font-medium">Who sent it? (optional)</summary>
        <div className="mt-2 grid gap-4 sm:grid-cols-3">
          <div>
            <label htmlFor="senderName" className="block font-semibold">
              Name
            </label>
            <input id="senderName" name="senderName" maxLength={120} className="input mt-1.5" />
          </div>
          <div>
            <label htmlFor="senderPhone" className="block font-semibold">
              Phone
            </label>
            <input
              id="senderPhone"
              name="senderPhone"
              type="tel"
              maxLength={30}
              className="input mt-1.5"
            />
          </div>
          <div>
            <label htmlFor="channel" className="block font-semibold">
              Came through
            </label>
            <select id="channel" name="channel" defaultValue="WHATSAPP" className="input mt-1.5">
              {MESSAGE_CHANNELS.map((channel) => (
                <option key={channel} value={channel}>
                  {CHANNEL_LABELS[channel]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </details>

      {error !== null && (
        <p role="alert" className="mt-5 font-medium text-alarm">
          {error}
        </p>
      )}
      <div className="mt-7 flex flex-wrap items-center gap-5">
        <button
          type="submit"
          disabled={sending}
          className="block-button block-button-primary min-w-32"
        >
          {sending ? 'Sending' : 'Send'}
        </button>
        <button type="button" onClick={onCancel} className="text-link min-h-11 font-medium">
          Cancel
        </button>
      </div>
      <p className="mt-5 border-t border-kerb pt-4 text-pencil">
        Senders can also write to you themselves on the{' '}
        <a href="/send" target="_blank" className="text-link">
          sender page
        </a>
        .
      </p>
    </form>
  );
}
