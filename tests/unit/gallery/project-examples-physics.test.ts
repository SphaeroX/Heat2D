// Task_56: Physik der Galerie-Beispiele für Varianten und Optimierer – kopflos über die API (project.load,
// case.run, case.compare, optimize.run) am f64-Rechenkern. Orakel: Schichtwand q = ΔT / (1/h_i + Σ d/k + 1/h_e)
// (Incropera u. a., Kap. 3.1), Schranken „parallele Streifen“ / „isotherme Ebenen“ und Monotonie des Wärmestroms
// in der Leitfähigkeit (Thomson-Prinzip) für die Stütze, Orakel A der Aufarbeitung Task_55 (übertragen) für den
// Optimierer und der f64-Referenzlöser mit strenger Toleranz (1e-12) für die Kühlkörper – nie die GPU.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import type { OptimizeState } from "../../../src/api/optimize-run";
import { parseProject } from "../../../src/core/project/serialize";
import { parseScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import { GALLERY, type GalleryExample } from "../../../src/gallery/examples";
import { assembleProblem } from "../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { solveSteady } from "../../../src/sim/ref/implicit";
import { CORE, lib, POST, WALL } from "./project-example-builders";

const k = (id: string) => lib(id).k;
const ex = (id: string) => GALLERY.find((g) => g.id === id) as GalleryExample;

function value<T>(r: Awaited<ReturnType<HeatApi["call"]>>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value as T;
}

interface Compare {
  cases: { id: string; status: string; accuracy: string }[];
  rows: { key: string; cells: { id: string; value: number | null; delta: number | null; best: boolean }[] }[];
  difference?: { ok: boolean } | null;
}

/** Projekt der Galerie laden, alle Varianten rechnen (Lauf-Einstellungen aus der Datei), Vergleich holen */
async function computeAll(g: GalleryExample, difference?: string) {
  const p = parseProject(g.project as string);
  const host = new HeadlessHost(p.cases[0]?.scene as SceneDocument);
  const api = new HeatApi(host);
  host.attach(api);
  await host.ready();
  value(await api.call("project.load", { project: JSON.parse(g.project as string) }));
  const run = value<{ cases: { status: string }[] }>(await api.call("case.run", { all: true }));
  expect(run.cases.every((c) => c.status === "computed")).toBe(true);
  const cmp = value<Compare>(await api.call("case.compare", difference ? { difference } : {}));
  const row = (key: string) => {
    const r = cmp.rows.find((x) => x.key === key);
    if (!r) throw new Error(`Zeile ${key} fehlt`);
    return Object.fromEntries(r.cells.map((c) => [c.id, c]));
  };
  // Ampel nie rot (stationär ohne Bilanzfenster: „none“ oder besser)
  for (const c of cmp.cases) expect(c.accuracy, c.id).not.toBe("error");
  for (const c of cmp.cases) expect(c.status, c.id).toBe("current");
  return { cmp, row, project: p };
}

describe("Dämmung vergleichen: Schichtwand gegen q = ΔT / R", () => {
  const ΔT = WALL.Ti - WALL.Te;
  const R = (eps: number) => 1 / WALL.hi + WALL.brick / k("clay-brick") + eps / k("eps") + 1 / WALL.he;
  const Q = (eps: number) => (ΔT / R(eps)) * WALL.height;
  // Thermometer in der ersten Zellmitte: T = T_i − q/h_i − q·x/k_Ziegel
  const T1 = (eps: number) => 273.15 + WALL.Ti - (ΔT / R(eps)) * (1 / WALL.hi + WALL.tx / k("clay-brick"));

  it("Wärmestrom je Variante auf 1e-3, Innenoberfläche auf 0,01 K, Δ zu A, beste Variante = 16 cm", async () => {
    const { row } = await computeAll(ex("daemmung-varianten"));
    const q = row("sensor.Q1");
    const t = row("sensor.T1");
    WALL.eps.forEach((eps, i) => {
      const id = `C${i + 1}`;
      expect(Math.abs((q[id]?.value as number) / Q(eps) - 1), id).toBeLessThan(1e-3);
      expect(Math.abs((t[id]?.value as number) - T1(eps)), id).toBeLessThan(0.01);
      if (i > 0) expect(Math.abs((q[id]?.delta as number) - (Q(eps) - Q(0))), id).toBeLessThan(1e-3 * Q(0));
    });
    // Sollwerte zur Einordnung: ungedämmt ≈ 57 W/m², 16 cm EPS ≈ 5,2 W/m²
    expect(Q(0)).toBeCloseTo(57.06, 1);
    expect(Q(0.16)).toBeCloseTo(5.249, 2);
    expect(q.C3?.best).toBe(true);
    expect(q.C1?.best).toBe(false);
    expect(t.C3?.best).toBe(true);
  }, 120_000);
});

describe("Kühlkörper-Varianten: gegen den f64-Referenzlöser mit strenger Toleranz", () => {
  /** Höchsttemperatur der Zellen im Chip (Zellmittelpunkt im Rechteck) nach solveSteady(tol 1e-12) */
  function chipMax(doc: SceneDocument): number {
    const { problem } = assembleProblem(doc, rasterizeScene(doc));
    const { T } = solveSteady(buildCoefficients(problem), { tol: 1e-12, multigrid: {} });
    const chip = doc.shapes.find((s) => s.id === "chip");
    if (chip?.geometry.kind !== "rect") throw new Error("Chip fehlt");
    const { nx, ny } = doc.grid;
    const dx = doc.domain.width / nx;
    const dy = doc.domain.height / ny;
    let m = Number.NEGATIVE_INFINITY;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const x = (i + 0.5) * dx;
        const y = (j + 0.5) * dy;
        if (
          Math.abs(x - chip.transform.x) <= chip.geometry.width / 2 &&
          Math.abs(y - chip.transform.y) <= chip.geometry.height / 2
        )
          m = Math.max(m, T[j * nx + i] as number);
      }
    return m;
  }

  it("Chip-Höchsttemperatur je Variante auf 1e-3 K, Rangfolge C < B < A, Differenzfeld verfügbar", async () => {
    const g = ex("kuehlkoerper-varianten");
    const { row, cmp, project } = await computeAll(g, "C2");
    const t = row("body.chip.max");
    const ref = Object.fromEntries(project.cases.map((c) => [c.id, chipMax(c.scene)]));
    for (const id of ["C1", "C2", "C3"])
      expect(Math.abs((t[id]?.value as number) - (ref[id] as number)), id).toBeLessThan(1e-3);
    // Rangfolge laut Referenz: viele dünne Rippen kühlen besser als wenige dicke, längere noch besser
    expect(ref.C2 as number).toBeLessThan((ref.C1 as number) - 1);
    expect(ref.C3 as number).toBeLessThan((ref.C2 as number) - 1);
    expect(t.C3?.best).toBe(true);
    expect(cmp.difference?.ok).toBe(true);
    // Chip deutlich über der Umgebung (kein „gleichförmiges Feld“ eines zu früh beendeten Lösers)
    expect((ref.C1 as number) - 298.15).toBeGreaterThan(30);
  }, 300_000);
});

describe("Optimierer: Dämmkern für einen Soll-Wärmestrom (Orakel A, übertragen)", () => {
  // q(d) = ΔT / (1/h_i + (W − d)/k_Ziegel + d/k_EPS + 1/h_e); Q = q·H = U·ΔT·H ⇔ d* geschlossen
  const ΔT = CORE.Ti - CORE.Te;
  const kb = k("clay-brick");
  const ke = k("eps");
  const Rfix = 1 / CORE.hi_ + CORE.wall / kb + 1 / CORE.he;
  const dStar = (1 / CORE.U - Rfix) / (1 / ke - 1 / kb);
  const Qsoll = CORE.U * ΔT * CORE.height;
  const Q = (d: number) => (ΔT / (Rfix + d * (1 / ke - 1 / kb))) * CORE.height;

  it("Erklärtext nennt die Werte; d* ≈ 131 mm liegt im Suchbereich", () => {
    expect(Qsoll).toBeCloseTo(6.25, 12);
    expect(dStar).toBeCloseTo(0.130576, 5);
    expect(dStar).toBeGreaterThan(CORE.lo);
    expect(dStar).toBeLessThan(CORE.hi);
  });

  it("findet d* auf 1,25 mm, |Q − 6,25 W/m| ≤ 0,03, keine rote Ampel im Suchbereich, ≤ 20 Auswertungen", async () => {
    const doc = parseScene(ex("optimierer-daemmkern").file);
    const host = new HeadlessHost(doc);
    const api = new HeatApi(host);
    host.attach(api);
    await host.ready();
    // Standard: rote Ampel zählt nicht (countRed aus) – das Beispiel muss also überall auswertbar sein
    const s = value<OptimizeState>(
      await api.call("optimize.run", {
        variables: [{ target: { kind: "width", shape: "kern" }, lo: CORE.lo, hi: CORE.hi }],
        objective: { key: "sensor.Q1", sense: "target", target: Qsoll },
        budget: 20,
      }),
    );
    expect(s.evaluations.length).toBeLessThanOrEqual(20);
    for (const e of s.evaluations) {
      expect(e.level, `Auswertung ${e.n}`).not.toBe("red");
      expect(e.invalid, `Auswertung ${e.n}`).toBeFalsy();
      // jede Auswertung trifft die Schichtformel
      expect(Math.abs((e.value as number) / Q(e.x[0] as number) - 1), `Auswertung ${e.n}`).toBeLessThan(1e-3);
    }
    // beide Grenzen gerechnet (Vorabtastung) – auch dort nicht rot
    const xs = s.evaluations.map((e) => e.x[0] as number);
    expect(xs).toContain(CORE.lo);
    expect(xs).toContain(CORE.hi);
    const best = s.evaluations.find((e) => e.n === s.best) as OptimizeState["evaluations"][number];
    expect(Math.abs((best.x[0] as number) - dStar)).toBeLessThanOrEqual(0.00125);
    expect(Math.abs((best.value as number) - Qsoll)).toBeLessThanOrEqual(0.03);
  }, 300_000);
});

describe("Bündig gebaut: Wand mit Stütze", () => {
  const ΔT = POST.Ti - POST.Te;
  const kb = k("clay-brick");
  const kc = k("concrete");
  const ke = k("eps");
  const Rs = 1 / POST.hi + 1 / POST.he;
  const hp = POST.post.y1 - POST.post.y0;
  const hw = POST.height - hp;
  const qWall = ΔT / (Rs + POST.wall / kb);
  /** Schranken für den Gesamtstrom: parallele Streifen (unten) und isotherme Ebenen (oben) */
  function bounds(variant: "A" | "B") {
    const postR = variant === "A" ? POST.wall / kc : (POST.wall - POST.cut) / kc + POST.cut / ke;
    const lower = hw * qWall + hp * (ΔT / (Rs + postR));
    const kAvg = (kWall: number, kPost: number) => (hw * kWall + hp * kPost) / POST.height;
    const Rlayers =
      variant === "A"
        ? POST.wall / kAvg(kb, kc)
        : (POST.wall - POST.cut) / kAvg(kb, kc) + POST.cut / kAvg(kb, ke);
    const upper = (ΔT / (Rs + Rlayers)) * POST.height;
    return { lower, upper };
  }

  it("Gesamtstrom zwischen den Schranken, B < A (Monotonie), Wand fern der Stütze = 1D-Wand, Innenoberfläche in B wärmer", async () => {
    const { row } = await computeAll(ex("buendig-stuetze"));
    const q1 = row("sensor.Q1");
    const q2 = row("sensor.Q2");
    const t1 = row("sensor.T1");
    const A = bounds("A");
    const B = bounds("B");
    const qa = q1.C1?.value as number;
    const qb = q1.C2?.value as number;
    expect(qa).toBeGreaterThan(A.lower);
    expect(qa).toBeLessThan(A.upper);
    expect(qb).toBeGreaterThan(B.lower);
    expect(qb).toBeLessThan(B.upper);
    // B hat überall höchstens die Leitfähigkeit von A (EPS statt Beton) → weniger Wärmestrom
    expect(qb).toBeLessThan(qa);
    expect(q1.C2?.best).toBe(true);
    // 0,8 m von der Stütze: ungestörte Wand (Abklinglänge ≈ Wanddicke/π)
    for (const id of ["C1", "C2"])
      expect(Math.abs((q2[id]?.value as number) / (qWall * 0.1) - 1), id).toBeLessThan(1e-3);
    expect(t1.C2?.value as number).toBeGreaterThan((t1.C1?.value as number) + 1);
    expect(t1.C2?.best).toBe(true);
  }, 120_000);
});
