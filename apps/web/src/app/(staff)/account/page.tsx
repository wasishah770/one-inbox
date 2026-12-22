import { departmentLabel } from '@one-inbox/shared';
import type { Metadata } from 'next';
import { ChangePassword } from '@/components/change-password';
import { currentStaff } from '@/lib/api';

export const metadata: Metadata = { title: 'Your account' };

export default async function AccountPage() {
  const staff = await currentStaff();
  return (
    <div className="max-w-[560px]">
      <h1 className="page-title pt-4">Your account</h1>
      <dl className="sheet mt-5 px-5 py-1 sm:px-7">
        {[
          ['Name', staff.fullName],
          ['Email', staff.email],
          [
            'Works with',
            staff.department === null ? 'Everything (admin)' : departmentLabel(staff.department),
          ],
        ].map(([label, value]) => (
          <div key={label} className="border-b border-line py-3 last:border-b-0">
            <dt className="text-sm text-pencil">{label}</dt>
            <dd className="font-semibold break-words">{value}</dd>
          </div>
        ))}
      </dl>
      <ChangePassword />
    </div>
  );
}
