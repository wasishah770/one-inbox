'use client';

import type { Department, InboxOverview } from '@one-inbox/shared';
import { useEffect, useRef, useState } from 'react';
import type { DepartmentRow as Scene } from '@/scene/department-row';

/**
 * The scale model of these departments, side by side across the width of the parent element.
 * It is decoration: without 3D in the browser the space closes and the text around it remains.
 */
export function DepartmentStage({
  departments,
  waiting,
  selected,
  hovered = null,
  className,
}: {
  departments: readonly Department[];
  waiting: InboxOverview['waiting'];
  selected: Department | null;
  hovered?: Department | null;
  className: string;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const [scene, setScene] = useState<Scene | null>(null);
  const [flat, setFlat] = useState(false);
  // The scene is rebuilt only when the departments change, not whenever the page refreshes.
  const names = departments.join();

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
          names.split(',') as Department[],
          window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        );
        setScene(created);
      })
      .catch(() => setFlat(true));
    return () => {
      closed = true;
      created?.dispose();
    };
  }, [names]);

  useEffect(() => {
    scene?.update({ waiting, selected, hovered });
  }, [scene, waiting, selected, hovered]);

  return <div ref={stage} aria-hidden className={flat ? 'h-8' : className} />;
}
