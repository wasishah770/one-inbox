import { PAGE_SIZE, type TeamMember } from '@one-inbox/shared';
import type { Metadata } from 'next';
import { Pager } from '@/components/pager';
import { TeamTable } from '@/components/team-table';
import { currentStaff, readApi } from '@/lib/api';
import { lastPage } from '@/lib/pages';
import { queryOf } from '@/lib/query';

export const metadata: Metadata = { title: 'Team' };

export default async function TeamPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const [{ page: asked }, members, staff] = await Promise.all([
    searchParams,
    readApi<TeamMember[]>('staff'),
    currentStaff(),
  ]);
  // A team is small, so the API sends all of it and only this page is divided.
  const wanted = /^[1-9]\d{0,5}$/.test(String(asked)) ? Number(asked) : 1;
  const page = Math.min(wanted, lastPage(members.length, PAGE_SIZE));
  return (
    <TeamTable
      members={members.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE)}
      ownId={staff.id}
      footer={
        <Pager
          page={page}
          pageSize={PAGE_SIZE}
          total={members.length}
          href={(number) => `/team${queryOf({ page: number === 1 ? undefined : number })}`}
        />
      }
    />
  );
}
