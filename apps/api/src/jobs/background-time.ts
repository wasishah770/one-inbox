import { getDeadline, waitUntil } from '@vercel/functions';

/** How long the app may go on working after it has answered a request. */
export abstract class BackgroundTime {
  /** Asks the host not to put the app to sleep before this work is done. */
  abstract keepAlive(work: Promise<unknown>): void;
  /** Milliseconds until the host stops the current work. */
  abstract left(): number;
}

/** On a normal computer the app simply keeps running. */
export class UnlimitedTime extends BackgroundTime {
  keepAlive(): void {
    // Nothing puts the app to sleep.
  }

  left(): number {
    return Number.POSITIVE_INFINITY;
  }
}

/**
 * On Vercel, work belongs to the request that started it and ends with that request's time, five
 * minutes on the free plan. Vercel finds the request by itself, also from timers it started.
 */
export class VercelTime extends BackgroundTime {
  keepAlive(work: Promise<unknown>): void {
    waitUntil(work);
  }

  left(): number {
    const deadline = getDeadline();
    return deadline === undefined ? Number.POSITIVE_INFINITY : deadline.getTime() - Date.now();
  }
}
