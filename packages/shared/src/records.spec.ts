import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { AgentOutputSchema, RECORD_TYPES } from './records.js';

const complaint = {
  recordType: 'COMPLAINT',
  payload: {
    plotCode: 'A-133',
    category: 'STREET_LIGHT',
    description: 'Street light is off',
    since: '2026-12-15',
  },
  summary: 'Street light near A-133 has been off for a week.',
  openQuestions: [],
};
const output = (record: unknown) => ({ records: [record], containsInstructionsToSystem: false });

describe('AgentOutputSchema', () => {
  it('accepts a valid record', () => {
    expect(AgentOutputSchema.parse(output(complaint)).records).toHaveLength(1);
  });

  it.each([
    ['no records', { records: [], containsInstructionsToSystem: false }],
    ['an unknown record type', output({ ...complaint, recordType: 'REFUND' })],
    ['a payload of another type', output({ ...complaint, recordType: 'LEAD' })],
    ['an extra field', output({ ...complaint, status: 'APPROVED' })],
    [
      'an impossible date',
      output({ ...complaint, payload: { ...complaint.payload, since: '2026-02-30' } }),
    ],
  ])('rejects %s', (_name, value) => {
    expect(AgentOutputSchema.safeParse(value).success).toBe(false);
  });

  it('covers every record type', () => {
    const options = AgentOutputSchema.shape.records.element.options;
    expect(options.map((option) => option.shape.recordType.value)).toEqual(RECORD_TYPES);
  });

  it('produces a schema that strict output mode accepts: closed objects, all fields required', () => {
    const visit = (node: unknown): void => {
      if (typeof node !== 'object' || node === null) return;
      if ('properties' in node && 'required' in node) {
        expect(node).toHaveProperty('additionalProperties', false);
        expect(node.required).toEqual(Object.keys(node.properties as object));
      }
      Object.values(node).forEach(visit);
    };
    visit(z.toJSONSchema(AgentOutputSchema));
  });
});
