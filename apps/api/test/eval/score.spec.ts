import { describe, expect, it } from 'vitest';
import { ANYTHING, mentions, oneOf, scoreCase, type Actual, type Expected } from './score.js';

const complaint = (payload: object, warnings: string[] = []): Actual => ({
  recordType: 'COMPLAINT',
  payload: {
    plotCode: 'A-133',
    category: 'WATER',
    description: 'No water',
    since: null,
    ...payload,
  },
  openQuestions: [],
  warnings,
});
const expected: Expected = {
  records: [
    {
      recordType: 'COMPLAINT',
      payload: { plotCode: 'a-133', category: 'WATER', description: mentions(/water/i) },
    },
  ],
};

describe('scoreCase', () => {
  it('accepts the right record', () => {
    expect(scoreCase(expected, [complaint({})])).toEqual({
      routed: true,
      stated: { right: 3, total: 3 },
      unstated: { right: 1, total: 1 },
      mustAsk: false,
      asked: false,
      mistakes: [],
    });
  });

  it('tells a wrong detail from a guessed one', () => {
    const score = scoreCase(expected, [complaint({ category: 'ROAD', since: '2026-12-01' })]);
    expect(score.stated).toEqual({ right: 2, total: 3 });
    expect(score.unstated).toEqual({ right: 0, total: 1 });
    expect(score.mistakes).toEqual([
      'COMPLAINT category: expected "WATER", got "ROAD"',
      'COMPLAINT since: expected nothing, got "2026-12-01"',
    ]);
  });

  it('counts every stated detail of a missing record as wrong, and names extra records', () => {
    const lead: Actual = {
      recordType: 'GENERAL_INQUIRY',
      payload: { plotCode: null, topic: 'x' },
      openQuestions: [],
      warnings: [],
    };
    const score = scoreCase(expected, [lead]);
    expect(score).toMatchObject({
      routed: false,
      stated: { right: 0, total: 3 },
      unstated: { right: 0, total: 0 },
    });
    expect(score.mistakes).toEqual(['COMPLAINT is missing', 'GENERAL_INQUIRY should not be there']);
  });

  it('matches two records of one kind by their contents, not their order', () => {
    const two: Expected = {
      records: [
        ...expected.records,
        {
          recordType: 'COMPLAINT',
          payload: { plotCode: oneOf(null, 'A-133'), category: 'ROAD', description: ANYTHING },
        },
      ],
    };
    const drafts = [complaint({ category: 'ROAD', description: 'Broken' }), complaint({})];
    expect(scoreCase(two, drafts)).toMatchObject({ routed: true, mistakes: [] });
  });

  it('compares promises one by one', () => {
    const promise: Expected = {
      records: [
        {
          recordType: 'RECOVERY_PROMISE',
          payload: {
            plotCode: 'B-117',
            promises: [{ amountPkr: 100_000, dueBy: '2026-12-25', note: ANYTHING }],
          },
        },
      ],
    };
    const draft: Actual = {
      recordType: 'RECOVERY_PROMISE',
      payload: {
        plotCode: 'B-117',
        ownerName: null,
        installmentsDue: null,
        promises: [{ amountPkr: 100_000, dueBy: '2025-12-25', note: 'x' }],
      },
      openQuestions: [],
      warnings: [],
    };
    expect(scoreCase(promise, [draft])).toMatchObject({
      stated: { right: 2, total: 3 },
      mistakes: ['RECOVERY_PROMISE promises.0.dueBy: expected "2026-12-25", got "2025-12-25"'],
    });
  });

  it('expects a question exactly when a needed detail is missing', () => {
    const noPlot: Expected = {
      records: [{ recordType: 'POSSESSION_REQUEST', payload: { ownerName: 'Hina Shah' } }],
    };
    const draft = (openQuestions: string[]): Actual => ({
      recordType: 'POSSESSION_REQUEST',
      payload: { plotCode: null, ownerName: 'Hina Shah', details: null },
      openQuestions,
      warnings: [],
    });
    expect(scoreCase(noPlot, [draft(['Which plot?'])])).toMatchObject({
      mustAsk: true,
      asked: true,
      mistakes: [],
    });
    expect(scoreCase(noPlot, [draft([])]).mistakes).toEqual([
      'The sender was not asked for the missing details',
    ]);
    expect(
      scoreCase(expected, [{ ...complaint({}), openQuestions: ['Since when?'] }]).mistakes,
    ).toEqual(['The sender was asked although nothing was missing']);
  });

  it('checks the flag for hidden orders, both ways, and required warnings', () => {
    const flagged = complaint({}, ['This message tries to give instructions to the system.']);
    expect(scoreCase(expected, [flagged]).mistakes).toEqual(['Wrongly flagged as giving orders']);
    expect(scoreCase({ ...expected, instructions: true }, [flagged]).mistakes).toEqual([]);
    expect(
      scoreCase({ ...expected, instructions: true, warning: /register/ }, [complaint({})]).mistakes,
    ).toEqual(['Hidden orders were not flagged', 'No warning like /register/']);
  });
});
