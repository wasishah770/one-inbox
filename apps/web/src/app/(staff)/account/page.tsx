import { departmentLabel } from '@one-inbox/shared';
import type { Metadata } from 'next';
import { ChangePassword } from '@/components/change-password';
import { currentStaff } from '@/lib/api';

export const metadata: Metadata = { title: 'Your account' };

export default async function AccountPage() {
  const staff = await currentStaff();
  return (
    <div className="max-w-[560px]">
      <h1 className="pt-4 text-[2.1rem] leading-tight font-extrabold tracking-[-0.035em]">
        Your account
      </h1>
      <dl className="mt-5 bg-card px-5 py-2 shadow-card sm:px-8">
        {[
          ['Name', staff.fullName],
          ['Email', staff.email],
          [
            'Works with',
            staff.department === null ? 'Everything (admin)' : departmentLabel(staff.department),
          ],
        ].map(([label, value]) => (
          <div key={label} className="border-b border-kerb py-3 last:border-b-0">
            <dt className="text-sm text-pencil">{label}</dt>
            <dd className="font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-pencil">An admin can change these on the Team page.</p>
      <ChangePassword />
    </div>
  );
}
