import { RECORD_TYPE_LABELS, type MessageSummary } from '@one-inbox/shared';
import Link from 'next/link';
import { Fragment } from 'react';
import { SHORT_NAMES } from '@/lib/departments';
import { CHANNEL_LABELS, dayLabel, formatClock, senderLabel } from '@/lib/format';
import { PlotPlate } from './plot-plate';
import { ReadButton } from './read-button';
import { StatusMark } from './status-mark';

/** The register of messages: which plot, what it is about, who sent it, and what to do next. */
export function MessageTable({
  messages,
  showDepartments,
}: {
  messages: readonly MessageSummary[];
  showDepartments: boolean;
}) {
  const now = new Date();
  const days = Map.groupBy(messages, ({ receivedAt }) => dayLabel(receivedAt, now));
  return (
    <table className="ledger">
      <thead>
        <tr>
          <th scope="col" className="w-[150px]">
            Plot
          </th>
          <th scope="col">What it is about</th>
          <th scope="col" className="w-[200px]">
            From
          </th>
          <th scope="col" className="w-[230px]">
            Next step
          </th>
        </tr>
      </thead>
      {[...days].map(([day, items]) => (
        <tbody key={day}>
          <tr className="day">
            <th scope="rowgroup" colSpan={4}>
              {day}
            </th>
          </tr>
          {items.map((message) => (
            <MessageRow key={message.id} message={message} showDepartments={showDepartments} />
          ))}
        </tbody>
      ))}
    </table>
  );
}

function MessageRow({
  message,
  showDepartments,
}: {
  message: MessageSummary;
  showDepartments: boolean;
}) {
  const { drafts } = message;
  const unread = drafts.length === 0 && message.status !== 'COMPLETED';
  const plots = [
    ...new Set(drafts.map(({ plotCode }) => plotCode).filter((code) => code !== null)),
  ];
  const files = `${message.attachmentCount} ${message.attachmentCount === 1 ? 'file' : 'files'}`;
  return (
    <tr>
      <td>
        <span className="flex flex-wrap gap-2 md:flex-col md:items-start">
          {plots.length === 0 && !unread && <PlotPlate code={null} />}
          {plots.map((code) => (
            <PlotPlate key={code} code={code} />
          ))}
          {unread && <span className="text-sm text-pencil">Not known yet</span>}
        </span>
      </td>
      <td>
        {drafts.map((draft) => (
          <Fragment key={draft.id}>
            <span className="block font-bold not-first:mt-2">
              {RECORD_TYPE_LABELS[draft.recordType]}
              {showDepartments && (
                <span className="font-medium text-pencil">, {SHORT_NAMES[draft.department]}</span>
              )}
            </span>
            <span className="line-clamp-2 max-w-[64ch]">{draft.summary}</span>
          </Fragment>
        ))}
        {drafts.length === 0 && (
          <Link
            href={`/messages/${message.id}`}
            dir="auto"
            className="row-link line-clamp-2 max-w-[64ch] text-left"
          >
            {message.preview === '' ? `${files}, no text yet` : message.preview}
          </Link>
        )}
      </td>
      <td>
        <span className="block font-semibold break-words">{senderLabel(message)}</span>
        <span className="block text-sm text-pencil">
          {CHANNEL_LABELS[message.channel]}, {formatClock(message.receivedAt)}
          {message.attachmentCount > 0 && `, ${files}`}
        </span>
      </td>
      <td>
        <NextStep message={message} />
      </td>
    </tr>
  );
}

function NextStep({ message }: { message: MessageSummary }) {
  const reading = message.queued || message.status === 'PROCESSING';
  const status = reading ? 'PROCESSING' : message.status;
  const approved = message.drafts.filter((draft) => draft.status === 'APPROVED').length;
  const outcome =
    message.drafts.length === 0
      ? 'Closed, no record'
      : approved === message.drafts.length
        ? 'Approved'
        : approved === 0
          ? 'Rejected'
          : `${approved} of ${message.drafts.length} approved`;
  const action = {
    RECEIVED: null,
    PROCESSING: null,
    FAILED: 'Try again or fill it in',
    NEEDS_INFO: 'Ask the sender',
    AWAITING_REVIEW: 'Check and approve',
    COMPLETED: 'View',
  }[status];
  return (
    <span className="flex flex-col items-start gap-1">
      <StatusMark status={status} {...(status === 'COMPLETED' ? { label: outcome } : {})} />
      {/* Unread messages have their link on the text, and an action that works right here. */}
      {action !== null && (
        <Link
          href={`/messages/${message.id}`}
          className={`text-link font-medium ${message.drafts.length > 0 ? 'row-link' : 'above-row-link'}`}
        >
          {action}
        </Link>
      )}
      {status === 'RECEIVED' && (
        <span className="above-row-link">
          <ReadButton messageIds={[message.id]} label="Have the AI read it" asLink />
        </span>
      )}
    </span>
  );
}
