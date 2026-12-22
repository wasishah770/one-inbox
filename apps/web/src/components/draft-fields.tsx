'use client';

import {
  canReview,
  departmentLabel,
  RECORD_DEPARTMENT,
  RECORD_TYPE_LABELS,
  RECORD_TYPES,
  REQUIRED_FIELDS,
  type DraftView,
  type RecordPayload,
  type RecordType,
  type StaffView,
} from '@one-inbox/shared';
import { useId, useState, type FormEvent } from 'react';
import {
  displayMoney,
  displayValue,
  EMPTY_PROMISE,
  FIELDS,
  fieldsOf,
  fromForm,
  toForm,
  type DraftForm as Form,
  type PromiseForm,
} from '@/lib/fields';
import { formatDate } from '@/lib/format';
import { Problem } from './problem';

function isRequired(recordType: RecordType, name: string): boolean {
  return (REQUIRED_FIELDS[recordType] as readonly string[]).includes(name);
}

/** What the message says, one line per detail. Details it does not mention are only named. */
export function Facts({ recordType, payload }: Pick<DraftView, 'recordType' | 'payload'>) {
  const values = payload as Readonly<Record<string, unknown>>;
  const facts = fieldsOf(recordType).map((name) => ({
    name,
    label: FIELDS[name].label,
    required: isRequired(recordType, name),
    text:
      name === 'promises' && 'promises' in payload
        ? payload.promises.map(describePromise).join('\n') || null
        : displayValue(name, values[name]),
  }));
  const absent = facts.filter(({ text, required }) => text === null && !required);
  return (
    <>
      <dl className="divide-y divide-line border-y border-line">
        {facts
          .filter((fact) => !absent.includes(fact))
          .map(({ name, label, text }) => (
            <div key={name} className="grid gap-x-6 py-2.5 sm:grid-cols-[160px_minmax(0,1fr)]">
              <dt className="text-pencil">{label}</dt>
              <dd className="font-semibold break-words whitespace-pre-line" dir="auto">
                {text ?? <span className="text-alarm">Missing</span>}
              </dd>
            </div>
          ))}
      </dl>
      {absent.length > 0 && (
        <p className="mt-3 text-sm text-pencil">
          Not mentioned: {absent.map(({ label }) => label.toLowerCase()).join(', ')}
        </p>
      )}
    </>
  );
}

function describePromise({
  amountPkr,
  dueBy,
  note,
}: RecordPayload<'RECOVERY_PROMISE'>['promises'][number]) {
  return [
    amountPkr === null ? null : displayMoney(amountPkr),
    dueBy === null ? null : `by ${formatDate(dueBy)}`,
    note,
  ]
    .filter((part) => part !== null)
    .join(', ');
}

export interface DraftChanges {
  readonly recordType: RecordType;
  readonly summary: string;
  readonly payload: unknown;
}

/** The same facts as inputs, or empty inputs for a new draft. Changing the record type also moves the draft to its department. */
export function DraftForm({
  start,
  staff,
  busy,
  error,
  saveLabel,
  onSave,
  onCancel,
}: {
  start: Pick<DraftView, 'recordType' | 'summary'> & {
    readonly payload: DraftView['payload'] | null;
  };
  staff: StaffView;
  busy: boolean;
  error: string | null;
  saveLabel: string;
  onSave: (changes: DraftChanges) => void;
  onCancel: () => void;
}) {
  const id = useId();
  const [recordType, setRecordType] = useState(start.recordType);
  const [summary, setSummary] = useState(start.summary);
  const [form, setForm] = useState<Form>(() =>
    start.payload === null ? { values: {}, promises: [] } : toForm(start.payload),
  );
  const [errors, setErrors] = useState<Readonly<Record<string, string>>>({});

  function submit(event: FormEvent) {
    event.preventDefault();
    const result = fromForm(recordType, form);
    const missingSummary = summary.trim() === '' ? { summary: 'Write one short sentence' } : {};
    const found = { ...missingSummary, ...(result.ok ? {} : result.errors) };
    setErrors(found);
    if (!result.ok || Object.keys(found).length > 0) return;
    onSave({ recordType, summary, payload: result.payload });
  }

  function setPromise(index: number, change: Partial<PromiseForm>) {
    setForm({
      ...form,
      promises: form.promises.map((row, at) => (at === index ? { ...row, ...change } : row)),
    });
  }

  const problem = (key: string) =>
    errors[key] === undefined ? null : (
      <p id={`${id}-${key}-error`} className="mt-1 text-sm font-medium text-alarm">
        {errors[key]}
      </p>
    );
  const invalid = (key: string) =>
    errors[key] === undefined
      ? {}
      : { 'aria-invalid': true, 'aria-describedby': `${id}-${key}-error` };

  return (
    <form onSubmit={submit} noValidate>
      <div className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-type`} className="block text-sm font-semibold">
            Type
          </label>
          <select
            id={`${id}-type`}
            className="input mt-1"
            value={recordType}
            onChange={(event) => {
              const chosen = RECORD_TYPES.find((type) => type === event.target.value);
              if (chosen !== undefined) setRecordType(chosen);
            }}
          >
            {RECORD_TYPES.map((type) => (
              <option key={type} value={type}>
                {RECORD_TYPE_LABELS[type]}
              </option>
            ))}
          </select>
          {!canReview(staff, RECORD_DEPARTMENT[recordType]) && (
            <p role="status" className="mt-2 bg-marker px-3 py-2 font-medium">
              Saving moves this to {departmentLabel(RECORD_DEPARTMENT[recordType])}. You will no
              longer see it.
            </p>
          )}
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`${id}-summary`} className="block text-sm font-semibold">
            Summary
          </label>
          <textarea
            id={`${id}-summary`}
            className="input mt-1"
            rows={2}
            maxLength={500}
            required
            value={summary}
            onChange={(event) => setSummary(event.target.value)}
            {...invalid('summary')}
          />
          {problem('summary')}
        </div>

        {fieldsOf(recordType).map((name) => {
          const { label, kind, options } = FIELDS[name];
          const inputId = `${id}-${name}`;
          if (kind === 'promises') {
            return (
              <fieldset key={name} className="sm:col-span-2">
                <legend className="text-sm font-semibold">{label} (needed)</legend>
                {form.promises.map((row, index) => (
                  <div key={index} className="mt-2 grid gap-2 sm:grid-cols-[1fr_1fr_1.4fr_auto]">
                    <div>
                      <input
                        aria-label={`Promise ${index + 1}: amount`}
                        placeholder="Amount"
                        className="input"
                        value={row.amountPkr}
                        onChange={(event) => setPromise(index, { amountPkr: event.target.value })}
                        {...invalid(`promises.${index}.amountPkr`)}
                      />
                      {problem(`promises.${index}.amountPkr`)}
                    </div>
                    <input
                      type="date"
                      aria-label={`Promise ${index + 1}: by which date`}
                      className="input"
                      value={row.dueBy}
                      onChange={(event) => setPromise(index, { dueBy: event.target.value })}
                    />
                    <input
                      aria-label={`Promise ${index + 1}: note`}
                      placeholder="Note"
                      maxLength={200}
                      className="input"
                      value={row.note}
                      onChange={(event) => setPromise(index, { note: event.target.value })}
                    />
                    <button
                      type="button"
                      className="text-link min-h-11 justify-self-start"
                      aria-label={`Remove promise ${index + 1}`}
                      onClick={() =>
                        setForm({
                          ...form,
                          promises: form.promises.filter((_, at) => at !== index),
                        })
                      }
                    >
                      Remove
                    </button>
                  </div>
                ))}
                {form.promises.length < 6 && (
                  <button
                    type="button"
                    className="text-link min-h-11 font-semibold"
                    onClick={() =>
                      setForm({ ...form, promises: [...form.promises, EMPTY_PROMISE] })
                    }
                  >
                    Add a promise
                  </button>
                )}
                {problem(name)}
              </fieldset>
            );
          }
          const shared = {
            id: inputId,
            className: 'input mt-1',
            value: form.values[name] ?? '',
            onChange: (event: { target: { value: string } }) =>
              setForm({ ...form, values: { ...form.values, [name]: event.target.value } }),
            ...invalid(name),
          };
          return (
            <div key={name} className={kind === 'longText' ? 'sm:col-span-2' : ''}>
              <label htmlFor={inputId} className="block text-sm font-semibold">
                {label}
                {isRequired(recordType, name) && ' (needed)'}
              </label>
              {kind === 'longText' ? (
                <textarea rows={3} maxLength={500} {...shared} />
              ) : kind === 'choice' || kind === 'yesNo' ? (
                <select {...shared}>
                  {name !== 'category' && <option value="">Not stated</option>}
                  {Object.entries(options ?? { true: 'Yes', false: 'No' }).map(([value, text]) => (
                    <option key={value} value={value}>
                      {text}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type={kind === 'date' ? 'date' : kind === 'phone' ? 'tel' : 'text'}
                  inputMode={kind === 'number' ? 'numeric' : undefined}
                  {...shared}
                />
              )}
              {problem(name)}
            </div>
          );
        })}
      </div>

      <Problem text={error} />
      <div className="mt-6 flex flex-wrap items-center gap-5">
        <button type="submit" disabled={busy} className="block-button block-button-primary">
          {busy ? 'Saving' : saveLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="text-link min-h-11 font-medium"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}
