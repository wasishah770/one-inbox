import { departmentLabel } from '@one-inbox/shared';
import type { ReactNode } from 'react';
import { Header } from '@/components/header';
import { currentStaff } from '@/lib/api';

export default async function StaffLayout({ children }: Readonly<{ children: ReactNode }>) {
  const staff = await currentStaff();
  return (
    <div className="min-h-dvh bg-paper">
      <Header
        name={staff.fullName}
        admin={staff.role === 'ADMIN'}
        role={staff.department === null ? 'Admin' : departmentLabel(staff.department)}
      />
      <main className="mx-auto w-full max-w-[1120px] px-4 pb-24 sm:px-6">{children}</main>
    </div>
  );
}
