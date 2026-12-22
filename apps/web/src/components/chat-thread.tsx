import type { ChatFile, ChatItem } from '@one-inbox/shared';
import { Fragment, type ReactNode } from 'react';
import { clockTime } from '@/lib/format';

/** A message that is still on its way. */
export interface Outgoing {
  readonly body: string;
  readonly files: readonly File[];
}

/** The conversation, oldest first. */
export function ChatThread({
  items,
  outgoing,
}: {
  items: readonly ChatItem[];
  outgoing: Outgoing | null;
}) {
  return (
    <div role="log" aria-label="Conversation" className="grid gap-5">
      {items.map((item) => (
        <Exchange
          key={item.id}
          item={item}
          answering={outgoing !== null && item === items.at(-1)}
        />
      ))}
      {outgoing !== null && (
        <>
          <Mine>
            {outgoing.files.map((file, index) => (
              <p key={index} className="italic">
                {file.name}
              </p>
            ))}
            {outgoing.body !== '' && <p>{outgoing.body}</p>}
          </Mine>
          <Typing />
        </>
      )}
    </div>
  );
}

/** One message, the questions and answers that belong to it, and where it stands. */
function Exchange({ item, answering }: { item: ChatItem; answering: boolean }) {
  return (
    <>
      <Mine at={item.sentAt} files={item.files}>
        {item.body}
      </Mine>
      {item.answers.map(({ id, questions, body, sentAt, files }) => (
        <Fragment key={id}>
          <Questions questions={questions} />
          <Mine at={sentAt} files={files}>
            {body}
          </Mine>
        </Fragment>
      ))}
      <Outcome item={item} answering={answering} />
    </>
  );
}

function Outcome({
  item: { state, questions, references },
  answering,
}: {
  item: ChatItem;
  answering: boolean;
}) {
  if (state === 'READING') return <Typing />;
  if (state === 'ASKING') return <Questions questions={questions} />;
  if (references.length > 0) {
    return (
      <Office>
        Our office has confirmed your message. Your reference:{' '}
        <strong className="whitespace-nowrap">{references.join(', ')}</strong>
      </Office>
    );
  }
  if (state === 'CLOSED') {
    return <Office>Our office has looked at your message. Thank you.</Office>;
  }
  // While more is on its way, this would come too early.
  if (answering) return null;
  return <Office>Thank you, we have your message. Someone in our office checks it next.</Office>;
}

function Questions({ questions }: { questions: readonly string[] }) {
  return (
    <Office>
      {questions.length > 1 && <p>Please tell us:</p>}
      {questions.map((question) => (
        <p key={question}>{question}</p>
      ))}
    </Office>
  );
}

function Mine({
  at,
  files = [],
  children,
}: {
  at?: string;
  files?: readonly ChatFile[];
  children: ReactNode;
}) {
  return (
    <div className="max-w-[82%] justify-self-end rounded-[18px] rounded-br-[5px] bg-marker/45 px-4 py-2.5">
      <span className="sr-only">You: </span>
      {files.map(({ id, kind }) =>
        kind === 'VOICE' ? (
          <audio
            key={id}
            controls
            preload="metadata"
            src={`/api/v1/chat/files/${id}`}
            className="my-1 w-[min(280px,66vw)]"
          />
        ) : (
          // The file is private and already small, so the image optimiser is not used.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            key={id}
            src={`/api/v1/chat/files/${id}`}
            alt="Your photo"
            className="my-1 max-h-72 w-auto rounded-[10px]"
          />
        ),
      )}
      <div dir="auto" className="break-words whitespace-pre-wrap">
        {children}
      </div>
      {at !== undefined && (
        <p className="text-right text-xs text-pencil tabular-nums">{clockTime(at)}</p>
      )}
    </div>
  );
}

function Office({ children }: { children: ReactNode }) {
  return (
    <div className="flex max-w-[92%] items-start gap-3">
      <OfficeMark />
      <div dir="auto" className="min-w-0 pt-1.5 break-words">
        <span className="sr-only">Office: </span>
        {children}
      </div>
    </div>
  );
}

function Typing() {
  return (
    <Office>
      <span className="sr-only">Reading your message</span>
      <span aria-hidden className="flex h-6 items-center gap-1.5">
        <span className="typing-dot" />
        <span className="typing-dot" />
        <span className="typing-dot" />
      </span>
    </Office>
  );
}

/** The envelope of One Inbox, as the picture of the office. */
export function OfficeMark() {
  return (
    <svg aria-hidden viewBox="0 0 32 32" className="size-9 shrink-0">
      <rect width="32" height="32" rx="16" fill="var(--color-ink)" />
      <path
        d="M8.5 11h15v10.5h-15zM8.5 11l7.5 5.8 7.5-5.8"
        fill="none"
        stroke="var(--color-marker)"
        strokeWidth="1.9"
        strokeLinejoin="round"
      />
    </svg>
  );
}
