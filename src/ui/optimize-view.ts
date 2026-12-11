// Dialog „Optimieren“ (Task_55): reine Hilfen ohne DOM – Auswahl der Stellgrößen und Zielgrößen aus der Szene,
// Vorschlag der Grenzen, Verlaufsgraph, Antwortkurve und -karte der Parameterstudie. Gestaltung: docs/design.md,
// „Optimieren“.
import type { OptimizeEntry } from "../api/optimize-run";
import { type Binding, checkBinding, currentValue, type MaterialField } from "../core/optimize/bindings";
import type { Sense } from "../core/optimize/types";
import { sceneSensors } from "../core/scene/sensors";
import type { SceneDocument, Side } from "../core/scene/types";

export type TargetKind = Binding["kind"];

export interface TargetChoice {
  /** stabiler Schlüssel, z. B. `x:<Form>`, `boundary:<Seite>:<Feld>`, `materialValue:<Material>:<Feld>` */
  id: string;
  binding: Binding;
  kind: TargetKind;
  /** Name der Form bzw. des Materials, Seite des Rands */
  name: string;
  /** Feld bei Rand und Materialwert */
  field?: string;
}

const SHAPE_KINDS = [
  "x",
  "y",
  "width",
  "height",
  "rotation",
  "scale",
  "power",
  "temperature",
  "wall",
  "fillLevel",
  "material",
] as const;
const SIDES: readonly Side[] = ["west", "east", "south", "north"];
const MATERIAL_FIELDS: readonly MaterialField[] = ["k", "rho", "cp"];

const fits = (doc: SceneDocument, b: Binding) => {
  try {
    checkBinding(doc, b);
    return true;
  } catch {
    return false;
  }
};

/** Stellgrößen, die zur Szene passen (gesperrte Eigenschaften und unpassende Rollen fehlen). */
export function targetChoices(doc: SceneDocument): TargetChoice[] {
  const out: TargetChoice[] = [];
  const options = Object.keys(doc.materials);
  for (const s of doc.shapes)
    for (const kind of SHAPE_KINDS) {
      const binding: Binding =
        kind === "x" || kind === "y"
          ? { kind, shapes: [s.id] }
          : kind === "material"
            ? { kind, shapes: [s.id], options }
            : { kind, shape: s.id };
      if (fits(doc, binding)) out.push({ id: `${kind}:${s.id}`, binding, kind, name: s.name });
    }
  for (const side of SIDES)
    for (const field of ["T", "h", "Tinf"] as const) {
      const binding: Binding = { kind: "boundary", side, field };
      if (fits(doc, binding))
        out.push({ id: `boundary:${side}:${field}`, binding, kind: "boundary", name: side, field });
    }
  for (const [key, m] of Object.entries(doc.materials))
    for (const field of MATERIAL_FIELDS)
      out.push({
        id: `materialValue:${key}:${field}`,
        binding: { kind: "materialValue", material: key, field },
        kind: "materialValue",
        name: m.name,
        field,
      });
  return out;
}

const around = (v: number) => (v > 0 ? { lo: 0.5 * v, hi: 1.5 * v } : { lo: 0, hi: 1 });

/** Vorschlag der Grenzen ± um den aktuellen Wert (Lage: ±¼ des Gebiets, im Gebiet; Größen > 0). */
export function suggestRange(doc: SceneDocument, b: Binding): { lo: number; hi: number } {
  const v = currentValue(doc, b);
  switch (b.kind) {
    case "x":
    case "y": {
      const L = b.kind === "x" ? doc.domain.width : doc.domain.height;
      return { lo: Math.max(0, v - L / 4), hi: Math.min(L, v + L / 4) };
    }
    case "rotation":
      return { lo: v - Math.PI / 4, hi: v + Math.PI / 4 };
    case "scale":
      return { lo: 0.5, hi: 1.5 };
    case "fillLevel":
      return { lo: 0, hi: 1 };
    case "material":
      return { lo: 0, hi: b.options.length - 1 };
    case "temperature":
      return { lo: v - 20, hi: v + 20 };
    case "boundary":
      return b.field === "h" ? around(v) : { lo: v - 20, hi: v + 20 };
    default:
      return around(v);
  }
}

export interface ObjectiveChoice {
  key: string;
  group: "field" | "body" | "sensor" | "balance";
  /** Name des Körpers bzw. Sensors */
  name: string;
  stat: string;
}

/** Zielgrößen = Zeilen der Vergleichstabelle, die die Szene liefern kann (Kennzahlen erst nach einem Lauf). */
export function objectiveChoices(doc: SceneDocument): ObjectiveChoice[] {
  const out: ObjectiveChoice[] = (["max", "mean", "min"] as const).map((stat) => ({
    key: `field.${stat}`,
    group: "field",
    name: "",
    stat,
  }));
  for (const s of doc.shapes)
    for (const stat of ["max", "mean"] as const)
      out.push({ key: `body.${s.id}.${stat}`, group: "body", name: s.name, stat });
  for (const s of sceneSensors(doc))
    out.push({ key: `sensor.${s.id}`, group: "sensor", name: s.name, stat: "value" });
  for (const stat of ["supplied", "removed", "relError"] as const)
    out.push({ key: `balance.${stat}`, group: "balance", name: "", stat });
  return out;
}

const f2 = (v: number) => String(+v.toFixed(2));

export interface HistoryPoint {
  n: number;
  x: number;
  y: number;
  invalid: boolean;
  /** neuer bester Punkt */
  isBest: boolean;
}

/**
 * Verlaufsgraph: Zielwert je Auswertung (x = laufende Nummer), bester bisher als Treppe (`best`, SVG-Pfad).
 * y wächst nach unten; größere Werte liegen oben. Ungültige Auswertungen sitzen auf der Grundlinie.
 */
export function historyPlot(
  evals: readonly OptimizeEntry[],
  o: { width: number; height: number; sense: Sense },
): { points: HistoryPoint[]; best: string; range: [number, number] | null } {
  const vals = evals.filter((e) => !e.invalid && e.value !== null).map((e) => e.value as number);
  if (evals.length === 0 || vals.length === 0)
    return {
      points: evals.map((e, i) => ({
        n: e.n,
        x: xAt(i, evals.length, o.width),
        y: o.height,
        invalid: true,
        isBest: false,
      })),
      best: "",
      range: null,
    };
  const lo = Math.min(...vals);
  const hi = Math.max(...vals);
  const yOf = (v: number) => (hi > lo ? o.height * (1 - (v - lo) / (hi - lo)) : o.height / 2);
  const byN = new Map(evals.map((e) => [e.n, e]));
  const points = evals.map((e, i) => ({
    n: e.n,
    x: xAt(i, evals.length, o.width),
    y: e.invalid || e.value === null ? o.height : yOf(e.value),
    invalid: e.invalid || e.value === null,
    isBest: e.bestSoFar === e.n && !e.invalid,
  }));
  let d = "";
  let last: number | null = null;
  evals.forEach((e, i) => {
    const b = byN.get(e.bestSoFar);
    if (!b || b.invalid || b.value === null) return;
    const y = yOf(b.value);
    const x = xAt(i, evals.length, o.width);
    if (last === null) d = `M${f2(x)} ${f2(y)}`;
    else if (y !== last) d += `H${f2(x)}V${f2(y)}`;
    last = y;
  });
  if (d) d += `H${f2(o.width)}`;
  return { points, best: d, range: [lo, hi] };
}

const xAt = (i: number, count: number, width: number) => (count > 1 ? (i * width) / (count - 1) : width / 2);

/** Antwortkurve einer Stellgröße (Studie mit 1 Größe): gültige Punkte nach x sortiert, SVG-Pfad. */
export function responseCurve(
  evals: readonly OptimizeEntry[],
  index: number,
  o: { width: number; height: number },
): {
  points: { n: number; x: number; y: number }[];
  path: string;
  xRange: [number, number];
  yRange: [number, number];
} {
  const ok = evals
    .filter((e) => !e.invalid && e.value !== null)
    .map((e) => ({ n: e.n, v: e.x[index] as number, f: e.value as number }))
    .sort((a, b) => a.v - b.v || a.n - b.n);
  if (ok.length === 0) return { points: [], path: "", xRange: [0, 0], yRange: [0, 0] };
  const x0 = (ok[0] as { v: number }).v;
  const x1 = (ok[ok.length - 1] as { v: number }).v;
  const y0 = Math.min(...ok.map((p) => p.f));
  const y1 = Math.max(...ok.map((p) => p.f));
  const points = ok.map((p) => ({
    n: p.n,
    x: x1 > x0 ? ((p.v - x0) / (x1 - x0)) * o.width : o.width / 2,
    y: y1 > y0 ? o.height * (1 - (p.f - y0) / (y1 - y0)) : o.height / 2,
  }));
  const path = points.map((p, i) => `${i === 0 ? "M" : "L"}${f2(p.x)} ${f2(p.y)}`).join("");
  return { points, path, xRange: [x0, x1], yRange: [y0, y1] };
}

/** Antwortkarte zweier Stellgrößen (Studie): Zellen je Stufenkombination, t = Wert auf 0…1 (null = Lücke). */
export function responseMap(
  evals: readonly OptimizeEntry[],
  axes: readonly [number, number],
): {
  xs: number[];
  ys: number[];
  cells: { i: number; j: number; t: number | null; n: number }[];
  range: [number, number] | null;
} {
  const [a, b] = axes;
  const xs = [...new Set(evals.map((e) => e.x[a] as number))].sort((p, q) => p - q);
  const ys = [...new Set(evals.map((e) => e.x[b] as number))].sort((p, q) => p - q);
  const vals = evals.filter((e) => !e.invalid && e.value !== null).map((e) => e.value as number);
  const lo = vals.length ? Math.min(...vals) : 0;
  const hi = vals.length ? Math.max(...vals) : 0;
  const cells = evals.map((e) => ({
    i: xs.indexOf(e.x[a] as number),
    j: ys.indexOf(e.x[b] as number),
    t: e.invalid || e.value === null ? null : hi > lo ? (e.value - lo) / (hi - lo) : 0.5,
    n: e.n,
  }));
  return { xs, ys, cells, range: vals.length ? [lo, hi] : null };
}
