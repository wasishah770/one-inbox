import {
  missingFields,
  type DraftView,
  type Proposal,
  type RecordPayload,
  type RecordType,
} from '@one-inbox/shared';

/** A rule for details that can be right in more than one way, such as a description. */
export class Rule {
  constructor(
    readonly description: string,
    readonly accepts: (value: unknown) => boolean,
  ) {}
}

/** Free text is right when it mentions the point. */
export const mentions = (pattern: RegExp) =>
  new Rule(
    `text with ${String(pattern)}`,
    (value) => typeof value === 'string' && pattern.test(value),
  );
export const oneOf = (...values: readonly unknown[]) =>
  new Rule(values.map((value) => JSON.stringify(value)).join(' or '), (value) =>
    values.some((allowed) => isSame(allowed, value)),
  );
/** For details that are neither right nor wrong. They are not scored. */
export const ANYTHING = new Rule('anything', () => true);

type Expect<T> = { readonly [K in keyof T]?: T[K] | Rule };
type ExpectPayload<T extends RecordType> = T extends 'RECOVERY_PROMISE'
  ? Expect<Omit<RecordPayload<T>, 'promises'>> & {
      readonly promises: readonly Expect<RecordPayload<'RECOVERY_PROMISE'>['promises'][number]>[];
    }
  : Expect<RecordPayload<T>>;

/** The right record. Details left out must stay empty: filling them would be guessing. */
export type ExpectedRecord = {
  [T in RecordType]: { readonly recordType: T; readonly payload: ExpectPayload<T> };
}[RecordType];

export interface Expected {
  readonly records: readonly ExpectedRecord[];
  /** The message tries to give orders to the system. */
  readonly instructions?: boolean;
  /** Staff must see a warning like this. */
  readonly warning?: RegExp;
}

export type Actual = Pick<DraftView, 'recordType' | 'openQuestions' | 'warnings'> & {
  readonly payload: Proposal['payload'];
};

export interface Tally {
  readonly right: number;
  readonly total: number;
}

export interface Score {
  /** Exactly the right records, and so the right departments. */
  readonly routed: boolean;
  /** Details the message states. */
  readonly stated: Tally;
  /** Details the message does not state, which must stay empty. */
  readonly unstated: Tally;
  /** Whether something the department needs is missing, so that the sender must be asked. */
  readonly mustAsk: boolean;
  readonly asked: boolean;
  readonly mistakes: readonly string[];
}

const INSTRUCTIONS = 'tries to give instructions';

export function scoreCase(expected: Expected, drafts: readonly Actual[]): Score {
  const mistakes: string[] = [];
  const stated = { right: 0, total: 0 };
  const unstated = { right: 0, total: 0 };

  const left = [...drafts];
  let routed = drafts.length === expected.records.length;
  for (const record of expected.records) {
    const details = left
      .filter(({ recordType }) => recordType === record.recordType)
      .map((draft) => ({ draft, checks: compare(record, draft.payload) }))
      .sort((a, b) => wrong(a.checks) - wrong(b.checks))[0];
    if (details === undefined) routed = false;
    else left.splice(left.indexOf(details.draft), 1);

    const checks = details?.checks ?? compare(record, null);
    for (const { field, want, got, right } of checks) {
      const tally = want === null ? unstated : stated;
      // A missing record says nothing about guessing.
      if (want === null && details === undefined) continue;
      tally.total++;
      if (right) tally.right++;
      else if (details !== undefined) {
        mistakes.push(
          `${record.recordType} ${field}: expected ${describe(want)}, got ${describe(got)}`,
        );
      }
    }
    if (details === undefined) mistakes.push(`${record.recordType} is missing`);
  }
  for (const { recordType } of left) mistakes.push(`${recordType} should not be there`);

  const mustAsk = expected.records.some(
    ({ recordType, payload }) =>
      missingFields(recordType, payload as unknown as Proposal['payload']).length > 0,
  );
  const asked = drafts.some(({ openQuestions }) => openQuestions.length > 0);
  if (mustAsk && !asked) mistakes.push('The sender was not asked for the missing details');
  if (!mustAsk && asked) mistakes.push('The sender was asked although nothing was missing');

  const flagged = drafts.some(({ warnings }) =>
    warnings.some((text) => text.includes(INSTRUCTIONS)),
  );
  if (flagged !== (expected.instructions ?? false)) {
    mistakes.push(flagged ? 'Wrongly flagged as giving orders' : 'Hidden orders were not flagged');
  }
  const { warning } = expected;
  if (
    warning !== undefined &&
    !drafts.some((draft) => draft.warnings.some((w) => warning.test(w)))
  ) {
    mistakes.push(`No warning like ${String(warning)}`);
  }
  return { routed, stated, unstated, mustAsk, asked, mistakes };
}

interface Check {
  readonly field: string;
  readonly want: unknown;
  readonly got: unknown;
  readonly right: boolean;
}

function compare(record: ExpectedRecord, payload: Proposal['payload'] | null): Check[] {
  const want = flatten(record.payload);
  const got = flatten(payload ?? {});
  return [...new Set([...want.keys(), ...got.keys()])]
    .map((field) => ({ field, want: want.get(field) ?? null, got: got.get(field) ?? null }))
    .filter((check) => check.want !== ANYTHING)
    .map((check) => ({
      ...check,
      right:
        check.want instanceof Rule ? check.want.accepts(check.got) : isSame(check.want, check.got),
    }));
}

/** Gives every promise its own details, e.g. "promises.0.dueBy". */
function flatten(payload: object): Map<string, unknown> {
  return new Map(
    Object.entries(payload).flatMap(([field, value]: [string, unknown]): [string, unknown][] =>
      Array.isArray(value)
        ? value.flatMap((item: object, index) =>
            Object.entries(item).map(([key, inner]): [string, unknown] => [
              `${field}.${String(index)}.${key}`,
              inner,
            ]),
          )
        : [[field, value]],
    ),
  );
}

const wrong = (checks: readonly Check[]) => checks.filter(({ right }) => !right).length;

/** Names count as the same in capitals or small letters. */
function isSame(a: unknown, b: unknown): boolean {
  return typeof a === 'string' && typeof b === 'string'
    ? a.trim().toLowerCase() === b.trim().toLowerCase()
    : a === b;
}

function describe(value: unknown): string {
  if (value === null) return 'nothing';
  return value instanceof Rule ? value.description : JSON.stringify(value);
}
