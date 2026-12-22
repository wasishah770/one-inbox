'use client';

import {
  DEPARTMENT_CODES,
  departmentLabel,
  type Department,
  type InboxOverview,
} from '@one-inbox/shared';
import Link from 'next/link';
import { useState } from 'react';
import { SHORT_NAMES } from '@/lib/departments';
import { DepartmentStage } from './department-stage';

/** The department filter for admins: ordinary links, with the scale model standing above them. */
export function DepartmentRow({
  waiting,
  selected,
  links,
}: {
  waiting: InboxOverview['waiting'];
  selected: Department | null;
  links: Readonly<Record<string, string>>;
}) {
  const [hovered, setHovered] = useState<Department | null>(null);

  return (
    <nav
      aria-label="Filter by department"
      className="-mx-4 overflow-x-auto sm:mx-0 lg:overflow-visible"
    >
      <div className="relative min-w-[780px]">
        <DepartmentStage
          departments={DEPARTMENT_CODES}
          waiting={waiting}
          selected={selected}
          hovered={hovered}
          className="h-[clamp(170px,21vw,270px)] lg:-mx-6"
        />
        <ul className="grid grid-cols-6">
          {DEPARTMENT_CODES.map((department) => {
            const count = waiting[department] ?? 0;
            const current = department === selected;
            return (
              <li key={department}>
                <Link
                  href={links[department] ?? '/'}
                  scroll={false}
                  title={departmentLabel(department)}
                  aria-current={current ? 'true' : undefined}
                  onPointerEnter={() => setHovered(department)}
                  onPointerLeave={() => setHovered(null)}
                  onFocus={() => setHovered(department)}
                  onBlur={() => setHovered(null)}
                  // The link covers the building above it as well.
                  className="block text-center before:absolute before:top-0 before:h-full before:w-1/6 before:-translate-x-1/2 before:content-['']"
                >
                  <span className={`inline-block px-1.5 font-bold ${current ? 'bg-marker' : ''}`}>
                    {SHORT_NAMES[department]}
                  </span>
                  <span className="block text-sm text-pencil">
                    {count === 0 ? 'nothing waiting' : `${count} waiting`}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </nav>
  );
}
