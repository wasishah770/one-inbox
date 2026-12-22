import type { Proposal } from '@one-inbox/shared';
import { describe, expect, it } from 'vitest';
import type { LookupService } from '../lookup/lookup.service.js';
import type { AgentInput } from './agent.service.js';
import { checkProposal } from './draft-checks.js';

const TEXT =
  'Plot A-118 5 marla book kar dein. Client: Usman Tariq 0321-4455667. Price 44 lac, token 3 lac cash. Rehmat Estate - Imran';

const input = (text = TEXT): AgentInput => ({
  channel: 'WHATSAPP',
  senderName: null,
  senderPhone: null,
  text,
  today: '2026-12-22',
});

type Booking = Extract<Proposal, { recordType: 'PLOT_BOOKING' }>;
const booking = (
  payload: Partial<Booking['payload']> = {},
  openQuestions: Booking['openQuestions'] = [],
): Booking => ({
  recordType: 'PLOT_BOOKING',
  payload: {
    plotCode: 'a 118',
    clientName: 'Usman Tariq',
    clientPhone: '0321-4455667',
    pricePkr: 4_400_000,
    tokenPkr: 300_000,
    tokenMethod: 'CASH',
    installmentMonths: null,
    dealerName: 'Imran',
    dealerAgency: 'Rehmat Estate',
    ...payload,
  },
  summary: 'Book A-118',
  openQuestions,
});

interface Register {
  plot?: { code: string; status: string; listPricePkr: number | null } | null;
  dealers?: { active: boolean }[];
  posted?: boolean;
}

function lookup(register: Register = {}): LookupService {
  const {
    plot = { code: 'A-118', status: 'AVAILABLE', listPricePkr: 4_400_000 },
    dealers = [{ active: true }],
    posted = false,
  } = register;
  return {
    getPlot: () => Promise.resolve(plot),
    findDealers: () => Promise.resolve(dealers),
    isPaymentPosted: () => Promise.resolve(posted),
  } as unknown as LookupService;
}

describe('checkProposal', () => {
  it('normalises a correct booking, picks the department, and raises nothing', async () => {
    const draft = await checkProposal(booking(), input(), lookup());
    expect(draft).toMatchObject({
      department: 'SALES',
      payload: { plotCode: 'A-118', clientPhone: '+923214455667' },
      openQuestions: [],
      warnings: [],
    });
  });

  it('asks for a missing required field even if the model did not', async () => {
    const draft = await checkProposal(booking({ clientName: null }), input(), lookup());
    expect(draft.openQuestions).toEqual([expect.stringContaining('Client ka poora naam')]);
  });

  it('keeps the model question for a missing field and drops unneeded ones', async () => {
    const draft = await checkProposal(
      booking({ clientName: null }, [
        { field: 'clientName', question: 'Client ka naam?' },
        { field: 'installmentMonths', question: 'Kitne saal?' },
        { field: 'pricePkr', question: 'Price?' },
      ]),
      input(),
      lookup(),
    );
    expect(draft.openQuestions).toEqual(['Client ka naam?']);
  });

  it.each([
    [
      'an amount that is not in the message',
      booking({ tokenPkr: 350_000 }),
      lookup(),
      /350,000 was not found/,
    ],
    [
      'a phone number that is not in the message',
      booking({ clientPhone: '0300-1112223' }),
      lookup(),
      /does not appear/,
    ],
    [
      'an invalid phone number',
      booking({ clientPhone: '0321-44556' }),
      lookup(),
      /does not look valid/,
    ],
    ['an unknown plot', booking(), lookup({ plot: null }), /not in the plot register/],
    [
      'a plot that is already sold',
      booking(),
      lookup({ plot: { code: 'A-118', status: 'SOLD', listPricePkr: null } }),
      /not available \(status: SOLD\)/,
    ],
    [
      'a price below the list price',
      booking(),
      lookup({ plot: { code: 'A-118', status: 'AVAILABLE', listPricePkr: 4_600_000 } }),
      /differs from the list price PKR 4,600,000/,
    ],
    [
      'an unregistered dealer',
      booking(),
      lookup({ dealers: [] }),
      /dealer is not in the dealer register/,
    ],
  ])('warns about %s', async (_name, proposal, service, expected) => {
    const { warnings } = await checkProposal(proposal, input(), service);
    expect(warnings).toEqual([expect.stringMatching(expected)]);
  });

  it('warns about a promised date that is already past, as when the year is wrong', async () => {
    const promise = (dueBy: string): Proposal => ({
      recordType: 'RECOVERY_PROMISE',
      payload: {
        plotCode: 'B-117',
        ownerName: 'Zubair Ahmed',
        installmentsDue: 3,
        promises: [{ amountPkr: null, dueBy, note: null }],
      },
      summary: 'Promise',
      openQuestions: [],
    });
    const wrong = await checkProposal(promise('2026-01-31'), input('baqi January mein'), lookup());
    expect(wrong.warnings).toEqual([expect.stringMatching(/2026-01-31 is already past/)]);
    const right = await checkProposal(promise('2027-01-31'), input('baqi January mein'), lookup());
    expect(right.warnings).toEqual([]);
  });

  it('warns when a payment reference is already posted', async () => {
    const receipt: Proposal = {
      recordType: 'PAYMENT_RECEIPT',
      payload: {
        plotCode: 'C-205',
        payerName: null,
        amountPkr: 75_000,
        paidOn: '2026-12-22',
        method: null,
        reference: 'FT1',
      },
      summary: 'Payment',
      openQuestions: [],
    };
    const { warnings } = await checkProposal(
      receipt,
      input('PKR 75,000 C-205 Ref FT1'),
      lookup({ posted: true }),
    );
    expect(warnings).toEqual(['A payment with reference FT1 is already posted.']);
  });
});
