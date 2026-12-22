import {
  DepartmentSchema,
  ListMessagesSchema,
  MESSAGE_STATUSES,
  type Department,
  type InboxOverview,
  type MessagePage,
  type MessageStatus,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/auto-refresh';
import { DepartmentRow } from '@/components/department-row';
import { NewMessage } from '@/components/new-message';
import { StatusMark } from '@/components/status-mark';
import { readApi } from '@/lib/api';
import { SHORT_NAMES } from '@/lib/departments';
import { CHANNEL_LABELS, formatTime, senderLabel, STATUS_LABELS } from '@/lib/format';

export const metadata: Metadata = { title: 'Inbox' };

interface Filter {
  readonly status?: MessageStatus | undefined;
  readonly department?: Department | undefined;
  readonly cursor?: string | undefined;
}

function inboxLink({ status, department, cursor }: Filter): string {
  const query = new URLSearchParams();
  if (status !== undefined) query.set('status', status);
  if (department !== undefined) query.set('department', department);
  if (cursor !== undefined) query.set('cursor', cursor);
  return query.size === 0 ? '/' : `/?${query}`;
}

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = ListMessagesSchema.safeParse(await searchParams);
  if (!parsed.success) notFound();
  const { status, department, cursor } = parsed.data;

  const query = inboxLink({ status, department, cursor }).slice(1);
  const [page, { waiting }] = await Promise.all([
    readApi<MessagePage>(`messages${query}`),
    readApi<InboxOverview>('overview'),
  ]);
  const total = Object.values(waiting).reduce((sum, count) => sum + count, 0);

  return (
    <>
      <AutoRefresh active={page.items.some((item) => item.status === 'PROCESSING')} />
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-5 pt-6">
        <h1 className="text-[clamp(2rem,4.6vw,3.6rem)] leading-none font-extrabold tracking-[-0.04em]">
          {total === 0
            ? 'Nothing waits for a decision'
            : total === 1
              ? '1 draft waits for a decision'
              : `${total} drafts wait for a decision`}
        </h1>
        <NewMessage />
      </div>

      <DepartmentRow
        waiting={waiting}
        selected={department ?? null}
        links={Object.fromEntries(
          DepartmentSchema.options.map((code) => [
            code,
            inboxLink({ status, department: code === department ? undefined : code }),
          ]),
        )}
      />

      <nav aria-label="Filter by status" className="mt-8 flex gap-1 overflow-x-auto">
        {[undefined, ...MESSAGE_STATUSES].map((option) => (
          <Link
            key={option ?? 'ALL'}
            href={inboxLink({ status: option, department })}
            aria-current={option === status ? 'true' : undefined}
            className={`flex min-h-11 flex-none items-center rounded-t-[3px] px-4 font-semibold ${option === status ? 'bg-card' : 'hover:bg-kerb'}`}
          >
            {option === undefined ? 'All' : STATUS_LABELS[option]}
          </Link>
        ))}
      </nav>

      <div className="bg-card shadow-card">
        {page.items.length === 0 ? (
          <p className="px-5 py-14 text-lg">
            No messages here.{' '}
            {status !== undefined || department !== undefined ? (
              <Link href="/" className="text-link">
                Show all messages
              </Link>
            ) : (
              'Add the first one with "New message".'
            )}
          </p>
        ) : (
          <ul>
            {page.items.map((message) => (
              <li key={message.id} className="border-b border-kerb last:border-b-0">
                <Link
                  href={`/messages/${message.id}`}
                  className="grid gap-x-6 gap-y-1.5 px-5 py-4 hover:bg-marker/25 md:grid-cols-[190px_minmax(0,1fr)_210px] md:items-center"
                >
                  <span className="flex items-baseline justify-between gap-3 md:block">
                    <span className="block truncate font-semibold">{senderLabel(message)}</span>
                    <span className="block flex-none text-sm text-pencil">
                      {CHANNEL_LABELS[message.channel]}, {formatTime(message.receivedAt)}
                    </span>
                  </span>
                  <span dir="auto" className="line-clamp-2">
                    {message.preview === ''
                      ? `${message.attachmentCount} ${message.attachmentCount === 1 ? 'file' : 'files'}, no text yet`
                      : message.preview}
                  </span>
                  <span className="text-sm">
                    <StatusMark status={message.status} />
                    {message.departments.length > 0 && (
                      <span className="mt-0.5 block text-pencil">
                        {message.departments.map((code) => SHORT_NAMES[code]).join(', ')}
                      </span>
                    )}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="mt-5 flex gap-6 font-semibold">
        {cursor !== undefined && (
          <Link href={inboxLink({ status, department })} className="text-link py-2">
            Back to the newest
          </Link>
        )}
        {page.nextCursor !== null && (
          <Link
            href={inboxLink({ status, department, cursor: page.nextCursor })}
            className="text-link py-2"
          >
            Older messages
          </Link>
        )}
      </div>
    </>
  );
}
