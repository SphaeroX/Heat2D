/**
 * Passt die Zahl der (Super-)Schritte je Bild an das Frame-Zeitbudget an: gemessene GPU-Zeit eines
 * Bildes (Übermittlung bis onSubmittedWorkDone) über 110 % des Budgets → proportional verkleinern,
 * unter 70 % → um höchstens 25 % wachsen. Ergebnis immer in [1, maxSteps].
 */
export function adaptStepsPerFrame(
  current: number,
  frameMs: number,
  budgetMs: number,
  maxSteps: number,
): number {
  const clamp = (v: number) => Math.max(1, Math.min(maxSteps, v));
  if (!(frameMs > 0 && Number.isFinite(frameMs))) return clamp(current);
  if (frameMs > 1.1 * budgetMs) return clamp(Math.floor((current * budgetMs) / frameMs));
  if (frameMs < 0.7 * budgetMs) return clamp(Math.ceil(current * 1.25));
  return clamp(current);
}
