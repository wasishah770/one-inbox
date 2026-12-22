import {
  departmentScope,
  departmentLabel,
  DEPARTMENT_CODES,
  ListMessagesSchema,
  RECORD_TYPE_LABELS,
  type DraftSummary,
  type InboxOverview,
  type MessagePage,
  type MessageSummary,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { AutoRefresh } from '@/components/auto-refresh';
import { DepartmentRow } from '@/components/department-row';
import { DepartmentStage } from '@/components/department-stage';
import { NewMessage } from '@/components/new-message';
import { Pager } from '@/components/pager';
import { ReadButton } from '@/components/read-button';
import { RowLink, Table, type Column } from '@/components/table';
import { Tag } from '@/components/tag';
import { SearchNote, Toolbar } from '@/components/toolbar';
import { currentStaff, readApi } from '@/lib/api';
import { SHORT_NAMES } from '@/lib/departments';
import { CHANNEL_LABELS, formatTime, senderLabel, shortTime } from '@/lib/format';
import { lastPage } from '@/lib/pages';
import { queryOf } from '@/lib/query';
import { isReading } from '@/lib/reading';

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
  const { department, q, page, limit } = parsed.data;
  // A search looks everywhere.
  const stage = q === undefined ? (parsed.data.stage ?? 'TO_DO') : undefined;

  const [staff, { stages, waiting, aiPausedUntil }, { items, total }] = await Promise.all([
    currentStaff(),
    readApi<InboxOverview>(`overview${queryOf({ department })}`),
    readApi<MessagePage>(`messages${queryOf({ stage, department, q, page, limit })}`),
  ]);
  const pageHref = (number: number) =>
    `/${queryOf({ stage, department, q, page: number === 1 ? undefined : number })}`;
  // The last row of the last page was finished in the meantime.
  if (items.length === 0 && page > 1) redirect(pageHref(lastPage(total, limit)));
  const own = departmentScope(staff);
  const unread = items.filter((item) => item.status === 'RECEIVED' && !item.queued);

  return (
    <>
      <AutoRefresh reading={items.some(isReading)} waiting />
      <div className="flex items-center justify-between gap-6 pt-4">
        <h1 className="page-title">Inbox</h1>
        {own !== null && (
          <div aria-hidden className="mr-auto w-[150px] max-sm:hidden">
            <DepartmentStage
              departments={[own]}
              waiting={waiting}
              selected={null}
              className="-mx-6 h-[120px]"
            />
          </div>
        )}
        <NewMessage />
      </div>
      {own === null && (
        <DepartmentRow
          waiting={waiting}
          selected={department ?? null}
          links={Object.fromEntries(
            DEPARTMENT_CODES.map((code) => [
              code,
              `/${queryOf({ stage, q, department: code === department ? undefined : code })}`,
            ]),
          )}
        />
      )}
      {own === null && department !== undefined && (
        <p className="mt-4">
          Only <strong>{departmentLabel(department)}</strong>.{' '}
          <Link href={`/${queryOf({ stage, q })}`} className="text-link">
            Show all departments
          </Link>
        </p>
      )}
      <Toolbar
        path="/"
        param="stage"
        tabs={[
          { code: 'TO_DO', label: 'To do', count: stages.TO_DO },
          { code: 'DONE', label: 'Done' },
        ]}
        current={stage}
        department={department}
        q={q}
      />
      {q !== undefined && <SearchNote q={q} clear={`/${queryOf({ department })}`} />}
      {aiPausedUntil !== null && (
        <p role="status" className="mb-4 rounded-[6px] bg-marker/25 px-4 py-3">
          <strong>The free AI requests are used up for now.</strong> New messages are saved and wait
          here. The AI goes on reading after {formatTime(aiPausedUntil)}. Everything else works, and
          you can fill in records by hand.
        </p>
      )}
      {stage === 'TO_DO' && unread.length > 0 && aiPausedUntil === null && (
        <div className="mb-4">
          <ReadButton
            messageIds={unread.map(({ id }) => id)}
            label={`Read ${unread.length} new ${unread.length === 1 ? 'message' : 'messages'} with AI`}
          />
        </div>
      )}

      <Table
        label="Messages"
        columns={own === null ? COLUMNS : COLUMNS.filter(({ label }) => label !== 'Department')}
        empty={
          stage === undefined
            ? 'No message matches this search.'
            : stage === 'TO_DO'
              ? 'All done. New messages appear here.'
              : 'Nothing is finished yet.'
        }
        footer={<Pager page={page} pageSize={limit} total={total} href={pageHref} />}
      >
        {items.map((message) => (
          <MessageRow key={message.id} message={message} showDepartment={own === null} />
        ))}
      </Table>
    </>
  );
}

const COLUMNS: readonly Column[] = [
  { label: 'From', className: 'w-[30%] md:w-[170px]' },
  { label: 'Message' },
  { label: 'Plot', className: 'max-md:hidden w-[90px]' },
  { label: 'Department', className: 'max-lg:hidden w-[150px]' },
  { label: 'Status', className: 'w-[124px] md:w-[150px]' },
  { label: 'Received', className: 'max-md:hidden w-[95px]' },
];

function MessageRow({
  message,
  showDepartment,
}: {
  message: MessageSummary;
  showDepartment: boolean;
}) {
  const { drafts, attachmentCount } = message;
  const files = `${attachmentCount} ${attachmentCount === 1 ? 'file' : 'files'}`;
  // A message can hold several records. Their kinds, plots and departments stand line by line.
  const lines = (value: (draft: DraftSummary) => string) =>
    drafts.map((draft) => (
      <span key={draft.id} className="block whitespace-nowrap">
        {value(draft)}
      </span>
    ));
  return (
    <tr>
      <td>
        <span className="block font-semibold break-words">{senderLabel(message)}</span>
        <span className="block text-sm text-pencil">{CHANNEL_LABELS[message.channel]}</span>
      </td>
      <td>
        <RowLink href={`/messages/${message.id}`}>
          {drafts.length === 0 ? (
            <span dir="auto" className="line-clamp-2 text-left">
              {message.preview === '' ? `Voice note or photo (${files})` : message.preview}
            </span>
          ) : (
            drafts.map(({ id, recordType, plotCode }) => (
              <span key={id} className="block font-semibold md:truncate">
                {RECORD_TYPE_LABELS[recordType]}
                {plotCode !== null && (
                  <span className="whitespace-nowrap md:hidden"> {plotCode}</span>
                )}
              </span>
            ))
          )}
        </RowLink>
        {drafts.length === 1 && drafts[0] !== undefined && (
          <span className="line-clamp-2 text-pencil md:line-clamp-1">{drafts[0].summary}</span>
        )}
      </td>
      <td className="max-md:hidden">{lines(({ plotCode }) => plotCode ?? '–')}</td>
      {showDepartment && (
        <td className="max-lg:hidden">{lines(({ department }) => SHORT_NAMES[department])}</td>
      )}
      <td>
        <Tag
          state={isReading(message) ? 'PROCESSING' : message.status}
          text={
            message.pausedUntil !== null
              ? 'Waits for the AI'
              : message.status === 'COMPLETED'
                ? outcome(message)
                : undefined
          }
        />
      </td>
      <td className="whitespace-nowrap text-pencil max-md:hidden">
        {shortTime(message.receivedAt, new Date())}
      </td>
    </tr>
  );
}

function outcome({ drafts }: MessageSummary): string {
  const approved = drafts.filter(({ status }) => status === 'APPROVED').length;
  if (drafts.length === 0) return 'No record needed';
  if (approved === 0) return 'Rejected';
  return approved === drafts.length ? 'Approved' : 'Partly approved';
}
