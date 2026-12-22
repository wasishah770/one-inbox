import type { MessageStatus, RecordStatus, TeamMember } from '@one-inbox/shared';

/** Yellow asks for something, red reports a problem, and grey only informs. */
const TONES = {
  act: 'bg-marker',
  alarm: 'bg-alarm/10 text-alarm',
  quiet: 'bg-ink/[0.07] text-pencil',
} as const;

const TAGS: Readonly<
  Record<
    MessageStatus | RecordStatus | TeamMember['state'],
    { readonly tone: keyof typeof TONES; readonly text: string }
  >
> = {
  RECEIVED: { tone: 'quiet', text: 'New' },
  PROCESSING: { tone: 'quiet', text: 'AI is reading' },
  NEEDS_INFO: { tone: 'act', text: 'Details missing' },
  AWAITING_REVIEW: { tone: 'act', text: 'Ready to check' },
  FAILED: { tone: 'alarm', text: 'Could not be read' },
  COMPLETED: { tone: 'quiet', text: 'Done' },
  OPEN: { tone: 'act', text: 'To do' },
  DONE: { tone: 'quiet', text: 'Done' },
  CANCELLED: { tone: 'alarm', text: 'Cancelled' },
  ACTIVE: { tone: 'quiet', text: 'Can log in' },
  INVITED: { tone: 'act', text: 'No password yet' },
  OFF: { tone: 'alarm', text: 'Switched off' },
};

export function Tag({ state, text }: { state: keyof typeof TAGS; text?: string | undefined }) {
  const tag = TAGS[state];
  return (
    <span
      className={`inline-block rounded-[4px] px-2 py-0.5 text-sm font-semibold whitespace-nowrap ${TONES[tag.tone]}`}
    >
      {text ?? tag.text}
    </span>
  );
}
