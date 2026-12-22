'use client';

import { CHAT_TEXT_LENGTH } from '@one-inbox/shared';
import { useEffect, useRef, type FormEvent, type ReactNode } from 'react';
import { shrinkImage } from '@/lib/images';
import { problemWithFiles } from './attach-files';
import { useVoiceRecorder } from './use-voice-recorder';

/** The box at the bottom of the chat: text, files, voice notes, and the button to send them. */
export function ChatComposer({
  text,
  onText,
  files,
  onFiles,
  error,
  onError,
  busy,
  placeholder,
  onSend,
}: {
  text: string;
  onText: (text: string) => void;
  files: readonly File[];
  onFiles: (update: (current: readonly File[]) => readonly File[]) => void;
  error: string | null;
  onError: (problem: string | null) => void;
  busy: boolean;
  placeholder: string;
  onSend: () => void;
}) {
  const box = useRef<HTMLTextAreaElement>(null);
  const voice = useVoiceRecorder((file) => void add([file]));
  const empty = text.trim() === '' && files.length === 0;

  // Ready to type, except on phones, where this would open the keyboard over the conversation.
  useEffect(() => {
    if (!busy && window.matchMedia('(pointer: fine)').matches) box.current?.focus();
  }, [busy]);

  async function add(added: readonly File[]) {
    const ready = await Promise.all(added.map(shrinkImage));
    onFiles((current) => [...current, ...ready]);
    onError(null);
  }

  function submit(event?: FormEvent) {
    event?.preventDefault();
    if (busy || empty || voice.recording) return;
    const problem = problemWithFiles(files);
    if (problem !== null) return onError(problem);
    onSend();
  }

  const problem = error ?? voice.error;
  return (
    <form
      onSubmit={submit}
      className="mx-auto w-full max-w-[800px] px-3 pb-[max(12px,env(safe-area-inset-bottom))]"
    >
      {problem !== null && (
        <p role="alert" className="px-3 pb-2 font-medium text-alarm">
          {problem}
        </p>
      )}
      <div className="rounded-[22px] border border-kerb bg-card p-2 focus-within:border-ink">
        {files.length > 0 && (
          <ul className="flex flex-wrap gap-2 px-1 pt-1 pb-2">
            {files.map((file, index) => (
              <li
                key={`${file.name}-${index}`}
                className="flex max-w-full items-center gap-1 rounded-[10px] bg-paper pl-3 text-sm"
              >
                <span className="truncate">{file.name}</span>
                <button
                  type="button"
                  aria-label={`Remove ${file.name}`}
                  onClick={() =>
                    onFiles((current) => current.filter((_, other) => other !== index))
                  }
                  className="grid size-11 shrink-0 place-items-center"
                >
                  <Icon size={16}>
                    <path d="M5 5l14 14M19 5L5 19" />
                  </Icon>
                </button>
              </li>
            ))}
          </ul>
        )}
        <label htmlFor="message" className="sr-only">
          {placeholder}
        </label>
        <textarea
          ref={box}
          id="message"
          dir="auto"
          rows={1}
          maxLength={CHAT_TEXT_LENGTH}
          placeholder={placeholder}
          value={text}
          onChange={(event) => onText(event.target.value)}
          onKeyDown={(event) => {
            // As in other chats. On a phone, Enter starts a new line and the button sends.
            const sends =
              event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;
            if (!sends || !window.matchMedia('(pointer: fine)').matches) return;
            event.preventDefault();
            submit();
          }}
          className="field-sizing-content block max-h-44 min-h-11 w-full resize-none bg-transparent px-3 py-2.5 text-base outline-none"
        />
        <div className="flex items-center gap-1">
          <label
            title="Add a photo or audio file"
            className="grid size-11 cursor-pointer place-items-center rounded-full hover:bg-paper focus-within:outline-3"
          >
            <span className="sr-only">Add a photo or audio file</span>
            <Icon>
              <path d="M20 11.5l-8.2 8.2a5 5 0 01-7.1-7.1l8.6-8.5a3.3 3.3 0 014.7 4.7l-8.5 8.5a1.7 1.7 0 01-2.4-2.4l7.8-7.7" />
            </Icon>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp,audio/*"
              className="sr-only"
              onChange={(event) => {
                void add([...(event.target.files ?? [])]);
                event.target.value = '';
              }}
            />
          </label>
          <button
            type="button"
            title={voice.recording ? 'Stop recording' : 'Record a voice note'}
            onClick={voice.toggle}
            className={`flex h-11 min-w-11 items-center justify-center gap-2 rounded-full ${voice.recording ? 'bg-alarm px-4 font-semibold text-card' : 'hover:bg-paper'}`}
          >
            <span className="sr-only">
              {voice.recording ? 'Stop recording' : 'Record a voice note'}
            </span>
            {voice.recording ? (
              <>
                <span aria-hidden className="size-3 rounded-[2px] bg-card" />
                <span className="tabular-nums">{voice.length}</span>
              </>
            ) : (
              <Icon>
                <rect x="9" y="3" width="6" height="11" rx="3" />
                <path d="M5.5 11.5a6.5 6.5 0 0013 0M12 18v3" />
              </Icon>
            )}
          </button>
          <button
            type="submit"
            title="Send"
            disabled={busy || empty || voice.recording}
            className="ml-auto grid size-11 place-items-center rounded-full bg-marker hover:bg-[#f2d600] disabled:bg-line disabled:text-pencil"
          >
            <span className="sr-only">Send</span>
            <Icon>
              <path d="M12 20V5M5.5 11.5L12 5l6.5 6.5" />
            </Icon>
          </button>
        </div>
      </div>
    </form>
  );
}

function Icon({ size = 22, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}
