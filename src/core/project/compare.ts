// Vergleichstabelle der Varianten (Task_52): Zeilen = Kennwerte aus den Ergebnissen, Spalten = Varianten; je
// Zelle Wert, Δ absolut und relativ zur Bezugsvariante, bester Wert je gewählter Richtung. Rein, ohne DOM und
// ohne Texte (Beschriftung macht die Oberfläche bzw. der Bericht). Grundlage für Vergleichsbericht (Task_54)
// und Optimierer (Task_55: Zielgröße = Zeilenschlüssel + Richtung).

import type { CaseResult, ResultLevel, ResultStatus } from "./results";

/** Richtung einer Zeile: kleiner ist besser, größer ist besser oder neutral (kein bester Wert). */
export type Direction = "min" | "max" | "neutral";
export type RowGroup = "field" | "body" | "sensor" | "balance" | "metric";
/** physikalische Größe der Zeile (SI: K, W/m, m/s; ratio = dimensionslos) */
export type RowQuantity = "temperature" | "power" | "speed" | "ratio";

export interface CompareEntry {
  id: string;
  name: string;
  status: ResultStatus;
  result?: CaseResult;
}

export interface CompareCell {
  id: string;
  /** SI-Wert; null = kein Ergebnis bzw. kein Wert */
  value: number | null;
  /** Wert − Bezugswert (SI); null ohne Wert oder Bezugswert */
  delta: number | null;
  /** Δ / |Bezugswert|; null, wenn der Bezugswert 0 ist oder fehlt */
  rel: number | null;
  best: boolean;
}

export interface CompareRow {
  /** stabiler Schlüssel, z. B. `field.max`, `body.<id>.max`, `sensor.<id>`, `balance.relError`, `metric.Ra` */
  key: string;
  group: RowGroup;
  /** Körper-/Sensorname bzw. Kennzahl (leer bei Feld/Bilanz) */
  name: string;
  /** Kennwert: max, mean, min, value, supplied, removed, relError … */
  stat: string;
  quantity: RowQuantity;
  direction: Direction;
  cells: CompareCell[];
  /** IDs mit bestem Wert (leer bei neutral) */
  best: string[];
}

export interface CompareCase {
  id: string;
  name: string;
  status: ResultStatus;
  /** Genauigkeitsampel des Ergebnisses (null ohne Ergebnis) */
  accuracy: ResultLevel | null;
  reference: boolean;
}

export interface CompareTable {
  /** ID der Bezugsvariante (null ohne Varianten) */
  reference: string | null;
  cases: CompareCase[];
  rows: CompareRow[];
}

export interface CompareOptions {
  /** Bezugsvariante (Standard und bei unbekannter ID: die erste gezeigte) */
  reference?: string;
  /** gezeigte Varianten in dieser Reihenfolge (Standard: alle) */
  ids?: readonly string[];
  /** Richtung je Zeilenschlüssel (Standard neutral) */
  directions?: Readonly<Record<string, Direction>>;
  /** Task_85: nur diese Kennwert-Gruppen (Standard: alle) */
  groups?: readonly RowGroup[];
  /** Task_85: nur diese Sensor-IDs in der Gruppe „sensor“ (Standard: alle) */
  sensors?: readonly string[];
}

interface RowSpec {
  key: string;
  group: RowGroup;
  name: string;
  stat: string;
  quantity: RowQuantity;
  get: (r: CaseResult) => number | null;
}

const SENSOR_QUANTITY: Record<string, RowQuantity> = { K: "temperature", "W/m": "power", "m/s": "speed" };

/** Zeilen eines Ergebnisses in fester Reihenfolge. */
function specsOf(r: CaseResult): RowSpec[] {
  const out: RowSpec[] = [];
  for (const stat of ["max", "mean", "min"] as const)
    out.push({
      key: `field.${stat}`,
      group: "field",
      name: "",
      stat,
      quantity: "temperature",
      get: (x) => x.field[stat],
    });
  for (const b of r.bodies)
    for (const stat of ["max", "mean"] as const)
      out.push({
        key: `body.${b.id}.${stat}`,
        group: "body",
        name: b.name,
        stat,
        quantity: "temperature",
        get: (x) => x.bodies.find((y) => y.id === b.id)?.[stat] ?? null,
      });
  for (const s of r.sensors)
    out.push({
      key: `sensor.${s.id}`,
      group: "sensor",
      name: s.name,
      stat: "value",
      quantity: SENSOR_QUANTITY[s.unit] ?? "ratio",
      get: (x) => x.sensors.find((y) => y.id === s.id)?.value ?? null,
    });
  if (r.balance) {
    out.push({
      key: "balance.supplied",
      group: "balance",
      name: "",
      stat: "supplied",
      quantity: "power",
      get: (x) => x.balance?.supplied ?? null,
    });
    out.push({
      key: "balance.removed",
      group: "balance",
      name: "",
      stat: "removed",
      quantity: "power",
      get: (x) => x.balance?.removed ?? null,
    });
    out.push({
      key: "balance.relError",
      group: "balance",
      name: "",
      stat: "relError",
      quantity: "ratio",
      get: (x) => x.balance?.relError ?? null,
    });
  }
  for (const m of r.metrics)
    out.push({
      key: `metric.${m.name}`,
      group: "metric",
      name: m.name,
      stat: "value",
      quantity: m.name === "umax" ? "speed" : "ratio",
      get: (x) => x.metrics.find((y) => y.name === m.name)?.value ?? null,
    });
  return out;
}

/**
 * Kennwert einer Zeile (`field.max`, `body.<id>.mean`, `sensor.<id>` …) für ein Ergebnis – dieselbe Definition
 * wie in der Vergleichstabelle (Zielgröße des Optimierers, Task_55); null, wenn es die Zeile nicht gibt.
 */
export function rowValue(r: CaseResult, key: string): { value: number | null; quantity: RowQuantity } | null {
  const s = specsOf(r).find((x) => x.key === key);
  return s ? { value: s.get(r), quantity: s.quantity } : null;
}

/** Beschreibung einer Zeile (Gruppe, Name, Kennwert, Größe) für ein einzelnes Ergebnis; unbekannt → null. */
export function rowMeta(
  r: CaseResult,
  key: string,
): Pick<CompareRow, "key" | "group" | "name" | "stat" | "quantity"> | null {
  const s = specsOf(r).find((x) => x.key === key);
  return s ? { key: s.key, group: s.group, name: s.name, stat: s.stat, quantity: s.quantity } : null;
}

/** Vergleichstabelle der gezeigten Varianten. */
export function compareTable(entries: readonly CompareEntry[], opts: CompareOptions = {}): CompareTable {
  const shown = opts.ids
    ? opts.ids.map((id) => entries.find((e) => e.id === id)).filter((e): e is CompareEntry => !!e)
    : [...entries];
  const reference = shown.find((e) => e.id === opts.reference)?.id ?? shown[0]?.id ?? null;
  // Zeilen: Vereinigung in Variantenreihenfolge, Bezugsvariante zuerst (ihre Namen gelten)
  const order = [...shown].sort((a, b) => Number(b.id === reference) - Number(a.id === reference));
  const specs = new Map<string, RowSpec>();
  for (const e of order)
    if (e.result) for (const s of specsOf(e.result)) if (!specs.has(s.key)) specs.set(s.key, s);
  const rank = (s: RowSpec) => ["field", "body", "sensor", "balance", "metric"].indexOf(s.group);
  const keys = [...specs.values()]
    .filter((s) => !opts.groups || opts.groups.includes(s.group))
    .filter((s) => s.group !== "sensor" || !opts.sensors || opts.sensors.includes(s.key.slice(7)))
    .sort((a, b) => rank(a) - rank(b))
    .map((s) => s.key);
  const ref = shown.find((e) => e.id === reference);
  const rows = keys.map((key): CompareRow => {
    const s = specs.get(key) as RowSpec;
    const direction = opts.directions?.[key] ?? "neutral";
    const refValue = ref?.result ? s.get(ref.result) : null;
    const cells: CompareCell[] = shown.map((e) => {
      const value = e.result ? s.get(e.result) : null;
      const delta = value !== null && refValue !== null ? value - refValue : null;
      const rel = delta !== null && refValue !== null && refValue !== 0 ? delta / Math.abs(refValue) : null;
      return { id: e.id, value, delta, rel, best: false };
    });
    const vals = cells.map((c) => c.value).filter((v): v is number => v !== null);
    let best: string[] = [];
    if (direction !== "neutral" && vals.length > 0) {
      const target = direction === "min" ? Math.min(...vals) : Math.max(...vals);
      best = cells.filter((c) => c.value === target).map((c) => c.id);
      for (const c of cells) c.best = best.includes(c.id);
    }
    return { key, group: s.group, name: s.name, stat: s.stat, quantity: s.quantity, direction, cells, best };
  });
  return {
    reference,
    cases: shown.map((e) => ({
      id: e.id,
      name: e.name,
      status: e.status,
      accuracy: e.result ? e.result.accuracy.level : null,
      reference: e.id === reference,
    })),
    rows,
  };
}

/**
 * Reihenfolge der Varianten nach einer Zeile: Standard „beste zuerst“ (Richtung der Zeile; neutral wie „asc“ bei
 * min, „desc“ bei max), ausdrücklich auf- oder absteigend; ohne Wert zuletzt; sonst stabil.
 */
export function sortCases(t: CompareTable, key: string, order?: "asc" | "desc"): string[] {
  const ids = t.cases.map((c) => c.id);
  const row = t.rows.find((r) => r.key === key);
  if (!row) return ids;
  const dir = order ?? (row.direction === "max" ? "desc" : "asc");
  const sign = dir === "asc" ? 1 : -1;
  return row.cells
    .map((c, i) => ({ c, i }))
    .sort((a, b) => {
      if (a.c.value === null || b.c.value === null)
        return a.c.value === b.c.value ? a.i - b.i : a.c.value === null ? 1 : -1;
      return sign * (a.c.value - b.c.value) || a.i - b.i;
    })
    .map((x) => x.c.id);
}

const SI_UNIT: Record<RowQuantity, string> = { temperature: "K", power: "W/m", speed: "m/s", ratio: "" };

export interface CompareCsvOptions {
  /** Spaltenname je Variante */
  caseName: (id: string) => string;
  /** Beschriftung der Zeile (Standard: Schlüssel) */
  label?: (r: CompareRow) => string;
  /** Einheit der Zeile (Standard: SI) */
  unit?: (r: CompareRow) => string;
  /** Umrechnung SI → Anzeige (affin; Δ = value(v) − value(Bezug)) */
  value?: (r: CompareRow, si: number) => number;
  /** Kopfzeilen-Texte */
  header?: { key: string; quantity: string; unit: string; delta: string; rel: string };
}

const csvCell = (s: string) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const csvNum = (v: number | null) => (v === null ? "" : String(Number(v.toPrecision(10))));

/**
 * Tabelle als CSV (Komma, Punkt als Dezimalzeichen, ohne BOM, Zeilenende `\n`): je Zeile Kennwert, Größe,
 * Einheit, Wert je Variante, danach Δ und Δ % (relativ, in Prozent) je Variante außer dem Bezug.
 */
export function compareCsv(t: CompareTable, o: CompareCsvOptions): string {
  const h = o.header ?? { key: "key", quantity: "quantity", unit: "unit", delta: "Δ", rel: "Δ%" };
  const others = t.cases.filter((c) => !c.reference);
  const head = [
    h.key,
    h.quantity,
    h.unit,
    ...t.cases.map((c) => o.caseName(c.id)),
    ...others.flatMap((c) => [`${h.delta} ${o.caseName(c.id)}`, `${h.rel} ${o.caseName(c.id)}`]),
  ];
  const lines = [head.map(csvCell).join(",")];
  for (const r of t.rows) {
    const conv = (v: number | null) => (v === null ? null : o.value ? o.value(r, v) : v);
    const refCell = r.cells.find((c) => c.id === t.reference);
    const refShown = conv(refCell?.value ?? null);
    const values = r.cells.map((c) => csvNum(conv(c.value)));
    const deltas = others.flatMap((c) => {
      const cell = r.cells.find((x) => x.id === c.id);
      const v = conv(cell?.value ?? null);
      const d = v !== null && refShown !== null ? v - refShown : null;
      return [csvNum(d), csvNum(cell?.rel == null ? null : 100 * cell.rel)];
    });
    lines.push(
      [
        csvCell(o.label ? o.label(r) : r.key),
        r.quantity,
        csvCell(o.unit ? o.unit(r) : SI_UNIT[r.quantity]),
        ...values,
        ...deltas,
      ].join(","),
    );
  }
  return `${lines.join("\n")}\n`;
}
