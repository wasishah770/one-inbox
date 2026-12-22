import {
  RECORD_PAYLOAD_SCHEMAS,
  type Proposal,
  type RecordPayload,
  type RecordType,
} from '@one-inbox/shared';
import { formatDate, formatPhone, formatPkr, spokenAmount } from './format';

// One table describes every field of every record type: how it is labelled, shown and edited.

type FieldName = { [T in RecordType]: keyof RecordPayload<T> & string }[RecordType];

interface Field {
  readonly label: string;
  readonly kind:
    'text' | 'longText' | 'phone' | 'money' | 'number' | 'date' | 'choice' | 'yesNo' | 'promises';
  readonly options?: Readonly<Record<string, string>>;
}

const PAYMENT_METHODS = {
  CASH: 'Cash',
  BANK_DEPOSIT: 'Bank deposit',
  BANK_TRANSFER: 'Bank transfer',
  CHEQUE: 'Cheque',
};

export const FIELDS: Readonly<Record<FieldName, Field>> = {
  plotCode: { label: 'Plot', kind: 'text' },
  clientName: { label: 'Client name', kind: 'text' },
  clientPhone: { label: 'Client phone', kind: 'phone' },
  pricePkr: { label: 'Price', kind: 'money' },
  tokenPkr: { label: 'Token', kind: 'money' },
  tokenMethod: { label: 'Token paid by', kind: 'choice', options: PAYMENT_METHODS },
  installmentMonths: { label: 'Installment months', kind: 'number' },
  dealerName: { label: 'Dealer', kind: 'text' },
  dealerAgency: { label: 'Dealer agency', kind: 'text' },
  payerName: { label: 'Paid by', kind: 'text' },
  amountPkr: { label: 'Amount', kind: 'money' },
  paidOn: { label: 'Paid on', kind: 'date' },
  method: { label: 'Method', kind: 'choice', options: PAYMENT_METHODS },
  reference: { label: 'Bank reference', kind: 'text' },
  claimantName: { label: 'Name', kind: 'text' },
  issue: { label: 'Problem', kind: 'longText' },
  claimedPaidOn: { label: 'Says they paid on', kind: 'date' },
  claimedAmountPkr: { label: 'Says they paid', kind: 'money' },
  ownerName: { label: 'Owner', kind: 'text' },
  installmentsDue: { label: 'Installments due', kind: 'number' },
  promises: { label: 'Promises', kind: 'promises' },
  category: {
    label: 'Category',
    kind: 'choice',
    options: {
      STREET_LIGHT: 'Street light',
      ELECTRICITY: 'Electricity',
      WATER: 'Water',
      SEWERAGE: 'Sewerage',
      ROAD: 'Road',
      SECURITY: 'Security',
      CLEANLINESS: 'Cleanliness',
      STAFF: 'Staff',
      OTHER: 'Other',
    },
  },
  description: { label: 'Description', kind: 'longText' },
  since: { label: 'Since', kind: 'date' },
  name: { label: 'Name', kind: 'text' },
  phone: { label: 'Phone', kind: 'phone' },
  sizeMarla: { label: 'Size (marla)', kind: 'number' },
  preferredBlock: { label: 'Preferred block', kind: 'text' },
  budgetMinPkr: { label: 'Budget from', kind: 'money' },
  budgetMaxPkr: { label: 'Budget up to', kind: 'money' },
  source: { label: 'Heard about us from', kind: 'text' },
  callRequested: { label: 'Wants a call', kind: 'yesNo' },
  currentOwnerName: { label: 'Current owner', kind: 'text' },
  newOwnerName: { label: 'New owner', kind: 'text' },
  relationship: { label: 'Relationship', kind: 'text' },
  details: { label: 'Details', kind: 'longText' },
  topic: { label: 'Question', kind: 'longText' },
};

export function fieldsOf(recordType: RecordType): FieldName[] {
  return Object.keys(RECORD_PAYLOAD_SCHEMAS[recordType].shape) as FieldName[];
}

export function fieldLabel(name: string): string {
  return name in FIELDS ? FIELDS[name as FieldName].label : name;
}

/** A value as staff read it, or null when the message did not say. */
export function displayValue(name: FieldName, value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null;
  const { kind, options } = FIELDS[name];
  if (typeof value === 'number') return kind === 'money' ? displayMoney(value) : String(value);
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (typeof value !== 'string') return null;
  if (kind === 'date') return formatDate(value);
  if (kind === 'phone') return formatPhone(value);
  return options?.[value] ?? value;
}

export function displayMoney(amount: number): string {
  const spoken = spokenAmount(amount);
  return spoken === null ? formatPkr(amount) : `${formatPkr(amount)} (${spoken})`;
}

export interface PromiseForm {
  readonly amountPkr: string;
  readonly dueBy: string;
  readonly note: string;
}

/** What the edit form holds: every value as text, keyed by field name. */
export interface DraftForm {
  readonly values: Readonly<Record<string, string>>;
  readonly promises: readonly PromiseForm[];
}

export const EMPTY_PROMISE: PromiseForm = { amountPkr: '', dueBy: '', note: '' };

export function toForm(payload: Proposal['payload']): DraftForm {
  const values: Record<string, string> = {};
  for (const [name, value] of Object.entries(payload)) {
    if (!Array.isArray(value)) values[name] = toText(value, name.endsWith('Pkr'));
  }
  const promises =
    'promises' in payload
      ? payload.promises.map(({ amountPkr, dueBy, note }) => ({
          amountPkr: toText(amountPkr, true),
          dueBy: dueBy ?? '',
          note: note ?? '',
        }))
      : [];
  return { values, promises };
}

function toText(value: unknown, money: boolean): string {
  if (value === null || value === undefined) return '';
  return money && typeof value === 'number' ? value.toLocaleString('en-US') : String(value);
}

type FormResult =
  | { readonly ok: true; readonly payload: Proposal['payload'] }
  /** Messages keyed by field name, or "promises.0.amountPkr" for a row. */
  | { readonly ok: false; readonly errors: Readonly<Record<string, string>> };

/** Turns the form back into a record payload. Empty inputs become "not stated". */
export function fromForm(recordType: RecordType, form: DraftForm): FormResult {
  const payload: Record<string, unknown> = {};
  for (const name of fieldsOf(recordType)) {
    const { kind } = FIELDS[name];
    const text = (form.values[name] ?? '').trim();
    if (kind === 'promises') {
      payload[name] = form.promises
        .filter((row) => Object.values(row).some((value) => value.trim() !== ''))
        .map((row) => ({
          amountPkr: parseMoney(row.amountPkr),
          dueBy: row.dueBy === '' ? null : row.dueBy,
          note: row.note.trim() === '' ? null : row.note.trim(),
        }));
    } else if (text === '') {
      // The category always has a value; "Other" says that nobody chose one.
      payload[name] = name === 'category' ? 'OTHER' : null;
    } else if (kind === 'money') {
      payload[name] = parseMoney(text);
    } else if (kind === 'number') {
      payload[name] = Number(text);
    } else if (kind === 'yesNo') {
      payload[name] = text === 'true';
    } else {
      payload[name] = text;
    }
  }

  const result = RECORD_PAYLOAD_SCHEMAS[recordType].safeParse(payload);
  if (result.success) return { ok: true, payload: result.data };
  const errors: Record<string, string> = {};
  for (const { path, code } of result.error.issues) {
    const last = String(path.at(-1));
    const kind = last === 'dueBy' ? 'date' : last === 'note' ? 'text' : kindOf(last);
    errors[path.join('.')] ??= explain(kind, code);
  }
  return { ok: false, errors };
}

function kindOf(name: string): Field['kind'] {
  return name in FIELDS ? FIELDS[name as FieldName].kind : 'text';
}

function explain(kind: Field['kind'], code: string | undefined): string {
  if (code === 'too_big') return kind === 'promises' ? 'At most 6 promises' : 'This is too much';
  if (kind === 'money') return 'Write an amount, such as 4,400,000 or 44 lakh';
  if (kind === 'number') return 'Write a whole number';
  if (kind === 'date') return 'Choose a date';
  return 'Please check this';
}

const UNITS: Readonly<Record<string, number>> = {
  thousand: 1_000,
  hazar: 1_000,
  lakh: 100_000,
  lac: 100_000,
  crore: 10_000_000,
};

/** Reads "4,400,000", "PKR 75000" or "44 lakh". NaN when it is not one clear amount. */
export function parseMoney(text: string): number | null {
  const plain = text
    .trim()
    .toLowerCase()
    .replace(/^(pkr|rs\.?)\s*/, '')
    .replaceAll(',', '');
  if (plain === '') return null;
  const [, number, unit] = /^(\d+(?:\.\d+)?)\s*([a-z]+)?$/.exec(plain) ?? [];
  const factor = unit === undefined ? 1 : UNITS[unit];
  // Rounding removes the binary error of, for example, 1.1 lakh.
  return factor === undefined ? Number.NaN : Math.round(Number(number) * factor * 100) / 100;
}
