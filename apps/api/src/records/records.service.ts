import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import {
  departmentScope,
  normalizePlotCode,
  parseRecordReference,
  RECORD_PAYLOAD_SCHEMAS,
  RECORD_STATUSES,
  recordReference,
  type CloseRecord,
  type Department,
  type ListRecords,
  type Proposal,
  type RecordDetail,
  type RecordPage,
  type RecordView,
  type StaffView,
} from '@one-inbox/shared';
import { auditStaff } from '../audit/audit.js';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';
import { requestedDepartment } from '../inbox/visibility.js';

const INCLUDE = { approvedBy: true, closedBy: true, plot: true } as const;
type RecordRow = Prisma.DepartmentRecordGetPayload<{ include: typeof INCLUDE }>;

/** The official registers. Records are created by approving drafts, and only closed here. */
@Injectable()
export class RecordsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    staff: StaffView,
    { department: requested, status, q, limit, cursor }: ListRecords,
  ): Promise<RecordPage> {
    const department = requestedDepartment(staff, requested) ?? departmentScope(staff);
    const where: Prisma.DepartmentRecordWhereInput = {
      AND: [department === null ? {} : { department }, q === undefined ? {} : matching(q)],
    };
    const [groups, rows] = await Promise.all([
      this.prisma.departmentRecord.groupBy({ by: ['status'], where, _count: true }),
      this.prisma.departmentRecord.findMany({
        where: { ...where, ...(status === undefined ? {} : { status }) },
        orderBy: { serial: 'desc' },
        take: limit + 1,
        ...(cursor === undefined ? {} : { cursor: { id: cursor }, skip: 1 }),
        include: INCLUDE,
      }),
    ]);
    const counts = Object.fromEntries(
      RECORD_STATUSES.map((code) => [
        code,
        groups.find((group) => group.status === code)?._count ?? 0,
      ]),
    ) as Record<(typeof RECORD_STATUSES)[number], number>;
    const items = rows.slice(0, limit).map(toView);
    return { counts, items, nextCursor: rows.length > limit ? (items.at(-1)?.id ?? null) : null };
  }

  async get(staff: StaffView, id: string): Promise<RecordDetail> {
    const row = await this.prisma.departmentRecord.findFirst({
      where: visibleRecord(staff, id),
      include: INCLUDE,
    });
    if (row === null) throw new NotFoundException('Record not found');
    return {
      ...toView(row),
      payload: readPayload(row),
      closedBy: row.closedBy?.fullName ?? null,
      closedAt: row.closedAt?.toISOString() ?? null,
      closeNote: row.closeNote,
    };
  }

  /** Marks a record as done, or cancels it. Cancelling a booking frees its plot again. */
  async close(staff: StaffView, id: string, { outcome, note }: CloseRecord): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      // The condition lets only one of two people close the same record.
      const closed = await tx.departmentRecord.updateManyAndReturn({
        where: { ...visibleRecord(staff, id), status: 'OPEN' },
        data: {
          status: outcome,
          closedById: staff.id,
          closedAt: new Date(),
          closeNote: note === '' ? null : note,
        },
      });
      const record = closed[0];
      if (record === undefined) throw await this.notOpen(staff, id);
      if (outcome === 'CANCELLED' && record.recordType === 'PLOT_BOOKING' && record.plotId) {
        // A plot that was sold in the meantime stays sold.
        await tx.plot.updateMany({
          where: { id: record.plotId, status: 'BOOKED' },
          data: { status: 'AVAILABLE' },
        });
      }
      const action = outcome === 'DONE' ? 'record.done' : 'record.cancelled';
      await auditStaff(tx, staff, action, { type: 'record', id }, { note });
    });
  }

  /** Puts a record that was marked as done back to work. */
  async reopen(staff: StaffView, id: string): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.departmentRecord.updateMany({
        where: { ...visibleRecord(staff, id), status: 'DONE' },
        data: { status: 'OPEN', closedById: null, closedAt: null, closeNote: null },
      });
      if (count === 0) {
        await this.get(staff, id);
        throw new UnprocessableEntityException('Only a record that is done can be opened again');
      }
      await auditStaff(tx, staff, 'record.reopened', { type: 'record', id });
    });
  }

  private async notOpen(staff: StaffView, id: string): Promise<Error> {
    const { status } = await this.get(staff, id);
    return new ConflictException(
      status === 'DONE' ? 'This record is already done' : 'This record was already cancelled',
    );
  }
}

function visibleRecord(staff: StaffView, id: string) {
  const department: Department | null = departmentScope(staff);
  return department === null ? { id } : { id, department };
}

function matching(q: string): Prisma.DepartmentRecordWhereInput {
  const reference = parseRecordReference(q);
  if (reference !== null) return reference;
  const contains = { contains: q, mode: 'insensitive' } as const;
  return {
    OR: [
      { summary: contains },
      { plot: { code: normalizePlotCode(q) ?? contains } },
      { message: { senderName: contains } },
    ],
  };
}

function toView(row: RecordRow): RecordView {
  return {
    id: row.id,
    reference: recordReference(row.department, row.serial),
    department: row.department,
    recordType: row.recordType,
    summary: row.summary,
    plotCode: row.plot?.code ?? null,
    amountPkr: mainAmount(readPayload(row)),
    status: row.status,
    approvedBy: row.approvedBy.fullName,
    approvedAt: row.approvedAt.toISOString(),
    messageId: row.messageId,
  };
}

function readPayload(row: RecordRow): Proposal['payload'] {
  return RECORD_PAYLOAD_SCHEMAS[row.recordType].parse(row.payload);
}

/** The amount a department looks for first: a price, a payment, or the sum of the promises. */
function mainAmount(payload: Proposal['payload']): number | null {
  if ('pricePkr' in payload) return payload.pricePkr;
  if ('amountPkr' in payload) return payload.amountPkr;
  if ('claimedAmountPkr' in payload) return payload.claimedAmountPkr;
  if ('promises' in payload) {
    return payload.promises.reduce((sum, { amountPkr }) => sum + (amountPkr ?? 0), 0) || null;
  }
  return null;
}
