import { z } from 'zod';

// Every list is read by page number, so that people can see how much there is and jump to a page.

export const PAGE_SIZE = 10;

export const pagingFields = {
  page: z.coerce.number().int().min(1).max(100_000).default(1),
  /** Rows per page. */
  limit: z.coerce.number().int().min(1).max(100).default(PAGE_SIZE),
};

export interface Page<Item> {
  readonly items: readonly Item[];
  /** Rows on all pages together. */
  readonly total: number;
}
