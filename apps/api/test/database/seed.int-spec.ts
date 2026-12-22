import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPgAdapter } from '../../src/database/pg-adapter.js';
import {
  SEED_DEALERS,
  SEED_INSTALLMENT_PLANS,
  SEED_MESSAGES,
  SEED_OWNERS,
  SEED_PLOTS,
  SEED_STAFF,
} from '../../src/database/seed/sample-data.js';
import { seedDatabase } from '../../src/database/seed/seed.js';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { TEST_DATABASE_URL_UNPOOLED } from '../database-urls.js';

const TODAY = new Date('2026-12-22T00:00:00Z');

const prisma = new PrismaClient({ adapter: createPgAdapter(TEST_DATABASE_URL_UNPOOLED) });

async function countRows() {
  return {
    staff: await prisma.staff.count(),
    dealers: await prisma.dealer.count(),
    owners: await prisma.owner.count(),
    plots: await prisma.plot.count(),
    installments: await prisma.installment.count(),
    payments: await prisma.payment.count(),
    messages: await prisma.message.count(),
  };
}

beforeAll(async () => {
  await seedDatabase(prisma);
});

afterAll(async () => {
  await prisma.$disconnect();
});

describe('seedDatabase', () => {
  it('creates every sample row once, even when run again', async () => {
    const expected = {
      staff: SEED_STAFF.length,
      dealers: SEED_DEALERS.length,
      owners: SEED_OWNERS.length,
      plots: SEED_PLOTS.length,
      installments: SEED_INSTALLMENT_PLANS.reduce((sum, plan) => sum + plan.count, 0),
      payments: SEED_INSTALLMENT_PLANS.reduce((sum, plan) => sum + plan.paidCount, 0),
      messages: SEED_MESSAGES.length,
    };
    expect(await countRows()).toEqual(expected);

    await seedDatabase(prisma);
    expect(await countRows()).toEqual(expected);
  });

  it('does not overwrite changes made after the first seed', async () => {
    const where = { code: 'A-119' };
    await prisma.plot.update({ where, data: { status: 'BOOKED' } });
    try {
      await seedDatabase(prisma);
      expect((await prisma.plot.findUniqueOrThrow({ where })).status).toBe('BOOKED');
    } finally {
      await prisma.plot.update({ where, data: { status: 'AVAILABLE' } });
    }
  });

  it('has A-118 free at 44 lac', async () => {
    const plot = await prisma.plot.findUniqueOrThrow({ where: { code: 'A-118' } });
    expect(plot).toMatchObject({ sizeMarla: 5, status: 'AVAILABLE', listPricePkr: 4_400_000 });
  });

  it('has three overdue installments for Zubair Ahmed on B-117', async () => {
    const overdue = await prisma.installment.findMany({
      where: { plot: { code: 'B-117' }, status: { not: 'PAID' }, dueDate: { lt: TODAY } },
      include: { owner: true },
    });
    expect(overdue).toHaveLength(3);
    expect(overdue.every(({ owner }) => owner.fullName === 'Zubair Ahmed')).toBe(true);
  });

  it('has a December late fee on A-133 with no payment posted for it', async () => {
    const december = await prisma.installment.findFirstOrThrow({
      where: { plot: { code: 'A-133' }, dueDate: new Date('2026-12-05T00:00:00Z') },
      include: { payments: true },
    });
    expect(december).toMatchObject({ status: 'PENDING', lateFeePkr: 2_500, payments: [] });
  });
});
