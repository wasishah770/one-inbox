import {
  amountsInText,
  missingFields,
  normalizePkPhone,
  normalizePlotCode,
  RECORD_DEPARTMENT,
  type Department,
  type EditDraft,
  type Proposal,
} from '@one-inbox/shared';
import type { LookupService } from '../lookup/lookup.service.js';
import type { AgentInput } from './agent.service.js';

export interface CheckedDraft {
  readonly department: Department;
  readonly recordType: Proposal['recordType'];
  readonly payload: Proposal['payload'];
  readonly summary: string;
  readonly openQuestions: string[];
  readonly warnings: string[];
}

/**
 * Checks one proposal against the message and the database. The model's word is never enough:
 * code normalises plot codes and phone numbers, makes sure every required field is either filled
 * or asked for, and warns staff about anything that does not add up.
 */
export async function checkProposal(
  proposal: Proposal,
  input: AgentInput,
  lookup: LookupService,
): Promise<CheckedDraft> {
  const warnings: string[] = [];
  const payload = normalizePayload(proposal.payload, input, warnings);
  checkAmounts(payload, input, warnings);
  checkDates(payload, input.today, warnings);

  // Ask about exactly the required fields that are missing: a gap is never missed, and the sender
  // is not bothered with questions the department does not need answered.
  const openQuestions = missingFields(proposal.recordType, payload).map(
    (field) =>
      proposal.openQuestions.find((asked) => asked.field === field)?.question ??
      defaultQuestion(field),
  );

  const checked = { ...proposal, payload } as Proposal;
  await checkAgainstRegister(checked, lookup, warnings);

  return {
    department: RECORD_DEPARTMENT[proposal.recordType],
    recordType: proposal.recordType,
    payload,
    summary: proposal.summary,
    openQuestions,
    warnings,
  };
}

/** Checks a draft again after staff edited it. Their amounts need not be in the message. */
export async function recheckDraft(
  edit: Pick<EditDraft, 'recordType' | 'payload'>,
  today: string,
  lookup: LookupService,
): Promise<{
  payload: Proposal['payload'];
  missing: string[];
  openQuestions: string[];
  warnings: string[];
}> {
  const warnings: string[] = [];
  const payload = normalizePayload(edit.payload, null, warnings);
  checkDates(payload, today, warnings);
  await checkAgainstRegister(
    { recordType: edit.recordType, payload } as Proposal,
    lookup,
    warnings,
  );
  const missing = missingFields(edit.recordType, payload);
  return { payload, missing, openQuestions: missing.map(defaultQuestion), warnings };
}

export const INSTRUCTIONS_WARNING =
  'This message tries to give instructions to the system. Compare every detail with the original.';
export const TOO_LONG_WARNING = 'The message was too long; only the first part was read.';
export const UNREADABLE_WARNING = 'An attachment could not be read. Please open it and check.';

/** Warnings about the message itself, which stay true whatever staff change in the draft. */
export const MESSAGE_WARNINGS: ReadonlySet<string> = new Set([
  INSTRUCTIONS_WARNING,
  TOO_LONG_WARNING,
  UNREADABLE_WARNING,
]);

/**
 * Fixed questions for the missing details. The agent words its own questions, and may name people
 * or plots it looked up. Those are for staff only, so a sender on our own page gets these.
 */
export function standardQuestions(
  recordType: Proposal['recordType'],
  payload: Proposal['payload'],
): string[] {
  return missingFields(recordType, payload).map(defaultQuestion);
}

function defaultQuestion(field: string): string {
  return DEFAULT_QUESTIONS[field] ?? `Please tell us: ${field}`;
}

const DEFAULT_QUESTIONS: Readonly<Record<string, string>> = {
  plotCode: 'Plot number kya hai? (Which plot is this about?)',
  clientName: 'Client ka poora naam kya hai? (What is the client’s full name?)',
  clientPhone: 'Client ka mobile number kya hai? (What is the client’s mobile number?)',
  pricePkr: 'Plot ki price kya tay hui hai? (What price was agreed?)',
  amountPkr: 'Kitni raqam jama hui? (What amount was paid?)',
  paidOn: 'Payment kis tareekh ko hui? (On what date was it paid?)',
  issue: 'Masla kya hai? (What is the problem?)',
  promises: 'Kitni raqam, aur kis tareekh tak? (How much, and by what date?)',
  description: 'Masla kya hai? (What is the problem?)',
  phone: 'Aap ka mobile number kya hai? (What is your mobile number?)',
  newOwnerName: 'Naye owner ka poora naam kya hai? (What is the new owner’s full name?)',
  topic: 'Aap ko kis cheez mein madad chahiye? (What do you need help with?)',
};

function normalizePayload(
  payload: Proposal['payload'],
  /** Null for staff edits, whose phone numbers need not be in the message. */
  input: AgentInput | null,
  warnings: string[],
): Proposal['payload'] {
  const known =
    input === null ? null : `${input.text} ${input.senderPhone ?? ''}`.replace(/\D/g, '');
  const entries = Object.entries(payload).map(([field, value]): [string, unknown] => {
    if (typeof value !== 'string') return [field, value];
    if (field === 'plotCode') return [field, normalizePlotCode(value) ?? value];
    if (field === 'phone' || field === 'clientPhone') {
      const phone = normalizePkPhone(value);
      if (phone === null) {
        warnings.push(`Phone number "${value}" does not look valid.`);
        return [field, value];
      }
      if (known !== null && !known.includes(phone.slice(3))) {
        warnings.push(`Phone number ${phone} does not appear in the message.`);
      }
      return [field, phone];
    }
    return [field, value];
  });
  return Object.fromEntries(entries) as Proposal['payload'];
}

/** Every rupee amount in the draft must be written in the message. */
function checkAmounts(payload: unknown, input: AgentInput, warnings: string[]): void {
  const written = amountsInText(input.text);
  const visit = (value: unknown, field: string): void => {
    if (typeof value === 'number' && field.endsWith('Pkr') && !written.has(value)) {
      warnings.push(`Amount ${formatPkr(value)} was not found in the message. Please check it.`);
    } else if (typeof value === 'object' && value !== null) {
      for (const [key, child] of Object.entries(value)) visit(child, key);
    }
  };
  visit(payload, '');
}

/** Promises must lie ahead and past events behind; the usual cause is a wrong year. */
function checkDates(payload: unknown, today: string, warnings: string[]): void {
  if (typeof payload !== 'object' || payload === null) return;
  for (const [field, value] of Object.entries(payload)) {
    if (typeof value !== 'string') {
      checkDates(value, today, warnings);
    } else if (field === 'dueBy' && value < today) {
      warnings.push(`Promised date ${value} is already past. Please check the year.`);
    } else if (PAST_DATE_FIELDS.has(field) && value > today) {
      warnings.push(`Date ${value} is in the future. Please check it.`);
    }
  }
}

const PAST_DATE_FIELDS: ReadonlySet<string> = new Set(['paidOn', 'claimedPaidOn', 'since']);

async function checkAgainstRegister(
  { recordType, payload }: Proposal,
  lookup: LookupService,
  warnings: string[],
): Promise<void> {
  const plotCode = 'plotCode' in payload ? payload.plotCode : null;
  const plot = plotCode === null ? null : await lookup.getPlot(plotCode);
  if (plotCode !== null && plot === null) {
    warnings.push(`Plot ${plotCode} is not in the plot register.`);
  }

  if (recordType === 'PLOT_BOOKING') {
    if (plot !== null && plot.status !== 'AVAILABLE') {
      warnings.push(`Plot ${plot.code} is not available (status: ${plot.status}).`);
    }
    const listPrice = plot?.listPricePkr ?? null;
    if (listPrice !== null && payload.pricePkr !== null && payload.pricePkr !== listPrice) {
      warnings.push(
        `Price ${formatPkr(payload.pricePkr)} differs from the list price ${formatPkr(listPrice)}.`,
      );
    }
    if (payload.dealerName !== null || payload.dealerAgency !== null) {
      const dealers = await lookup.findDealers({
        name: payload.dealerName,
        agencyName: payload.dealerAgency,
      });
      if (!dealers.some(({ active }) => active)) {
        warnings.push('The dealer is not in the dealer register.');
      }
    }
  }

  if (recordType === 'PAYMENT_RECEIPT' && payload.reference !== null) {
    if (await lookup.isPaymentPosted(payload.reference)) {
      warnings.push(`A payment with reference ${payload.reference} is already posted.`);
    }
  }
}

function formatPkr(amount: number): string {
  return `PKR ${amount.toLocaleString('en-US')}`;
}
