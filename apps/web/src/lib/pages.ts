/** A page number to show, or a gap between two of them. */
export type PageStep = number | 'gap';

/** The first and last page, and the ones around the current page: 1 … 4 5 6 … 12. */
export function pageSteps(current: number, last: number): PageStep[] {
  const steps: PageStep[] = [];
  let previous = 0;
  for (let page = 1; page <= last; page++) {
    if (page !== 1 && page !== last && Math.abs(page - current) > 1) continue;
    // A gap of one page is as wide as that page itself, so show the page.
    if (page - previous === 2) steps.push(page - 1);
    else if (page - previous > 2) steps.push('gap');
    steps.push(page);
    previous = page;
  }
  return steps;
}

export function lastPage(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
