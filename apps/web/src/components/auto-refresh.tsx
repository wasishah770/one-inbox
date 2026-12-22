'use client';

import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

const FAST_MS = 2_500;
const SLOW_MS = 20_000;

/**
 * Loads the page again and again: quickly while the agent works on it, and slowly while a sender
 * may write at any time.
 */
export function AutoRefresh({ reading, waiting }: { reading: boolean; waiting: boolean }) {
  const every = reading ? FAST_MS : waiting ? SLOW_MS : null;
  const router = useRouter();
  useEffect(() => {
    if (every === null) return;
    const timer = setInterval(() => {
      if (!document.hidden) router.refresh();
    }, every);
    return () => clearInterval(timer);
  }, [every, router]);
  return null;
}
