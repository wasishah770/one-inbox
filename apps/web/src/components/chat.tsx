'use client';

import type { ChatView } from '@one-inbox/shared';
import { useEffect, useRef, useState } from 'react';
import { messageOf, send } from '@/lib/send';
import { ChatComposer } from './chat-composer';
import { ChatStart, type Person } from './chat-start';
import { ChatThread, OfficeMark, type Outgoing } from './chat-thread';

const READING_MS = 2_500;
const WAITING_MS = 15_000;
const EMPTY: ChatView = { senderName: null, items: [], takesAnswer: false };

const EXAMPLES = [
  'Late fee kyun lagi hai? Maine 5 Dec ko installment jama karwa di thi.',
  'Hamari gali ki street light 1 hafte se band hai.',
  '5 marla plot chahiye, budget 40 lakh.',
] as const;

/** The messenger of a sender: first who they are, then one conversation with the office. */
export function Chat({ start }: { start: ChatView }) {
  const [view, setView] = useState(start);
  const [person, setPerson] = useState<Person | null>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<readonly File[]>([]);
  /** What is on its way, shown at once like in any messenger. */
  const [outgoing, setOutgoing] = useState<Outgoing | null>(null);
  const [error, setError] = useState<string | null>(null);
  const scroller = useRef<HTMLDivElement>(null);

  const { items, takesAnswer } = view;
  const started = items.length > 0;
  const last = items.at(-1);
  const reading = last?.state === 'READING';
  const every = !started || outgoing !== null ? null : reading ? READING_MS : WAITING_MS;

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

  // Follows the conversation, but only when something was added to it.
  const position = [items.length, last?.answers.length, last?.state, outgoing !== null].join();
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [position]);

  async function submit() {
    if (outgoing !== null || reading) return;
    const body = text.trim();
    const form = new FormData();
    if (body !== '') form.append('body', body);
    for (const file of files) form.append('files', file);
    if (!started && person !== null) {
      form.append('senderName', person.name);
      form.append('senderPhone', person.phone);
    }
    setError(null);
    setOutgoing({ body, files });
    setText('');
    setFiles([]);
    try {
      setView(await send<ChatView>('POST', 'chat', form));
    } catch (problem) {
      // Nothing is lost: it goes back into the box.
      setText(text);
      setFiles(files);
      setError(messageOf(problem));
    }
    setOutgoing(null);
  }

  async function startAgain() {
    try {
      await send('POST', 'chat/leave');
      setView(EMPTY);
      setText('');
      setFiles([]);
      setError(null);
    } catch (problem) {
      setError(messageOf(problem));
    }
  }

  if (!started && person === null) return <ChatStart onStart={setPerson} />;

  const name = view.senderName ?? person?.name ?? '';
  return (
    <div className="flex h-dvh flex-col bg-paper">
      <header className="border-b border-line bg-card">
        <div className="mx-auto flex min-h-[60px] max-w-[800px] items-center gap-3 px-4 py-2">
          <OfficeMark />
          <div className="min-w-0 flex-1 leading-tight">
            <h1 className="font-bold">Society office</h1>
            <p className="truncate text-sm text-pencil">You write as {name}</p>
          </div>
          {started && (
            <button
              type="button"
              disabled={outgoing !== null}
              onClick={() => void startAgain()}
              className="text-link min-h-11 px-1 font-medium"
            >
              New chat
            </button>
          )}
        </div>
      </header>

      <div ref={scroller} className="flex-1 overflow-y-auto overscroll-contain">
        <main className="mx-auto flex min-h-full max-w-[800px] flex-col px-4 py-6">
          {started || outgoing !== null ? (
            <ChatThread items={items} outgoing={outgoing} />
          ) : (
            <div className="m-auto w-full max-w-[560px] py-6 text-center">
              <h2 className="text-3xl font-extrabold tracking-[-0.03em] break-words">
                Salam {name}, how can we help?
              </h2>
              <p className="mt-2 text-pencil">
                Write in English or Roman Urdu, or send a voice note or photo.
              </p>
              <ul className="mt-6 grid gap-2">
                {EXAMPLES.map((example) => (
                  <li key={example}>
                    <button
                      type="button"
                      onClick={() => setText(example)}
                      className="min-h-11 w-full rounded-[12px] border border-line bg-card px-4 py-2.5 text-left hover:border-ink"
                    >
                      {example}
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </main>
      </div>

      <ChatComposer
        text={text}
        onText={setText}
        files={files}
        onFiles={setFiles}
        error={error}
        onError={setError}
        busy={outgoing !== null || reading}
        placeholder={takesAnswer ? 'Write your answer' : 'Write a message'}
        onSend={() => void submit()}
      />
    </div>
  );
}
