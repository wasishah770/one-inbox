import { canReview, type AttachmentView, type MessageDetail } from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { AutoRefresh } from '@/components/auto-refresh';
import { DraftSheet } from '@/components/draft-sheet';
import { ReadButton } from '@/components/read-button';
import { StatusMark } from '@/components/status-mark';
import { currentStaff, readApi } from '@/lib/api';
import { CHANNEL_LABELS, formatPhone, formatTime, senderLabel } from '@/lib/format';

export const metadata: Metadata = { title: 'Message' };

export default async function MessagePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [message, staff] = await Promise.all([
    readApi<MessageDetail>(`messages/${encodeURIComponent(id)}`),
    currentStaff(),
  ]);
  const reading = message.queued || message.status === 'PROCESSING';

  return (
    <>
      <AutoRefresh active={reading} />
      <Link href="/" className="text-link inline-flex min-h-11 items-center font-semibold">
        Back to the inbox
      </Link>
      <div className="mt-2 grid items-start gap-x-10 gap-y-8 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <section aria-label="Original message" className="lg:sticky lg:top-6">
          <h1 className="text-[clamp(1.8rem,3.4vw,2.7rem)] leading-tight font-extrabold tracking-[-0.035em] break-words">
            {senderLabel(message)}
          </h1>
          <p className="mt-1">
            {CHANNEL_LABELS[message.channel]}, {formatTime(message.receivedAt)}
            {message.senderName !== null && message.senderPhone !== null
              ? `, ${formatPhone(message.senderPhone)}`
              : ''}
            {message.senderEmail === null ? '' : `, ${message.senderEmail}`}
          </p>
          <p className="mt-3">
            <StatusMark status={reading ? 'PROCESSING' : message.status} />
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
          {message.lookups.length > 0 && <Lookups lookups={message.lookups} />}
        </section>

        <section aria-label="Drafted records" className="grid gap-8">
          {message.drafts.map((draft) => (
            <DraftSheet
              key={draft.id}
              draft={draft}
              mayDecide={canReview(staff, draft.department)}
            />
          ))}
          {message.drafts.length === 0 && (
            <div className="bg-card p-6 shadow-high sm:p-10">
              {reading ? (
                <>
                  <h2 className="text-3xl font-extrabold tracking-[-0.03em]">
                    The message is being read
                  </h2>
                  <p className="mt-3 text-lg" role="status">
                    The draft appears here by itself. This usually takes a few seconds, and up to a
                    minute when the free AI service is busy.
                  </p>
                </>
              ) : message.status === 'FAILED' ? (
                <>
                  <h2 className="text-3xl font-extrabold tracking-[-0.03em]">
                    This message could not be read
                  </h2>
                  <p className="mt-3 mb-6 text-lg">
                    Nothing was lost. The AI service may have been busy, or its daily limit was
                    reached.
                  </p>
                  <ReadButton messageId={message.id} label="Try again" />
                </>
              ) : (
                <>
                  <h2 className="text-3xl font-extrabold tracking-[-0.03em]">Not read yet</h2>
                  <p className="mt-3 mb-6 text-lg">
                    The AI reads the message, looks up the plot and the people in it, and prepares a
                    draft. Nothing is saved as a record until you approve it.
                  </p>
                  <ReadButton messageId={message.id} label="Read this message" />
                </>
              )}
            </div>
          )}
        </section>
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
