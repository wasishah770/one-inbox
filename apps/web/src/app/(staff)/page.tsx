import {
  departmentLabel,
  DepartmentSchema,
  departmentScope,
  ListMessagesSchema,
  STAGES,
  type InboxOverview,
  type MessagePage,
} from '@one-inbox/shared';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/auto-refresh';
import { DepartmentRow } from '@/components/department-row';
import { DepartmentStage } from '@/components/department-stage';
import { MessageTable } from '@/components/message-table';
import { NewMessage } from '@/components/new-message';
import { ReadButton } from '@/components/read-button';
import { SearchForm } from '@/components/search-form';
import { currentStaff, readApi } from '@/lib/api';
import { STAGE_TEXT } from '@/lib/format';
import { queryOf } from '@/lib/query';

export const metadata: Metadata = { title: 'Inbox' };

export default async function InboxPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const parsed = ListMessagesSchema.safeParse(await searchParams);
  if (!parsed.success) notFound();
  const { department, q, cursor } = parsed.data;

  const [staff, { stages, waiting }] = await Promise.all([
    currentStaff(),
    readApi<InboxOverview>(`overview${queryOf({ department })}`),
  ]);
  const own = departmentScope(staff);
  // A search looks everywhere. Otherwise the inbox opens where there is something to do.
  const firstWithWork = (['TO_CHECK', 'TO_READ', 'DONE'] as const).find((code) => stages[code] > 0);
  const stage = q === undefined ? (parsed.data.stage ?? firstWithWork ?? 'TO_CHECK') : undefined;
  const page = await readApi<MessagePage>(`messages${queryOf({ stage, department, q, cursor })}`);

  const isReading = (item: MessagePage['items'][number]) =>
    item.queued || item.status === 'PROCESSING';
  const unread = page.items.filter((item) => item.status === 'RECEIVED' && !item.queued);
  const total = stages.TO_CHECK;
  const place = department === undefined ? 'your decision' : departmentLabel(department);

  return (
    <>
      <AutoRefresh active={page.items.some(isReading)} />
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-4 pt-4">
        <div>
          <h1 className="text-[2.1rem] leading-tight font-extrabold tracking-[-0.035em]">
            {total === 0
              ? `Nothing waits for ${place}`
              : `${total} ${total === 1 ? 'message waits' : 'messages wait'} for ${place}`}
          </h1>
          <p className="text-pencil">
            {own === null
              ? 'You see all six departments. Choose one to see only its messages.'
              : `You see the messages for ${departmentLabel(own)}.`}
          </p>
        </div>
        <NewMessage />
      </div>

      {own === null ? (
        <DepartmentRow
          waiting={waiting}
          selected={department ?? null}
          links={Object.fromEntries(
            DepartmentSchema.options.map((code) => [
              code,
              // New messages have no department yet, so choosing one leads to the drafts.
              `/${queryOf({
                stage: stage === 'TO_READ' ? 'TO_CHECK' : stage,
                department: code === department ? undefined : code,
                q,
              })}`,
            ]),
          )}
        />
      ) : (
        <div
          aria-hidden
          className="pointer-events-none -mt-24 mr-52 flex justify-end max-lg:hidden"
        >
          <div className="w-[190px]">
            <DepartmentStage
              departments={[own]}
              waiting={waiting}
              selected={null}
              className="-mx-10 h-[150px]"
            />
          </div>
        </div>
      )}

      <nav
        aria-label="Steps"
        className={`grid grid-cols-3 gap-1.5 ${own === null ? 'mt-7' : 'mt-6 lg:-mt-2'}`}
      >
        {STAGES.map((code, index) => {
          const current = code === stage;
          return (
            <Link
              key={code}
              href={`/${queryOf({ stage: code, department: code === 'TO_READ' ? undefined : department })}`}
              aria-current={current ? 'true' : undefined}
              className={`flex items-center gap-4 rounded-t-[4px] px-3 pt-3 pb-3.5 sm:px-5 ${current ? 'bg-card shadow-[0_-4px_10px_-6px_rgb(28_27_24/0.3)]' : 'bg-[#cbcac2] hover:bg-[#e6e5df]'}`}
            >
              <span
                className={`grid size-9 flex-none place-items-center border-2 border-ink text-lg font-extrabold max-sm:hidden ${current ? 'bg-marker' : ''}`}
              >
                {index + 1}
              </span>
              <span className="min-w-0">
                <span className="block leading-tight font-bold sm:text-lg">
                  {STAGE_TEXT[code].name}{' '}
                  <span className="font-medium tabular-nums">({stages[code]})</span>
                </span>
                <span className="block text-sm text-pencil max-md:hidden">
                  {STAGE_TEXT[code].hint}
                </span>
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="bg-card shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-4 px-4 pt-5 pb-3">
          <SearchForm
            action="/"
            label="Search all messages"
            placeholder="Name, phone, plot or words"
            q={q}
          >
            {department !== undefined && (
              <input type="hidden" name="department" value={department} />
            )}
          </SearchForm>
          {q !== undefined && (
            <p>
              Results for <strong>{q}</strong> in all steps.{' '}
              <Link href={`/${queryOf({ department })}`} className="text-link">
                Clear the search
              </Link>
            </p>
          )}
          {stage === 'TO_READ' && unread.length > 1 && (
            <div className="pb-1">
              <ReadButton
                messageIds={unread.map(({ id }) => id)}
                label={`Have the AI read all ${unread.length}`}
              />
            </div>
          )}
        </div>
        {page.items.length === 0 ? (
          <p className="border-t border-kerb px-5 py-14 text-lg">
            {stage === undefined ? 'No message matches this search.' : STAGE_TEXT[stage].empty}
          </p>
        ) : (
          <MessageTable messages={page.items} showDepartments={own === null} />
        )}
      </div>

      <div className="mt-5 flex gap-6 font-semibold">
        {cursor !== undefined && (
          <Link href={`/${queryOf({ stage, department, q })}`} className="text-link py-2">
            Back to the newest
          </Link>
        )}
        {page.nextCursor !== null && (
          <Link
            href={`/${queryOf({ stage, department, q, cursor: page.nextCursor })}`}
            className="text-link py-2"
          >
            Older messages
          </Link>
        )}
      </div>
    </>
  );
}
