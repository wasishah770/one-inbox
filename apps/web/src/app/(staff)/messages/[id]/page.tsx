import type {
  AttachmentView,
  DraftView,
  MessageDetail,
  MessagePage as MessagePageData,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Fragment } from 'react';
import type { ChatWith } from '@/components/ask-sender';
import { AutoRefresh } from '@/components/auto-refresh';
import { DismissButton } from '@/components/dismiss-button';
import { DraftSheet } from '@/components/draft-sheet';
import { NewDraft } from '@/components/new-draft';
import { ReadButton } from '@/components/read-button';
import { currentStaff, readApi } from '@/lib/api';
import { CHANNEL_LABELS, formatPhone, formatTime, senderLabel } from '@/lib/format';
import { describeEntry } from '@/lib/history';
import { isReading } from '@/lib/reading';

export const metadata: Metadata = { title: 'Message' };

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [message, staff, waiting] = await Promise.all([
    readApi<MessageDetail>(`messages/${encodeURIComponent(id)}`),
    currentStaff(),
    readApi<MessagePageData>('messages?stage=TO_DO&limit=25'),
  ]);
  const reading = isReading(message);
  const next = waiting.items.find(({ id, drafts }) => id !== message.id && drafts.length > 0);

  return (
    <>
      <AutoRefresh
        reading={reading}
        waiting={message.fromChat && message.status === 'NEEDS_INFO'}
      />
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 pt-1">
        <Link href="/" className="text-link inline-flex min-h-11 items-center font-semibold">
          Back to inbox
        </Link>
        {next !== undefined && message.status === 'COMPLETED' && (
          <Link href={`/messages/${next.id}`} className="block-button block-button-primary mb-1">
            Next message
          </Link>
        )}
      </div>

      <div className="mt-3 grid items-start gap-6 lg:grid-cols-2">
        <section aria-label="Original message" className="grid gap-4">
          <div className="sheet p-5 sm:p-7">
            <h1 className="text-2xl leading-tight font-extrabold tracking-[-0.02em] break-words">
              {senderLabel(message)}
            </h1>
            <p className="text-pencil">
              {CHANNEL_LABELS[message.channel]}, {formatTime(message.receivedAt)}
              {message.senderName !== null && message.senderPhone !== null
                ? `, ${formatPhone(message.senderPhone)}`
                : ''}
              {message.senderEmail === null ? '' : `, ${message.senderEmail}`}
            </p>
            {message.body !== null && (
              <p
                dir="auto"
                className="mt-4 text-lg leading-relaxed break-words whitespace-pre-wrap"
              >
                {message.body}
              </p>
            )}
          </div>
          {message.attachments
            .filter(({ replyId }) => replyId === null)
            .map((attachment) => (
              <Attachment key={attachment.id} attachment={attachment} />
            ))}
          {message.replies.map((reply) => (
            <Fragment key={reply.id}>
              <div className="sheet p-5 sm:px-7">
                {reply.questions.length > 0 && (
                  <div className="mb-3">
                    <h2 className="text-sm text-pencil">We asked</h2>
                    {reply.questions.map((question) => (
                      <p key={question} dir="auto" className="mt-1">
                        {question}
                      </p>
                    ))}
                  </div>
                )}
                <h2 className="text-sm text-pencil">
                  Their answer, {formatTime(reply.createdAt)}
                  {reply.addedBy === null ? '' : `, added by ${reply.addedBy}`}
                </h2>
                <p dir="auto" className="mt-1 text-lg break-words whitespace-pre-wrap">
                  {reply.body ?? 'In the file below'}
                </p>
              </div>
              {message.attachments
                .filter(({ replyId }) => replyId === reply.id)
                .map((attachment) => (
                  <Attachment key={attachment.id} attachment={attachment} />
                ))}
            </Fragment>
          ))}
          <Background message={message} />
        </section>

        <section aria-label="Prepared records" className="grid gap-4">
          {message.drafts.map((draft) => (
            <DraftSheet
              key={draft.id}
              draft={draft}
              staff={staff}
              chat={chatWith(message, draft)}
            />
          ))}
          {message.drafts.length === 0 && (
            <div className="sheet p-5 sm:p-7">
              <NoDraft message={message} reading={reading} />
            </div>
          )}
          {!reading && (
            <NewDraft
              messageId={message.id}
              staff={staff}
              label={message.drafts.length === 0 ? 'Fill it in by hand' : 'Add another record'}
            />
          )}
        </section>
      </div>
    </>
  );
}

/** Whether the sender still has to answer these questions on our own page. */
function chatWith({ fromChat, replies }: MessageDetail, { openQuestions }: DraftView): ChatWith {
  if (!fromChat) return 'none';
  const asked = replies.findLast(({ addedBy }) => addedBy === null)?.questions ?? [];
  return openQuestions.every((question) => asked.includes(question)) ? 'answered' : 'waiting';
}

function NoDraft({ message, reading }: { message: MessageDetail; reading: boolean }) {
  const heading = 'text-2xl leading-tight font-extrabold tracking-[-0.02em]';
  if (reading) {
    return (
      <>
        <h2 className={heading}>The AI is reading this message</h2>
        <p className="mt-2" role="status">
          The result appears here by itself, usually within a minute.
        </p>
      </>
    );
  }
  if (message.pausedUntil !== null) {
    return (
      <>
        <h2 className={heading}>Waiting for free AI requests</h2>
        <p className="mt-2" role="status">
          The message is saved and nothing is broken. The free AI plan allows a limited number of
          requests a day, and they are used up for now. The AI reads this message when someone opens
          the inbox after <strong>{formatTime(message.pausedUntil)}</strong>.
        </p>
        <p className="mt-2 mb-5">If you cannot wait, fill it in by hand below.</p>
        <DismissButton messageId={message.id} />
      </>
    );
  }
  if (message.status === 'COMPLETED') {
    return (
      <>
        <h2 className={heading}>No record needed</h2>
        <p className="mt-2">Someone closed this message without a record.</p>
      </>
    );
  }
  const failed = message.status === 'FAILED';
  return (
    <>
      <h2 className={heading}>{failed ? 'The AI could not read this message' : 'Not read yet'}</h2>
      <p className="mt-2 mb-5">
        {failed
          ? 'The AI service did not answer, or found nothing to read. Try again, or fill it in by hand.'
          : 'The AI reads the message and prepares the record. You check it before it is saved.'}
      </p>
      <div className="flex flex-wrap items-center gap-4">
        <ReadButton
          messageIds={[message.id]}
          label={failed ? 'Try again' : 'Read with AI'}
          primary
        />
        <DismissButton messageId={message.id} />
      </div>
    </>
  );
}

function Attachment({ attachment }: { attachment: AttachmentView }) {
  const url = `/api/v1/attachments/${attachment.id}/content`;
  const voice = attachment.kind === 'VOICE';
  return (
    <figure className="sheet p-4">
      {voice ? (
        <audio controls preload="metadata" src={url} className="w-full" />
      ) : (
        <a href={url} target="_blank" rel="noreferrer" className="block">
          {/* The file is private and already small, so the image optimiser is not used. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt="Photo sent with the message. Opens in a new tab."
            className="mx-auto max-h-[460px] w-auto"
          />
        </a>
      )}
      <figcaption className="mt-3">
        <span className="block text-sm text-pencil">
          {voice ? 'What was said' : 'Text in the photo'}
        </span>
        {attachment.extractionStatus === 'FAILED' ? (
          <span className="font-medium text-alarm">This file could not be read by the AI.</span>
        ) : attachment.extractionStatus === 'PENDING' ? (
          'Not read yet'
        ) : (
          <span dir="auto" className="whitespace-pre-wrap">
            {attachment.extractedText}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

const LOOKUP_NAMES: Readonly<Record<string, string>> = {
  get_plot: 'Plot register',
  get_dues: 'Dues of a plot',
  search_available_plots: 'Plots for sale',
  find_owners: 'Owner register',
  find_dealers: 'Dealer register',
};

/** Everything staff rarely need: who did what, and what the AI looked up. */
function Background({ message: { history, lookups } }: { message: MessageDetail }) {
  if (history.length + lookups.length === 0) return null;
  return (
    <details>
      <summary className="min-h-11 py-2 text-pencil">History and sources</summary>
      <ol className="grid gap-1.5">
        {history.map((entry, index) => (
          <li key={index}>
            <span className="text-pencil">{formatTime(entry.at)}</span> {describeEntry(entry)}
          </li>
        ))}
      </ol>
      {lookups.length > 0 && <h3 className="mt-5 font-bold">What the AI looked up</h3>}
      {lookups.map((lookup, index) => (
        <div key={index} className="mt-2">
          <h4 className="font-semibold">{LOOKUP_NAMES[lookup.tool] ?? lookup.tool}</h4>
          <pre className="max-h-56 overflow-auto font-sans text-sm whitespace-pre-wrap">
            {readable(lookup.arguments)}
            {'\n'}
            {readable(lookup.result)}
          </pre>
        </div>
      ))}
    </details>
  );
}

/** JSON without its punctuation: one "name: value" per line, indented by depth. */
function readable(value: unknown): string {
  return JSON.stringify(value, null, 2)
    .replace(/[{}[\]",]/g, '')
    .split('\n')
    .filter((line) => line.trim() !== '')
    .join('\n');
}
