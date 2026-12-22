import {
  departmentScope,
  ListMessagesSchema,
  RECORD_TYPE_LABELS,
  type InboxOverview,
  type MessagePage,
  type MessageSummary,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/auto-refresh';
import { List, ListRow, RowTitle } from '@/components/list';
import { NewMessage } from '@/components/new-message';
import { ReadButton } from '@/components/read-button';
import { Tag } from '@/components/tag';
import { SearchNote, Toolbar } from '@/components/toolbar';
import { currentStaff, readApi } from '@/lib/api';
import { SHORT_NAMES } from '@/lib/departments';
import { senderLabel, shortTime } from '@/lib/format';
import { queryOf } from '@/lib/query';

export const metadata: Metadata = { title: 'Inbox' };

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const raw = await searchParams;
  // "All departments" in the filter sends an empty value.
  const parsed = ListMessagesSchema.safeParse({ ...raw, department: raw.department || undefined });
  if (!parsed.success) notFound();
  const { department, q, cursor } = parsed.data;
  // A search looks everywhere.
  const stage = q === undefined ? (parsed.data.stage ?? 'TO_DO') : undefined;

  const [staff, { stages }, page] = await Promise.all([
    currentStaff(),
    readApi<InboxOverview>(`overview${queryOf({ department })}`),
    readApi<MessagePage>(`messages${queryOf({ stage, department, q, cursor })}`),
  ]);
  const admin = departmentScope(staff) === null;
  const unread = page.items.filter((item) => item.status === 'RECEIVED' && !item.queued);

  return (
    <>
      <AutoRefresh active={page.items.some(isReading)} />
      <div className="flex items-center justify-between gap-6 pt-4">
        <h1 className="page-title">Inbox</h1>
        <NewMessage />
      </div>
      <Toolbar
        path="/"
        param="stage"
        tabs={[
          { code: 'TO_DO', label: 'To do', count: stages.TO_DO },
          { code: 'DONE', label: 'Done' },
        ]}
        current={stage}
        department={department}
        chooseDepartment={admin}
        q={q}
      />
      {q !== undefined && <SearchNote q={q} clear={`/${queryOf({ department })}`} />}
      {stage === 'TO_DO' && unread.length > 0 && (
        <div className="mb-4">
          <ReadButton
            messageIds={unread.map(({ id }) => id)}
            label={`Read ${unread.length} new ${unread.length === 1 ? 'message' : 'messages'} with AI`}
          />
        </div>
      )}

      <List
        empty={
          stage === undefined
            ? 'No message matches this search.'
            : stage === 'TO_DO'
              ? 'All done. New messages appear here.'
              : 'Nothing is finished yet.'
        }
      >
        {page.items.map((message) => (
          <MessageRow key={message.id} message={message} admin={admin} />
        ))}
      </List>

      <div className="mt-5 flex gap-6 font-semibold">
        {cursor !== undefined && (
          <Link href={`/${queryOf({ stage, department, q })}`} className="text-link py-2">
            Newest
          </Link>
        )}
        {page.nextCursor !== null && (
          <Link
            href={`/${queryOf({ stage, department, q, cursor: page.nextCursor })}`}
            className="text-link py-2"
          >
            Older
          </Link>
        )}
      </div>
    </>
  );
}

function isReading({ queued, status }: MessageSummary): boolean {
  return queued || status === 'PROCESSING';
}

function MessageRow({ message, admin }: { message: MessageSummary; admin: boolean }) {
  const { drafts, attachmentCount } = message;
  const files = `${attachmentCount} ${attachmentCount === 1 ? 'file' : 'files'}`;
  return (
    <ListRow
      href={`/messages/${message.id}`}
      lead={senderLabel(message)}
      title={
        drafts.length === 0 ? (
          <span dir="auto" className="line-clamp-2 text-left">
            {message.preview === '' ? `Voice note or photo (${files})` : message.preview}
          </span>
        ) : (
          drafts.map(({ id, recordType, plotCode, department }) => (
            <span key={id} className="block">
              <RowTitle
                kind={RECORD_TYPE_LABELS[recordType]}
                details={[
                  ...(plotCode === null ? [] : [plotCode]),
                  ...(admin ? [SHORT_NAMES[department]] : []),
                ]}
              />
            </span>
          ))
        )
      }
      {...(drafts.length === 1 && drafts[0] !== undefined ? { text: drafts[0].summary } : {})}
      tag={
        <Tag
          state={isReading(message) ? 'PROCESSING' : message.status}
          text={message.status === 'COMPLETED' ? outcome(message) : undefined}
        />
      }
      time={shortTime(message.receivedAt, new Date())}
    />
  );
}

function outcome({ drafts }: MessageSummary): string {
  const approved = drafts.filter(({ status }) => status === 'APPROVED').length;
  if (drafts.length === 0) return 'No record needed';
  if (approved === 0) return 'Rejected';
  return approved === drafts.length ? 'Approved' : 'Partly approved';
}
