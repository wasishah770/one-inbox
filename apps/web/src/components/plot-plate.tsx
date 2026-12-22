/** The number of a plot as it hangs on the gate, or the empty place when none was named. */
export function PlotPlate({ code, large = false }: { code: string | null; large?: boolean }) {
  return (
    <span className={`plate ${large ? 'plate-large' : ''} ${code === null ? 'plate-empty' : ''}`}>
      {code ?? 'no plot'}
    </span>
  );
}
