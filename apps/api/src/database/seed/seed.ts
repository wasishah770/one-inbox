import type { PrismaClient } from '../../generated/prisma/client.js';
import {
  SEED_DEALERS,
  SEED_INSTALLMENT_PLANS,
  SEED_MESSAGES,
  SEED_OWNERS,
  SEED_PLOTS,
  SEED_STAFF,
  type SeedInstallmentPlan,
} from './sample-data.js';

/** Due date of installment `sequence` (1-based), as UTC midnight to match DATE columns. */
export function installmentDueDate(plan: SeedInstallmentPlan, sequence: number): Date {
  const date = new Date(`${plan.firstDueDate}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + sequence - 1);
  return date;
}

/**
 * Adds the sample data. Rows that already exist (matched by natural key) are left unchanged, so
 * running it again is safe and never overwrites work done in the app. Runs in one transaction:
 * it either completes or changes nothing.
 */
export async function seedDatabase(prisma: PrismaClient): Promise<void> {
  await prisma.$transaction(
    async (tx) => {
      await tx.staff.createMany({ data: [...SEED_STAFF], skipDuplicates: true });
      await tx.dealer.createMany({ data: [...SEED_DEALERS], skipDuplicates: true });
      await tx.owner.createMany({ data: [...SEED_OWNERS], skipDuplicates: true });

      const owners = await tx.owner.findMany({ select: { id: true, cnic: true } });
      const ownerIdByCnic = new Map(owners.map((owner) => [owner.cnic, owner.id]));
      await tx.plot.createMany({
        data: SEED_PLOTS.map(({ ownerCnic, ...plot }) => ({
          ...plot,
          code: `${plot.block}-${String(plot.number)}`,
          ownerId:
            ownerCnic === undefined ? null : required(ownerIdByCnic.get(ownerCnic), ownerCnic),
        })),
        skipDuplicates: true,
      });

      for (const plan of SEED_INSTALLMENT_PLANS) {
        const plot = await tx.plot.findUniqueOrThrow({ where: { code: plan.plotCode } });
        const ownerId = required(plot.ownerId, `owner of ${plan.plotCode}`);
        const sequences = Array.from({ length: plan.count }, (_, index) => index + 1);

        await tx.installment.createMany({
          data: sequences.map((sequence) => {
            const paid = sequence <= plan.paidCount;
            return {
              plotId: plot.id,
              ownerId,
              sequence,
              dueDate: installmentDueDate(plan, sequence),
              amountPkr: plan.amountPkr,
              paidPkr: paid ? plan.amountPkr : 0,
              lateFeePkr: plan.lateFeesPkr?.[sequence] ?? 0,
              status: paid ? 'PAID' : 'PENDING',
            };
          }),
          skipDuplicates: true,
        });

        const paidInstallments = await tx.installment.findMany({
          where: { plotId: plot.id, sequence: { lte: plan.paidCount } },
        });
        await tx.payment.createMany({
          data: paidInstallments.map((installment) => ({
            plotId: plot.id,
            ownerId,
            installmentId: installment.id,
            amountPkr: plan.amountPkr,
            paidOn: installmentDueDate(plan, installment.sequence),
            method: plan.paymentMethod,
            reference: `SAMPLE-${plan.plotCode}-${String(installment.sequence).padStart(2, '0')}`,
          })),
          skipDuplicates: true,
        });
      }

      await tx.message.createMany({ data: [...SEED_MESSAGES], skipDuplicates: true });

      await tx.auditLog.create({
        data: {
          actorType: 'SYSTEM',
          action: 'database.seeded',
          entityType: 'database',
          entityId: 'sample-data',
        },
      });
    },
    { timeout: 30_000 },
  );
}

function required<T>(value: T | null | undefined, name: string): T {
  if (value === null || value === undefined) {
    throw new Error(`Sample data refers to something that does not exist: ${name}`);
  }
  return value;
}
