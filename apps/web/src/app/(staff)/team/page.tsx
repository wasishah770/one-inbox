import type { TeamMember } from '@one-inbox/shared';
import type { Metadata } from 'next';
import { TeamTable } from '@/components/team-table';
import { currentStaff, readApi } from '@/lib/api';

export const metadata: Metadata = { title: 'Team' };

export default async function TeamPage() {
  const [members, staff] = await Promise.all([readApi<TeamMember[]>('staff'), currentStaff()]);
  return <TeamTable members={members} ownId={staff.id} />;
}
