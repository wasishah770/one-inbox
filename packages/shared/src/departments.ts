import { z } from 'zod';

/**
 * The departments a message can be routed to. The codes are stable identifiers
 * stored in the database and used in AI outputs; labels are for display only.
 */
export const DEPARTMENT_CODES = [
  'SALES',
  'FINANCE',
  'RECOVERY',
  'CUSTOMER_SERVICE',
  'MARKETING_LEADS',
  'FILE_TRANSFER_POSSESSION',
] as const;

export const DepartmentSchema = z.enum(DEPARTMENT_CODES);

export type Department = z.infer<typeof DepartmentSchema>;

export const DEPARTMENT_LABELS: Readonly<Record<Department, string>> = {
  SALES: 'Sales',
  FINANCE: 'Finance',
  RECOVERY: 'Recovery',
  CUSTOMER_SERVICE: 'Customer Service and Complaints',
  MARKETING_LEADS: 'Marketing and Leads',
  FILE_TRANSFER_POSSESSION: 'File Transfer and Possession',
};

export function departmentLabel(department: Department): string {
  return DEPARTMENT_LABELS[department];
}
