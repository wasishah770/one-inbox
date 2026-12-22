/** What went wrong with the last action, announced to screen readers. */
export function Problem({ text }: { text: string | null }) {
  if (text === null) return null;
  return (
    <p role="alert" className="mt-4 font-medium text-alarm">
      {text}
    </p>
  );
}
