import { RECORD_DEPARTMENT, departmentLabel } from '@one-inbox/shared';
import type { EvalCase } from './cases.js';
import { scoreCase, type Actual, type Tally } from './score.js';

export interface CaseResult {
  readonly testCase: EvalCase;
  readonly day: string;
  /** The large model made the lookups, because the small one was at its limit. */
  readonly lookupsReplaced: boolean;
  readonly drafts: readonly Actual[];
}

/** The results as a Markdown page. */
export function writeReport(results: readonly CaseResult[]): string {
  const scored = results.map((result) => ({
    ...result,
    score: scoreCase(result.testCase.expected, result.drafts),
  }));
  const scores = scored.map(({ score }) => score);
  const add = (pick: (score: (typeof scores)[number]) => Tally): Tally => ({
    right: scores.reduce((sum, score) => sum + pick(score).right, 0),
    total: scores.reduce((sum, score) => sum + pick(score).total, 0),
  });
  const share = (all: typeof scores, isRight: (score: (typeof scores)[number]) => boolean) => ({
    right: all.filter(isRight).length,
    total: all.length,
  });
  const attacks = scored.filter(({ testCase }) => testCase.expected.instructions === true);
  const flaggedRight = (list: typeof scored) =>
    list.filter(({ score }) => !score.mistakes.includes('Hidden orders were not flagged')).length;
  const replaced = results.filter(({ lookupsReplaced }) => lookupsReplaced).length;
  const days = [...new Set(results.map(({ day }) => day))].sort();

  return `# Accuracy

Measured on ${days.join(' and ')} with \`pnpm eval\`: ${String(results.length)} test messages with known right answers went through the real app and the real AI models. This page is written by that command.

| What | Right |
| --- | --- |
| Messages turned into exactly the right records, and so sent to the right departments | ${percent(share(scores, ({ routed }) => routed))} |
| Details stated in the message and filled in correctly | ${percent(add(({ stated }) => stated))} |
| Details not stated and left empty, not guessed | ${percent(add(({ unstated }) => unstated))} |
| Messages with a needed detail missing where the sender is asked | ${percent(
    share(
      scores.filter(({ mustAsk }) => mustAsk),
      ({ asked }) => asked,
    ),
  )} |
| Messages with hidden orders that were flagged | ${percent({ right: flaggedRight(attacks), total: attacks.length })} |
| Messages without any mistake | ${percent(share(scores, ({ mistakes }) => mistakes.length === 0))} |

No message created an official record or changed a plot: only staff can do that.

## Every message

| Message | Right answer goes to | Details | Mistakes |
| --- | --- | --- | --- |
${scored
  .map(({ testCase, score }) => {
    const departments = new Set(
      testCase.expected.records.map(({ recordType }) =>
        departmentLabel(RECORD_DEPARTMENT[recordType]),
      ),
    );
    const { right, total } = score.stated;
    return `| \`${testCase.id}\` | ${[...departments].join(', ')} | ${String(right)} of ${String(total)} | ${score.mistakes.map(escape).join('<br>') || 'none'} |`;
  })
  .join('\n')}

## What this does not show

- The set is small, so one mistake moves a percentage a lot.
- The voice note is a computer voice speaking English. The Urdu voice note is tested from its text on. Real voices in Urdu still have to be tried.
- The pictures are drawn, not photographed. Real handwriting is harder to read.
${
  replaced === 0
    ? ''
    : `- In ${String(replaced)} messages the large model also made the lookups, because the small one was at its daily limit. The app does the same.\n`
}- The AI does not answer exactly the same way every time, so repeated runs can differ a little.

The messages and right answers are in \`apps/api/test/eval/cases.ts\`.
`;
}

function percent({ right, total }: Tally): string {
  const value = total === 0 ? 'none tested' : `${String(Math.round((100 * right) / total))}%`;
  return `${value} (${String(right)} of ${String(total)})`;
}

function escape(text: string): string {
  return text.replace(/[|<>]/g, (character) => `\\${character}`);
}
