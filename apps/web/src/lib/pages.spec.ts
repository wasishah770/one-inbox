import { describe, expect, it } from 'vitest';
import { lastPage, pageSteps } from './pages';

describe('pageSteps', () => {
  it.each([
    [1, 1, [1]],
    [1, 3, [1, 2, 3]],
    [1, 9, [1, 2, 'gap', 9]],
    [3, 9, [1, 2, 3, 4, 'gap', 9]],
    [4, 9, [1, 2, 3, 4, 5, 'gap', 9]],
    [5, 9, [1, 'gap', 4, 5, 6, 'gap', 9]],
    [9, 9, [1, 'gap', 8, 9]],
  ])('page %i of %i', (current, last, steps) => {
    expect(pageSteps(current, last)).toEqual(steps);
  });
});

it('lastPage counts a page that is not full, and never says there are none', () => {
  expect([0, 1, 10, 11, 20].map((total) => lastPage(total, 10))).toEqual([1, 1, 1, 2, 2]);
});
