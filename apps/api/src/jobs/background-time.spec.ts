import { afterEach, describe, expect, it, vi } from 'vitest';
import { UnlimitedTime, VercelTime } from './background-time.js';

// Where Vercel puts the current request, and where its own package looks for it.
const REQUEST = Symbol.for('@vercel/request-context');
const store = globalThis as Record<symbol, unknown>;

afterEach(() => {
  Reflect.deleteProperty(store, REQUEST);
});

describe('VercelTime', () => {
  it('ties work to the current request and knows when its time is over', () => {
    const waitUntil = vi.fn();
    const deadline = new Date(Date.now() + 60_000);
    store[REQUEST] = { get: () => ({ waitUntil, getDeadline: () => deadline, deadline }) };
    const work = Promise.resolve();
    const time = new VercelTime();
    time.keepAlive(work);
    expect(waitUntil).toHaveBeenCalledWith(work);
    expect(time.left()).toBeGreaterThan(59_000);
    expect(time.left()).toBeLessThanOrEqual(60_000);
  });

  it('does not fail outside a request', () => {
    const time = new VercelTime();
    expect(() => {
      time.keepAlive(Promise.resolve());
    }).not.toThrow();
    expect(time.left()).toBe(Number.POSITIVE_INFINITY);
  });
});

it('has no limit on a normal computer', () => {
  expect(new UnlimitedTime().left()).toBe(Number.POSITIVE_INFINITY);
});
