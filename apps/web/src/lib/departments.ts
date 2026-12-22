import type { Department } from '@one-inbox/shared';

/** Short names for places where the full department name does not fit. */
export const SHORT_NAMES: Readonly<Record<Department, string>> = {
  SALES: 'Sales',
  FINANCE: 'Finance',
  RECOVERY: 'Recovery',
  CUSTOMER_SERVICE: 'Customer service',
  MARKETING_LEADS: 'Marketing',
  FILE_TRANSFER_POSSESSION: 'File transfer',
};
