import { ForbiddenException } from '@nestjs/common';
import {
  departmentScope,
  STAGE_STATUSES,
  type Department,
  type DraftView,
  type MessageStatus,
  type Stage,
  type StaffView,
} from '@one-inbox/shared';
import type { Prisma } from '../generated/prisma/client.js';

// Who sees what. Admins see everything. Other staff see their own department's drafts and
// records, and the messages behind them. A message without drafts belongs to no department yet,
// so everyone sees it; otherwise nobody would have it read.

export function visibleMessages(staff: StaffView): Prisma.MessageWhereInput {
  const department = departmentScope(staff);
  if (department === null) return {};
  return { OR: [{ drafts: { some: { department } } }, { drafts: { none: {} } }] };
}

export function visibleDrafts(staff: StaffView): Prisma.DraftWhereInput {
  const department = departmentScope(staff);
  return department === null ? {} : { department };
}

/** The department to filter by. Asking for someone else's department is refused. */
export function requestedDepartment(
  staff: StaffView,
  requested: Department | undefined,
): Department | undefined {
  const own = departmentScope(staff);
  if (own !== null && requested !== undefined && requested !== own) {
    throw new ForbiddenException('This belongs to another department');
  }
  return requested;
}

/** The status of a message that has these drafts. */
export function statusOfDrafts(
  drafts: readonly { readonly status: DraftView['status'] }[],
): MessageStatus {
  if (drafts.some(({ status }) => status === 'NEEDS_INFO')) return 'NEEDS_INFO';
  if (drafts.some(({ status }) => status === 'PENDING_REVIEW')) return 'AWAITING_REVIEW';
  return 'COMPLETED';
}

/**
 * The status as this staff member sees it. One message can be done for Finance while Customer
 * Service still has to decide its part.
 */
export function statusFor(
  staff: StaffView,
  message: {
    readonly status: MessageStatus;
    readonly drafts: readonly { readonly status: DraftView['status'] }[];
  },
): MessageStatus {
  return departmentScope(staff) === null || message.drafts.length === 0
    ? message.status
    : statusOfDrafts(message.drafts);
}

/** Finds the messages in a step, judged by one department's drafts, or by all when it is null. */
export function messagesInStage(
  department: Department | null,
  stage: Stage,
): Prisma.MessageWhereInput {
  return { OR: STAGE_STATUSES[stage].map((status) => messagesWithStatus(department, status)) };
}

/** Finds the messages for which statusFor gives this status. */
function messagesWithStatus(
  department: Department | null,
  status: MessageStatus,
): Prisma.MessageWhereInput {
  if (department === null) return { status };
  const own = (...statuses: DraftView['status'][]) => ({ department, status: { in: statuses } });
  switch (status) {
    case 'NEEDS_INFO':
      return { drafts: { some: own('NEEDS_INFO') } };
    case 'AWAITING_REVIEW':
      return { drafts: { some: own('PENDING_REVIEW'), none: own('NEEDS_INFO') } };
    case 'COMPLETED':
      return {
        OR: [
          { drafts: { some: { department }, none: own('NEEDS_INFO', 'PENDING_REVIEW') } },
          // Closed without a record.
          { status, drafts: { none: {} } },
        ],
      };
    default:
      return { status, drafts: { none: {} } };
  }
}
