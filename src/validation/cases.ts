// Validierungsgalerie (Task_21): alle Benchmarks als Fälle mit Sollwert, Quelle, Toleranz und Lauf. Die Läufe
// sind dieselben Funktionen wie in der Testsuite (*.bench.test.ts, heat-implicit, view-factors); die Sollwerte
// stammen aus ./references.ts. In der App laufen sie auf dem GPU-Gerät der Anwendung.

import type { AccuracyMode } from "../sim/modes";
import { conjugateWall, deVahlDavis, type RunControl, rayleighBenard } from "./convection";
import { dfgCylinder, liddrivenCavity } from "./flow";
import {
  bottomHeatFlow,
  evaluateCase1,
  evaluateCase2,
  fall1Text,
  fall2Text,
  solveIsoScene,
} from "./iso10211";
import { runLockExchangeGpu } from "./lock-exchange";
import { parallelPlatesF } from "./radiation";
import {
  BOTELLA_PSI,
  CASE1_REF,
  CASE2_BOTTOM,
  CASE2_POINTS,
  CASE2_Q,
  DFG_CD_MAX,
  DFG_ST,
  HARTEL_FR,
  HORTMANN,
  HOTTEL_PARALLEL,
  ISO_TOL_Q,
  ISO_TOL_T,
  RB_CRITICAL,
} from "./references";

export interface Tolerance {
  /** relative Abweichung |x − Soll|/|Soll| */
  rel?: number;
  /** absolute Abweichung |x − Soll| */
  abs?: number;
  /** Bedingung x < Wert */
  below?: number;
  /** Bedingung x > Wert */
  above?: number;
}

export interface CaseContext extends RunControl {
  device: GPUDevice | null;
  mode: AccuracyMode;
}

export interface CaseRun {
  measured: number;
  /** weitere Kennwerte für die Anzeige */
  detail?: string;
  /** zusätzliche Bedingung des Falls (z. B. zweite Kenngröße); fehlt = nur Toleranz */
  extraOk?: boolean;
}

export type CaseGroup = "conduction" | "convection" | "flow" | "radiation";

export interface ValidationCase {
  id: string;
  group: CaseGroup;
  title: { de: string; en: string };
  quantity: { de: string; en: string };
  unit: string;
  target: number;
  tol: Tolerance;
  /** abweichende Toleranz je Modus (wie die Testsuite) */
  modeTol?: Partial<Record<AccuracyMode, Tolerance>>;
  /** Kennwert ist eine größte Abweichung (Soll 0): Anzeige „≤ Toleranz“ */
  maxDeviation?: boolean;
  /** Schlüssel in SOURCES */
  source: string;
  /** braucht WebGPU */
  gpu: boolean;
  /** ungefähre Laufzeit auf der Entwicklungs-GPU */
  estimate: string;
  /** Lauffunktion der Testsuite, die der Fall nutzt (Identitätsprüfung) */
  uses: (...args: never[]) => unknown;
  run(ctx: CaseContext): Promise<CaseRun>;
}

export interface Judgement {
  ok: boolean;
  deviation: number;
  relative: number;
}

/** Toleranz des Falls im Modus (Testsuite: z. B. de Vahl Davis Genau 1 %, Interaktiv 5 %). */
export function tolFor(c: Pick<ValidationCase, "tol" | "modeTol">, mode: AccuracyMode): Tolerance {
  return c.modeTol?.[mode] ?? c.tol;
}

/** Ampel eines Messwerts gegen Sollwert und Toleranz. */
export function judge(c: { target: number; tol: Tolerance }, measured: number): Judgement {
  const deviation = measured - c.target;
  const relative = c.target !== 0 ? Math.abs(deviation) / Math.abs(c.target) : Number.NaN;
  let ok = Number.isFinite(measured);
  const t = c.tol;
  if (t.rel !== undefined) ok &&= Math.abs(deviation) <= t.rel * Math.abs(c.target);
  if (t.abs !== undefined) ok &&= Math.abs(deviation) <= t.abs;
  if (t.below !== undefined) ok &&= measured < t.below;
  if (t.above !== undefined) ok &&= measured > t.above;
  return { ok, deviation, relative };
}

const need = (ctx: CaseContext): GPUDevice => {
  if (!ctx.device) throw new Error("nur mit WebGPU prüfbar");
  return ctx.device;
};

/** de Vahl Davis: Auflösung und Toleranz je Modus (wie die Testsuite). */
const DVD_N: Record<number, Record<AccuracyMode, number>> = {
  1e4: { accurate: 64, interactive: 32 },
  1e5: { accurate: 128, interactive: 64 },
  1e6: { accurate: 256, interactive: 128 },
};

function dvdCase(ra: number, estimate: string): ValidationCase {
  return {
    id: `dvd-${ra.toExponential(0).replace("+", "")}`,
    group: "convection",
    title: {
      de: `de Vahl Davis Ra = 10^${Math.log10(ra)}`,
      en: `de Vahl Davis Ra = 10^${Math.log10(ra)}`,
    },
    quantity: { de: "mittlere Nusselt-Zahl, heiße Wand", en: "mean Nusselt number, hot wall" },
    unit: "",
    target: HORTMANN[ra] as number,
    // Toleranz wie die Testsuite: Genau 1 %, Interaktiv 5 % (gröberes Gitter)
    tol: { rel: 0.01 },
    modeTol: { interactive: { rel: 0.05 } },
    source: "hortmann",
    gpu: true,
    estimate,
    uses: deVahlDavis,
    async run(ctx) {
      const n = DVD_N[ra]?.[ctx.mode] ?? 64;
      const r = await deVahlDavis(need(ctx), ra, n, ctx.mode, ctx);
      return { measured: r.nu, detail: `${n}², Nu Ost ${r.east.toFixed(4)}` };
    },
  };
}

function rbCase(ra: number): ValidationCase {
  const grows = ra > RB_CRITICAL;
  return {
    id: `rb-${ra}`,
    group: "convection",
    title: { de: `Rayleigh-Bénard Ra = ${ra}`, en: `Rayleigh–Bénard Ra = ${ra}` },
    quantity: {
      de: `Amplitudenverhältnis (${grows ? "wächst" : "klingt ab"}, Ra_c = 1707,76)`,
      en: `amplitude ratio (${grows ? "grows" : "decays"}, Ra_c = 1707.76)`,
    },
    unit: "",
    target: 1,
    tol: grows ? { above: 1.05 } : { below: 0.95 },
    source: "rayleighBenard",
    gpu: true,
    estimate: "≈ 30 s",
    uses: rayleighBenard,
    async run(ctx) {
      const r = await rayleighBenard(need(ctx), ra, ctx);
      return { measured: r.ratio, detail: `|v| ${r.a1.toExponential(2)} → ${r.a2.toExponential(2)}` };
    },
  };
}

export const VALIDATION_CASES: readonly ValidationCase[] = [
  {
    id: "iso-1",
    group: "conduction",
    title: { de: "ISO 10211 Fall 1", en: "ISO 10211 case 1" },
    quantity: {
      de: "größte Abweichung der 28 Normpunkte",
      en: "largest deviation of the 28 reference points",
    },
    unit: "K",
    target: 0,
    tol: { abs: ISO_TOL_T },
    maxDeviation: true,
    source: "iso10211",
    gpu: true,
    estimate: "< 1 s",
    uses: solveIsoScene,
    async run(ctx) {
      const { f } = await solveIsoScene(need(ctx), fall1Text);
      const rows = evaluateCase1(f);
      let worst = 0;
      for (let i = 0; i < 7; i++)
        for (let c = 0; c < 4; c++)
          worst = Math.max(worst, Math.abs((rows[i]?.[c] as number) - (CASE1_REF[i]?.[c] as number)));
      return { measured: worst, detail: `${f.nx} × ${f.ny}` };
    },
  },
  {
    id: "iso-2-points",
    group: "conduction",
    title: { de: "ISO 10211 Fall 2 – Temperaturen", en: "ISO 10211 case 2 – temperatures" },
    quantity: { de: "größte Abweichung der Punkte A–I", en: "largest deviation of points A–I" },
    unit: "K",
    target: 0,
    tol: { abs: ISO_TOL_T },
    maxDeviation: true,
    source: "iso10211",
    gpu: true,
    estimate: "< 1 s",
    uses: solveIsoScene,
    async run(ctx) {
      const { f } = await solveIsoScene(need(ctx), fall2Text);
      const v = evaluateCase2(f);
      let worst = 0;
      for (const p of CASE2_POINTS) worst = Math.max(worst, Math.abs((v[p.name] as number) - p.ref));
      return { measured: worst, detail: `${f.nx} × ${f.ny}` };
    },
  },
  {
    id: "iso-2-flow",
    group: "conduction",
    title: { de: "ISO 10211 Fall 2 – Wärmestrom", en: "ISO 10211 case 2 – heat flow" },
    quantity: { de: "Wärmestrom durch das halbe Modell", en: "heat flow through the half model" },
    unit: "W/m",
    target: CASE2_Q,
    tol: { abs: ISO_TOL_Q },
    source: "iso10211",
    gpu: true,
    estimate: "< 1 s",
    uses: solveIsoScene,
    async run(ctx) {
      const { f } = await solveIsoScene(need(ctx), fall2Text);
      return { measured: bottomHeatFlow(f, CASE2_BOTTOM.h, CASE2_BOTTOM.tInf) };
    },
  },
  {
    id: "hottel-parallel",
    group: "radiation",
    title: { de: "Sichtfaktor paralleler Platten", en: "View factor of parallel plates" },
    quantity: { de: "F₁₂ (w = h = 0,5 m) per Strahlen", en: "F₁₂ (w = h = 0.5 m) by ray casting" },
    unit: "",
    target: HOTTEL_PARALLEL.F,
    tol: { rel: 0.01 },
    source: "hottel",
    gpu: false,
    estimate: "< 1 s",
    uses: parallelPlatesF,
    async run() {
      return { measured: parallelPlatesF() };
    },
  },
  dvdCase(1e4, "≈ 20 s"),
  dvdCase(1e5, "≈ 1 min"),
  dvdCase(1e6, "≈ 5 min"),
  rbCase(1600),
  rbCase(1800),
  {
    id: "conjugate",
    group: "convection",
    title: { de: "Konjugierte Wand", en: "Conjugate wall" },
    quantity: {
      de: "relativer Unterschied Fluss Wand ↔ Fluid",
      en: "relative difference wall ↔ fluid heat flow",
    },
    unit: "",
    target: 0,
    tol: { abs: 1e-4 },
    maxDeviation: true,
    source: "hortmann",
    gpu: true,
    estimate: "≈ 1 min",
    uses: conjugateWall,
    async run(ctx) {
      const r = await conjugateWall(need(ctx), ctx);
      const d = Math.max(Math.abs(r.wall - r.west), Math.abs(r.east - r.west)) / r.west;
      return {
        measured: d,
        detail: `West ${r.west.toFixed(5)}, Wand ${r.wall.toFixed(5)}, Ost ${r.east.toFixed(5)}`,
      };
    },
  },
  {
    id: "cavity-1000",
    group: "flow",
    title: { de: "Deckelgetriebener Hohlraum Re = 1000", en: "Lid-driven cavity Re = 1000" },
    quantity: { de: "|ψ|min des Hauptwirbels (256²)", en: "|ψ|min of the primary vortex (256²)" },
    unit: "",
    target: BOTELLA_PSI,
    tol: { rel: 0.01 },
    source: "botella",
    gpu: true,
    estimate: "≈ 2 min",
    uses: liddrivenCavity,
    async run(ctx) {
      const r = await liddrivenCavity(need(ctx), 256, 1000, 40, ctx);
      return { measured: r.psi, detail: `Zentrum (${r.x.toFixed(4)}; ${r.y.toFixed(4)})` };
    },
  },
  {
    id: "dfg",
    group: "flow",
    title: { de: "DFG-Zylinder 2D-2 (Re = 100)", en: "DFG cylinder 2D-2 (Re = 100)" },
    quantity: { de: "Strouhal-Zahl (dazu C_D,max ± 3 %)", en: "Strouhal number (plus C_D,max ± 3 %)" },
    unit: "",
    target: DFG_ST,
    tol: { rel: 0.02 },
    source: "dfg",
    gpu: true,
    estimate: "≈ 3 min",
    uses: dfgCylinder,
    async run(ctx) {
      const r = await dfgCylinder(need(ctx), ctx);
      const cdOk = Math.abs(r.cdMax - DFG_CD_MAX) / DFG_CD_MAX < 0.03;
      return {
        measured: r.st,
        detail: `C_D,max ${r.cdMax.toFixed(4)} (Soll ${DFG_CD_MAX}), C_L,max ${r.clMax.toFixed(4)}`,
        extraOk: cdOk,
      };
    },
  },
  {
    id: "lock-exchange",
    group: "convection",
    title: {
      de: "Lock-Exchange: zwei Luftmassen (Gr = 1,25·10⁶)",
      en: "Lock exchange: two air masses (Gr = 1.25·10⁶)",
    },
    quantity: {
      de: "Froude-Zahl der warmen Front (960 × 64)",
      en: "Froude number of the warm front (960 × 64)",
    },
    unit: "",
    target: HARTEL_FR,
    tol: { rel: 0.03 },
    source: "hartel",
    gpu: true,
    estimate: "≈ 1 min",
    uses: runLockExchangeGpu,
    async run(ctx) {
      const r = await runLockExchangeGpu(need(ctx), 960, 64, ctx);
      return {
        measured: r.fr,
        detail: `${r.steps} Teilschritte, T ${(r.tMin - 273.15).toFixed(3)} … ${(r.tMax - 273.15).toFixed(3)} °C`,
      };
    },
  },
];
