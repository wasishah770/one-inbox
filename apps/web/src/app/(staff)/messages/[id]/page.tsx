import type {
  AttachmentView,
  MessageDetail,
  MessagePage as MessagePageData,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { DismissButton } from '@/components/dismiss-button';
import { DraftSheet } from '@/components/draft-sheet';
import { NewDraft } from '@/components/new-draft';
import { ReadButton } from '@/components/read-button';
import { currentStaff, readApi } from '@/lib/api';
import { CHANNEL_LABELS, formatPhone, formatTime, senderLabel } from '@/lib/format';
import { describeEntry } from '@/lib/history';

export const metadata: Metadata = { title: 'Message' };

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [message, staff, waiting] = await Promise.all([
    readApi<MessageDetail>(`messages/${encodeURIComponent(id)}`),
    currentStaff(),
    readApi<MessagePageData>('messages?stage=TO_CHECK&limit=2'),
  ]);
  const reading = message.queued || message.status === 'PROCESSING';
  const next = waiting.items.find((item) => item.id !== message.id);
  const step = message.status === 'COMPLETED' ? 2 : message.drafts.length === 0 ? 0 : 1;

  return (
    <>
      <AutoRefresh active={reading} />
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 pt-1">
        <Link href="/" className="text-link inline-flex min-h-11 items-center font-semibold">
          Back to the inbox
        </Link>
        {next !== undefined && message.status === 'COMPLETED' && (
          <Link href={`/messages/${next.id}`} className="block-button block-button-primary mb-1">
            Next one to check
          </Link>
        )}
      </div>
      <Steps current={step} />

      <div className="mt-6 grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-label="Original message">
          <h1 className="text-[1.9rem] leading-tight font-extrabold tracking-[-0.03em] break-words">
            {senderLabel(message)}
          </h1>
          <p className="mt-1">
            {CHANNEL_LABELS[message.channel]}, {formatTime(message.receivedAt)}
            {message.senderName !== null && message.senderPhone !== null
              ? `, ${formatPhone(message.senderPhone)}`
              : ''}
            {message.senderEmail === null ? '' : `, ${message.senderEmail}`}
          </p>
          {message.body !== null && (
            <p
              dir="auto"
              className="mt-5 bg-card p-5 text-[19px] leading-relaxed break-words whitespace-pre-wrap shadow-card"
            >
              {message.body}
            </p>
          )}
          {message.attachments.map((attachment) => (
            <Attachment key={attachment.id} attachment={attachment} />
          ))}
          {message.replies.map((reply) => (
            <div key={reply.id} className="mt-5 ml-6 bg-card p-5 shadow-card">
              <h2 className="text-sm font-semibold text-pencil">
                Answer from the sender, added by {reply.addedBy}, {formatTime(reply.createdAt)}
              </h2>
              <p dir="auto" className="mt-1 text-[17px] break-words whitespace-pre-wrap">
                {reply.body}
              </p>
            </div>
          ))}
          {message.lookups.length > 0 && <Lookups lookups={message.lookups} />}
          {message.history.length > 0 && (
            <details className="mt-2">
              <summary className="min-h-11 py-2 font-semibold">
                What happened so far ({message.history.length})
              </summary>
              <ol className="mt-1 border-l-2 border-ink pl-4">
                {message.history.map((entry, index) => (
                  <li key={index} className="pb-2.5">
                    <span className="block">{describeEntry(entry)}</span>
                    <span className="block text-sm text-pencil">{formatTime(entry.at)}</span>
                  </li>
                ))}
              </ol>
            </details>
          )}
        </section>

        <section aria-label="Drafted records" className="grid gap-8">
          {message.drafts.map((draft) => (
            <DraftSheet key={draft.id} draft={draft} staff={staff} />
          ))}
          {message.drafts.length === 0 && (
            <div className="bg-card p-6 shadow-high sm:p-10">
              <NoDraft message={message} reading={reading} />
            </div>
          )}
          {!reading && message.drafts.length > 0 && (
            <div className="flex flex-wrap items-center gap-4 pb-1">
              <NewDraft messageId={message.id} staff={staff} label="Add another draft" />
              <span className="text-pencil">If the AI overlooked something in this message.</span>
            </div>
          )}
          {!reading && message.drafts.length === 0 && (
            <div className="pb-1">
              <NewDraft messageId={message.id} staff={staff} label="Write the draft myself" />
            </div>
          )}
        </section>
      </div>
    </>
  );
}

const STEPS = ['The AI reads it', 'You check the draft', 'Finished'] as const;

/** Where this message stands on its way through the inbox. */
function Steps({ current }: { current: number }) {
  return (
    <ol className="mt-2 grid grid-cols-3 gap-1.5">
      {STEPS.map((label, index) => (
        <li
          key={label}
          aria-current={index === current ? 'step' : undefined}
          className={`border-t-[6px] pt-1.5 leading-tight ${index < current ? 'border-ink' : index === current ? 'border-marker font-bold' : 'border-kerb text-pencil'}`}
        >
          {index + 1}. {label}
        </li>
      ))}
    </ol>
  );
}

function NoDraft({ message, reading }: { message: MessageDetail; reading: boolean }) {
  const heading = 'text-[1.9rem] leading-tight font-extrabold tracking-[-0.03em]';
  if (reading) {
    return (
      <>
        <h2 className={heading}>The AI is reading this message</h2>
        <p className="mt-3 text-lg" role="status">
          The draft appears here by itself. This usually takes a few seconds, and up to a few
          minutes when the free AI service is busy.
        </p>
      </>
    );
  }
  if (message.status === 'COMPLETED') {
    return (
      <>
        <h2 className={heading}>Closed without a record</h2>
        <p className="mt-3 text-lg">
          Someone decided that this message needs no record. You can still write a draft for it.
        </p>
      </>
    );
  }
  const failed = message.status === 'FAILED';
  return (
    <>
      <h2 className={heading}>{failed ? 'The AI could not read this message' : 'Not read yet'}</h2>
      <p className="mt-3 mb-6 text-lg">
        {failed
          ? 'Nothing was lost. The AI service may have been busy, or its daily limit was reached. Try again, or write the draft yourself.'
          : 'The AI reads the message, looks up the plot and the people in it, and writes a draft. It becomes a record only when a person approves it.'}
      </p>
      <div className="flex flex-wrap items-center gap-4 pb-1">
        <ReadButton
          messageIds={[message.id]}
          label={failed ? 'Try again' : 'Have the AI read it'}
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
    <figure className="mt-5 bg-card p-4 shadow-card">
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

function Lookups({ lookups }: { lookups: MessageDetail['lookups'] }) {
  return (
    <details className="mt-6">
      <summary className="min-h-11 py-2 font-semibold">
        What the AI looked up ({lookups.length})
      </summary>
      <ul className="mt-1 grid gap-3">
        {lookups.map((lookup, index) => (
          <li key={index} className="border-t border-pencil/50 pt-2">
            <span className="font-semibold">{LOOKUP_NAMES[lookup.tool] ?? lookup.tool}</span>
            <pre className="mt-1 max-h-56 overflow-auto font-sans text-sm whitespace-pre-wrap">
              {readable(lookup.arguments)}
              {'\n'}
              {readable(lookup.result)}
            </pre>
          </li>
        ))}
      </ul>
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
