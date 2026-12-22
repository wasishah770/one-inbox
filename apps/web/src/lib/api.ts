import type { StaffView } from '@one-inbox/shared';
import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { cache } from 'react';

/**
 * Reads from the API on the server, as the staff member who opened the page.
 * Without a valid login this redirects, so a page never renders without one.
 */
export async function readApi<T>(path: string): Promise<T> {
  // Read first: it tells Next.js that these pages depend on the visitor and cannot be prepared
  // during the build, where there is no API.
  const cookie = (await cookies()).toString();
  const origin = process.env.API_ORIGIN;
  if (origin === undefined || origin === '') throw new Error('API_ORIGIN is not set');

  const response = await fetch(`${origin}/v1/${path}`, {
    headers: { cookie },
    cache: 'no-store',
  });
  if (response.status === 401) redirect('/login');
  // 400 is an ID or filter in the address bar that cannot exist, 403 one of another department.
  if ([400, 403, 404].includes(response.status)) notFound();
  if (!response.ok) throw new Error(`The API answered ${response.status} for ${path}`);
  return (await response.json()) as T;
}

/** The logged-in staff member. Asked once per page, however many components need it. */
export const currentStaff = cache(() => readApi<StaffView>('auth/me'));
