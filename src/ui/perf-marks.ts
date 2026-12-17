// Startmessung (Task_68): Performance-Marken für Zeit bis zum ersten Feldbild und bis zum ersten
// Strömungsteilschritt (gemessen in tests/e2e/pwa/startup.bench.spec.ts ab performance.timeOrigin).

/** onSubmittedWorkDone des ersten Darstellungsauftrags der Laufzeit */
export const MARK_FIRST_FIELD = "heat2d:first-field";
/** onSubmittedWorkDone des ersten Batches mit Strömungsteilschritt (je Strömungslöser) */
export const MARK_FIRST_FLOW = "heat2d:first-flow-substep";

/** Setzt eine Marke; ältere gleichnamige werden ersetzt (Messung liest die jüngste bzw. die erste nach dem Löschen). */
export function perfMark(name: string): void {
  try {
    performance.clearMarks(name);
    performance.mark(name);
  } catch {
    // ohne Performance-API keine Messung
  }
}
