'use client';

import { DEPARTMENT_CODES, departmentLabel, type Department } from '@one-inbox/shared';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { SHORT_NAMES } from '@/lib/departments';
import type { DepartmentRow as Scene } from '@/scene/department-row';

/** The department filter: ordinary links, with the scale model standing above them. */
export function DepartmentRow({
  waiting,
  selected,
  links,
}: {
  waiting: Readonly<Record<Department, number>>;
  selected: Department | null;
  links: Readonly<Record<string, string>>;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [flat, setFlat] = useState(false);
  const [hovered, setHovered] = useState<Department | null>(null);

  useEffect(() => {
    const container = stage.current;
    if (container === null) return;
    let closed = false;
    let created: Scene | null = null;
    void import('@/scene/department-row')
      .then(({ createDepartmentRow }) => {
        if (closed) return;
        created = createDepartmentRow(
          container,
          window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        );
        setScene(created);
      })
      .catch(() => {
        // No 3D in this browser. The links still work, without an empty space above them.
        setFlat(true);
      });
    return () => {
      closed = true;
      created?.dispose();
    };
  }, []);

  useEffect(() => {
    scene?.update({ waiting, selected, hovered });
  }, [scene, waiting, selected, hovered]);

  return (
    <nav
      aria-label="Filter by department"
      className="-mx-4 overflow-x-auto sm:mx-0 lg:overflow-visible"
    >
      <div className="relative min-w-[780px]">
        <div
          ref={stage}
          aria-hidden
          className={flat ? 'h-8' : 'h-[clamp(170px,21vw,270px)] lg:-mx-6'}
        />
        <ul className="grid grid-cols-6">
          {DEPARTMENT_CODES.map((department) => {
            const count = waiting[department];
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
