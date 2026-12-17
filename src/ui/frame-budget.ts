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

/** GPU-Zeit je Rechen-Batch, auf die die Schrittzahl strömender Szenen geregelt wird (Task_66), ms. */
export const BATCH_BUDGET_MS = 5;
/** höchstens so viele Rechen-Batches gleichzeitig unterwegs (Task_66; genügt, damit die Aufzeichnung überlappt) */
export const MAX_IN_FLIGHT = 2;

/** Ausgegebener Batch (Epoche zum Erkennen veralteter Rückmeldungen, Zeitpunkt der Übermittlung). */
export interface BatchTicket {
  readonly epoch: number;
  readonly submitAt: number;
}

/**
 * Buchhaltung der Rechen-Batches (Task_66): Aufträge unterwegs, Epoche (Löserwechsel verwirft ausstehende
 * Rückmeldungen) und GPU-Belegung aus der Wanduhr als Rückfall ohne `timestamp-query`: Ende minus
 * max(Übermittlung, Ende des vorigen Batches) – Wartezeit hinter dem vorigen Auftrag zählt nicht.
 */
export class BatchPacer {
  inFlight = 0;
  private epoch = 0;
  private lastDone = Number.NEGATIVE_INFINITY;

  canIssue(limit = MAX_IN_FLIGHT): boolean {
    return this.inFlight < limit;
  }

  issue(now: number): BatchTicket {
    this.inFlight++;
    return { epoch: this.epoch, submitAt: now };
  }

  /** Rückmeldung eines Batches; null, wenn er zu einer früheren Epoche gehört. @returns Belegung in ms */
  done(t: BatchTicket, now: number): number | null {
    if (t.epoch !== this.epoch) return null;
    this.inFlight = Math.max(0, this.inFlight - 1);
    const start = Math.max(t.submitAt, this.lastDone);
    this.lastDone = now;
    return Math.max(0, now - start);
  }

  /** Neue Epoche (neuer Löser, Geräteverlust): ausstehende Batches zählen nicht mehr. */
  reset(): void {
    this.epoch++;
    this.inFlight = 0;
    this.lastDone = Number.NEGATIVE_INFINITY;
  }
}

/** Batch „schwer“: GPU-Zeit über dem Doppelten seines Budgets (schon der kleinste Batch passt nicht hinein). */
export function isHeavyBatch(gpuMs: number, budgetMs: number): boolean {
  return gpuMs > 2 * budgetMs;
}

/**
 * Grenzen der Rechen-Batches (Task_66): normal zwei unterwegs und Verketten (strömende Szenen); mit Thermostaten
 * einer unterwegs (Regelkreis über zurückgelesene Sensoren); nach einem schweren Batch wie vor Task_66 einer
 * unterwegs und ein Batch je Bild (Überlappen brächte dort wenig, verlängerte aber die Bildlatenz).
 */
export function batchLimits(o: { heavy: boolean; thermostats: boolean }): {
  inFlight: number;
  chain: boolean;
} {
  if (o.heavy) return { inFlight: 1, chain: false };
  return { inFlight: o.thermostats ? 1 : MAX_IN_FLIGHT, chain: true };
}

/** Mindestabstand der schweren Statistik an die Oberfläche (Task_67): 15 Hz, ms. */
export const HEAVY_STATS_MS = 1000 / 15;

/**
 * Takt der schweren Statistik (Task_67): Energie, Sensoren, Feldstatistik, Bilanz und Verlauf gehen höchstens alle
 * `intervalMs` an die Oberfläche; Zeit, Schritte und Partikel laufen je Bild über den leichten Weg. Eine
 * zurückgehaltene Anforderung wird spätestens nach einem Intervall nachgeliefert (`due` im nächsten Bild), damit
 * der letzte Stand immer ankommt.
 */
export class StatsThrottle {
  private last = Number.NEGATIVE_INFINITY;
  private pending = false;

  constructor(private readonly intervalMs = HEAVY_STATS_MS) {}

  /** Schwere Statistik gewünscht: true = jetzt melden; sonst für den Nachlauf vorgemerkt. */
  request(now: number): boolean {
    if (now - this.last >= this.intervalMs) {
      this.mark(now);
      return true;
    }
    this.pending = true;
    return false;
  }

  /** Neue schwere Werte liegen vor (Sensorlesung, Feldstatistik): im nächsten fälligen Bild melden. */
  want(): void {
    this.pending = true;
  }

  /** Je Bild: true, wenn eine vorgemerkte Meldung fällig ist (dann gilt sie als gemeldet). */
  due(now: number): boolean {
    if (!this.pending || now - this.last < this.intervalMs) return false;
    this.mark(now);
    return true;
  }

  /** Eine Meldung ist erfolgt (auch ausdrücklich, z. B. nach Bedienung): Intervall neu, Nachlauf erledigt. */
  mark(now: number): void {
    this.last = now;
    this.pending = false;
  }

  reset(): void {
    this.last = Number.NEGATIVE_INFINITY;
    this.pending = false;
  }
}
