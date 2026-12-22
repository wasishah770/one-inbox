'use client';

import { DEPARTMENT_CODES, type Department, type StaffView } from '@one-inbox/shared';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { SHORT_NAMES } from '@/lib/departments';
import { messageOf, send } from '@/lib/send';
import type { Town } from '@/scene/town';

interface Demo {
  readonly logins: readonly { readonly email: string; readonly label: string }[];
  readonly password: string;
}

export function LoginScreen({ demo }: { demo: Demo | null }) {
  const router = useRouter();
  const stage = useRef<HTMLDivElement>(null);
  const labels = useRef(new Map<Department, HTMLElement>());
  const town = useRef<Town | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<'waiting' | 'checking' | 'entering'>('waiting');

  useEffect(() => {
    const container = stage.current;
    if (container === null) return;
    let closed = false;
    // The form works at once; the model is loaded beside it.
    void import('@/scene/town')
      .then(({ createTown }) => {
        if (closed) return;
        town.current = createTown(container, {
          labels: labels.current,
          still: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
        });
      })
      .catch(() => {
        // No 3D in this browser. The page is complete without it.
      });
    return () => {
      closed = true;
      town.current?.dispose();
      town.current = null;
    };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setState('checking');
    setError(null);
    try {
      const staff = await send<StaffView>('POST', 'auth/login', { email, password });
      setState('entering');
      router.prefetch('/');
      await town.current?.flyTo(staff.department);
      router.replace('/');
      router.refresh();
    } catch (problem) {
      setError(messageOf(problem));
      setState('waiting');
    }
  }

  const entering = state === 'entering';
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <h1
        className={`absolute top-[3vh] left-[3.6vw] text-[min(22.2vw,35vh)] leading-[0.82] font-extrabold tracking-[-0.055em] whitespace-nowrap transition-opacity duration-500 max-lg:left-5 max-lg:text-[21.5vw] ${entering ? 'opacity-0' : ''}`}
      >
        One Inbox
      </h1>

      <div className="absolute inset-0 max-lg:bottom-auto max-lg:h-[62dvh]">
        <div ref={stage} aria-hidden className="absolute inset-0" />
        <div aria-hidden className="pointer-events-none absolute inset-0 max-sm:hidden">
          {DEPARTMENT_CODES.map((department) => (
            <span
              key={department}
              ref={(element) => {
                if (element === null) labels.current.delete(department);
                else labels.current.set(department, element);
              }}
              className="absolute top-0 left-0 opacity-0 transition-opacity duration-500"
            >
              <span className="absolute bottom-0 left-0 h-9 w-px bg-ink" />
              <span className="absolute bottom-9 left-0 border border-ink bg-card px-2 py-0.5 text-[13px] font-semibold whitespace-nowrap">
                {SHORT_NAMES[department]}
              </span>
            </span>
          ))}
        </div>
      </div>

      <div className="relative mx-auto flex min-h-dvh max-w-[1500px] items-end px-5 pt-[45dvh] pb-6 lg:px-[4vw] lg:pt-0 lg:pb-[6vh]">
        <form
          onSubmit={(event) => void submit(event)}
          className={`w-full rounded-[8px] bg-card p-6 shadow-high transition-all duration-700 sm:max-w-[400px] sm:p-8 ${entering ? 'translate-y-10 opacity-0' : ''}`}
        >
          <p className="text-[17px] leading-snug">
            Messages from staff, dealers and residents, sorted by department and drafted for you to
            confirm.
          </p>
          <label htmlFor="email" className="mt-6 block font-semibold">
            Email
          </label>
          <input
            id="email"
            type="email"
            autoComplete="username"
            required
            className="input mt-1.5"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <label htmlFor="password" className="mt-4 block font-semibold">
            Password
          </label>
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            className="input mt-1.5"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {error !== null && (
            <p role="alert" className="mt-4 font-medium text-alarm">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={state !== 'waiting'}
            className="block-button block-button-primary mt-6 w-full"
          >
            {state === 'waiting' ? 'Log in' : 'Opening the inbox'}
          </button>

          <p className="mt-6">
            Not staff?{' '}
            <Link href="/send" className="text-link font-medium">
              Chat with our office
            </Link>
          </p>
          <details className="mt-2">
            <summary className="text-link min-h-11 py-2 font-medium">
              No account, or forgot your password?
            </summary>
            <p className="mt-1">
              Ask your admin. They send you a link from the Team page, and you choose your own
              password with it.
            </p>
          </details>

          {demo !== null && (
            <div className="mt-3 border-t border-kerb pt-4">
              <label htmlFor="demo" className="block text-sm">
                On this computer you can use a sample account:
              </label>
              <select
                id="demo"
                className="input mt-2"
                value={demo.logins.some((login) => login.email === email) ? email : ''}
                onChange={(event) => {
                  setEmail(event.target.value);
                  setPassword(event.target.value === '' ? '' : demo.password);
                }}
              >
                <option value="">Choose a person</option>
                {demo.logins.map((login) => (
                  <option key={login.email} value={login.email}>
                    {login.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </form>
      </div>
    </main>
  );
}
