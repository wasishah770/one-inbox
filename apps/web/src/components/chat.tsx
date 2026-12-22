'use client';

import {
  CHAT_TEXT_LENGTH,
  normalizePkPhone,
  type ChatItem,
  type ChatView,
} from '@one-inbox/shared';
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { messageOf, send } from '@/lib/send';
import { AttachFiles, problemWithFiles } from './attach-files';
import { Problem } from './problem';

const READING_MS = 2_500;
const WAITING_MS = 15_000;

/** The conversation of a sender with the office. */
export function Chat({ start }: { start: ChatView }) {
  const [view, setView] = useState(start);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<readonly File[]>([]);
  /** What is on its way, shown at once so that nobody sends it twice. */
  const [sending, setSending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const form = useRef<HTMLFormElement>(null);
  const end = useRef<HTMLDivElement>(null);

  const { items, takesAnswer } = view;
  const started = items.length > 0;
  const last = items.at(-1);
  const reading = last?.state === 'READING';
  const every = !started || sending !== null ? null : reading ? READING_MS : WAITING_MS;

  useEffect(() => {
    if (every === null) return;
    let current = true;
    const timer = setInterval(() => {
      if (document.hidden) return;
      send<ChatView>('GET', 'chat').then(
        (next) => {
          if (current) setView(next);
        },
        () => {
          // No connection for a moment. The next round tries again.
        },
      );
    }, every);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [every]);

  const length = `${items.length} ${last?.answers.length} ${last?.state} ${sending}`;
  useEffect(() => {
    if (started || sending !== null) end.current?.scrollIntoView({ block: 'end' });
  }, [length, started, sending]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending !== null || reading) return;
    const data = new FormData(event.currentTarget);
    if (!started) {
      if (String(data.get('senderName')).trim() === '')
        return setError('Please tell us your name.');
      const phone = String(data.get('senderPhone')).trim();
      if (phone !== '' && normalizePkPhone(phone) === null) {
        return setError('That phone number is not complete. Example: 0321-4455667');
      }
    }
    if (text.trim() === '' && files.length === 0) {
      return setError(
        takesAnswer
          ? 'Please write your answer.'
          : 'Write a message, or add a voice note or a photo.',
      );
    }
    const problem = problemWithFiles(files);
    if (problem !== null) return setError(problem);
    for (const file of files) data.append('files', file);

    setError(null);
    setSending(text.trim() === '' ? 'Sending your file' : text.trim());
    setText('');
    try {
      setView(await send<ChatView>('POST', 'chat', data));
      setFiles([]);
    } catch (failure) {
      setText(text);
      setError(messageOf(failure));
    }
    setSending(null);
  }

  async function startAgain() {
    try {
      await send('POST', 'chat/leave');
      setView({ senderName: null, items: [], takesAnswer: false });
      setFiles([]);
      setError(null);
    } catch (failure) {
      setError(messageOf(failure));
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-[680px] flex-1 flex-col px-4 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-x-6 pt-6 pb-4">
        <h1 className="page-title">Send us a message</h1>
        {started && (
          <button
            type="button"
            disabled={sending !== null}
            onClick={() => void startAgain()}
            className="text-link min-h-11 font-medium"
          >
            Start a new conversation
          </button>
        )}
      </div>
      {!started && sending === null && (
        <p className="mb-6 max-w-[56ch] text-lg">
          Write in English or Roman Urdu, record a voice note, or send a photo of a receipt. If we
          need another detail, we ask you here.
        </p>
      )}

      <div
        aria-live="polite"
        className={`grid content-start gap-3 ${started || sending !== null ? 'flex-1 pb-6' : ''}`}
      >
        {items.map((item) => (
          <Exchange key={item.id} item={item} />
        ))}
        {sending !== null && (
          <>
            <Bubble mine>{sending}</Bubble>
            <Reading />
          </>
        )}
      </div>

      <form
        ref={form}
        onSubmit={(event) => void submit(event)}
        className={
          started
            ? 'sticky bottom-0 -mx-4 border-t border-line bg-paper px-4 pt-4 pb-5 sm:-mx-6 sm:px-6'
            : 'pb-10'
        }
      >
        {!started && (
          <div className="mb-4 grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="senderName" className="block font-semibold">
                Your name
              </label>
              <input
                id="senderName"
                name="senderName"
                autoComplete="name"
                maxLength={120}
                className="input mt-1.5"
              />
            </div>
            <div>
              <label htmlFor="senderPhone" className="block font-semibold">
                Mobile number (optional)
              </label>
              <input
                id="senderPhone"
                name="senderPhone"
                type="tel"
                autoComplete="tel"
                maxLength={30}
                className="input mt-1.5"
              />
            </div>
          </div>
        )}
        <label htmlFor="body" className="block font-semibold">
          {takesAnswer ? 'Your answer' : started ? 'Another message' : 'Your message'}
        </label>
        <textarea
          id="body"
          name="body"
          dir="auto"
          rows={started ? 2 : 4}
          maxLength={CHAT_TEXT_LENGTH}
          value={text}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            // As in other chats. On a phone, Enter starts a new line and the button sends.
            const isSend =
              event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing;
            if (!isSend || !window.matchMedia('(pointer: fine)').matches) return;
            event.preventDefault();
            form.current?.requestSubmit();
          }}
          className="input mt-1.5"
        />
        {!takesAnswer && <AttachFiles files={files} onChange={setFiles} />}
        <Problem text={error} />
        <button
          type="submit"
          disabled={sending !== null || reading}
          className="block-button block-button-primary mt-4 min-w-32 max-sm:w-full"
        >
          {sending !== null ? 'Sending' : reading ? 'Please wait' : 'Send'}
        </button>
      </form>
      <div ref={end} />
    </main>
  );
}

/** One message, the questions and answers that belong to it, and where it stands. */
function Exchange({ item }: { item: ChatItem }) {
  return (
    <>
      {item.body !== null && <Bubble mine>{item.body}</Bubble>}
      {item.files.map(({ id, kind }) => (
        <Bubble key={id} mine>
          {kind === 'VOICE' ? (
            <audio
              controls
              preload="metadata"
              src={`/api/v1/chat/files/${id}`}
              className="w-[min(300px,68vw)]"
            />
          ) : (
            // The file is private and already small, so the image optimiser is not used.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`/api/v1/chat/files/${id}`} alt="Your photo" className="max-h-64 w-auto" />
          )}
        </Bubble>
      ))}
      {item.answers.map(({ id, questions, body }) => (
        <div key={id} className="grid gap-3">
          <Questions questions={questions} />
          <Bubble mine>{body}</Bubble>
        </div>
      ))}
      <Outcome item={item} />
    </>
  );
}

function Outcome({ item: { state, questions, references } }: { item: ChatItem }) {
  const confirmed = references.length > 0 && (
    <Bubble>
      Our office has confirmed your message. Your reference:{' '}
      <strong className="whitespace-nowrap">{references.join(', ')}</strong>
    </Bubble>
  );
  switch (state) {
    case 'READING':
      return <Reading />;
    case 'ASKING':
      return (
        <>
          {confirmed}
          <Questions questions={questions} />
        </>
      );
    case 'RECEIVED':
      return (
        <>
          {confirmed}
          <Bubble>Thank you, we have your message. Someone in our office checks it next.</Bubble>
        </>
      );
    case 'CLOSED':
      return confirmed || <Bubble>Our office has looked at your message. Thank you.</Bubble>;
  }
}

function Questions({ questions }: { questions: readonly string[] }) {
  return (
    <Bubble>
      {questions.length > 1 && <p className="mb-1">Please tell us:</p>}
      {questions.map((question) => (
        <p key={question}>{question}</p>
      ))}
    </Bubble>
  );
}

function Reading() {
  return (
    <Bubble>
      <span className="text-pencil">Reading your message, this can take a minute…</span>
    </Bubble>
  );
}

function Bubble({ mine = false, children }: { mine?: boolean; children: ReactNode }) {
  return (
    <div
      dir="auto"
      className={`max-w-[85%] rounded-[8px] border px-4 py-3 break-words whitespace-pre-wrap ${mine ? 'justify-self-end border-transparent bg-marker/40' : 'justify-self-start border-line bg-card'}`}
    >
      <span className="sr-only">{mine ? 'You: ' : 'Office: '}</span>
      {children}
    </div>
  );
}
