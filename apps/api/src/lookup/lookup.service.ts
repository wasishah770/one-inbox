import { Injectable } from '@nestjs/common';
import { normalizePkPhone, normalizePlotCode } from '@one-inbox/shared';
import { PrismaService } from '../database/prisma.service.js';
import type { Prisma } from '../generated/prisma/client.js';

const MAX_ROWS = 5;

export interface PlotSearch {
  readonly block?: string | null | undefined;
  readonly sizeMarla?: number | null | undefined;
  readonly maxPricePkr?: number | null | undefined;
}

export interface PersonSearch {
  readonly name?: string | null | undefined;
  readonly phone?: string | null | undefined;
}

export interface DealerSearch extends PersonSearch {
  readonly agencyName?: string | null | undefined;
}

/**
 * Read-only lookups for the agent (and later the MCP server). Results leave out national ID
 * numbers and show only the end of phone numbers, so personal data is not sent to the AI
 * provider when it is not needed.
 */
@Injectable()
export class LookupService {
  constructor(private readonly prisma: PrismaService) {}

  async getPlot(code: string) {
    const normalized = normalizePlotCode(code);
    if (normalized === null) return null;
    const plot = await this.prisma.plot.findUnique({
      where: { code: normalized },
      include: { owner: true },
    });
    if (plot === null) return null;
    return {
      code: plot.code,
      block: plot.block,
      sizeMarla: plot.sizeMarla,
      category: plot.category,
      status: plot.status,
      listPricePkr: plot.listPricePkr,
      owner:
        plot.owner === null
          ? null
          : { name: plot.owner.fullName, phoneEnding: phoneEnding(plot.owner.phone) },
    };
  }

  /** Plots for sale that match, cheapest first. */
  async searchAvailablePlots(search: PlotSearch) {
    const where: Prisma.PlotWhereInput = { status: 'AVAILABLE' };
    if (search.block) where.block = search.block.trim().toUpperCase();
    if (search.sizeMarla) where.sizeMarla = search.sizeMarla;
    if (search.maxPricePkr) where.listPricePkr = { lte: search.maxPricePkr };
    const [total, plots] = await Promise.all([
      this.prisma.plot.count({ where }),
      this.prisma.plot.findMany({
        where,
        orderBy: [{ listPricePkr: 'asc' }, { code: 'asc' }],
        take: MAX_ROWS,
        select: { code: true, sizeMarla: true, listPricePkr: true },
      }),
    ]);
    return { total, plots };
  }

  async findOwners(search: PersonSearch) {
    const where = personFilter(search, (contains): Prisma.OwnerWhereInput => ({
      fullName: { contains, mode: 'insensitive' },
    }));
    if (where === null) return [];
    const owners = await this.prisma.owner.findMany({
      where,
      orderBy: { fullName: 'asc' },
      take: MAX_ROWS,
      include: { plots: { select: { code: true }, orderBy: { code: 'asc' } } },
    });
    return owners.map((owner) => ({
      name: owner.fullName,
      phoneEnding: phoneEnding(owner.phone),
      plots: owner.plots.map(({ code }) => code),
    }));
  }

  async findDealers(search: DealerSearch) {
    const words = `${search.name ?? ''} ${search.agencyName ?? ''}`;
    const where = personFilter(
      { name: words, phone: search.phone },
      (contains): Prisma.DealerWhereInput => ({
        OR: [
          { name: { contains, mode: 'insensitive' } },
          { agencyName: { contains, mode: 'insensitive' } },
        ],
      }),
    );
    if (where === null) return [];
    const dealers = await this.prisma.dealer.findMany({
      where,
      orderBy: [{ agencyName: 'asc' }, { name: 'asc' }],
      take: MAX_ROWS,
    });
    return dealers.map((dealer) => ({
      name: dealer.name,
      agencyName: dealer.agencyName,
      phoneEnding: phoneEnding(dealer.phone),
      active: dealer.active,
    }));
  }

  /** Installment position of a plot on the given day (ISO date). */
  async getDues(plotCode: string, today: string) {
    const normalized = normalizePlotCode(plotCode);
    if (normalized === null) return null;
    const plot = await this.prisma.plot.findUnique({
      where: { code: normalized },
      include: {
        owner: true,
        installments: { where: { status: { not: 'PAID' } }, orderBy: { dueDate: 'asc' } },
        payments: { orderBy: { paidOn: 'desc' }, take: 3 },
      },
    });
    if (plot === null) return null;

    const open = plot.installments.map((installment) => ({
      dueDate: isoDate(installment.dueDate),
      remainingPkr: installment.amountPkr - installment.paidPkr,
      lateFeePkr: installment.lateFeePkr,
    }));
    const overdue = open.filter(({ dueDate }) => dueDate < today);
    return {
      plotCode: plot.code,
      owner: plot.owner?.fullName ?? null,
      overdueCount: overdue.length,
      overdueTotalPkr: overdue.reduce((sum, due) => sum + due.remainingPkr + due.lateFeePkr, 0),
      overdue: overdue.slice(0, MAX_ROWS),
      nextDue: open.find(({ dueDate }) => dueDate >= today) ?? null,
      latestPayments: plot.payments.map((payment) => ({
        paidOn: isoDate(payment.paidOn),
        amountPkr: payment.amountPkr,
        method: payment.method,
      })),
    };
  }

  /** Whether a payment with this bank or receipt reference is already posted. */
  async isPaymentPosted(reference: string): Promise<boolean> {
    return (await this.prisma.payment.count({ where: { reference } })) > 0;
  }
}

/** Every word of the name must match; a phone number, if given, must match exactly. */
function personFilter<T extends object>(
  search: PersonSearch,
  matchWord: (word: string) => T,
): { AND: T[]; phone?: string } | null {
  const words = (search.name ?? '').split(/\s+/).filter((word) => word.length > 0);
  const phone = search.phone ? normalizePkPhone(search.phone) : null;
  if (words.length === 0 && phone === null) return null;
  return { AND: words.map(matchWord), ...(phone === null ? {} : { phone }) };
}

function phoneEnding(phone: string | null): string | null {
  return phone === null ? null : phone.slice(-4);
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}
