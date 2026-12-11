// Task_58: „Stationär lösen“ im f64-Pfad (kopflos, CPU-Modus) in beiden Genauigkeitsmodien für Metall in Luft
// auf feinem Gitter. Orakel: f64-Referenzlöser solveSteady mit tol 1e-12 ab demselben Startfeld – nie die GPU.
import { describe, expect, it } from "vitest";
import { HeatApi } from "../../../src/api/api";
import { HeadlessHost } from "../../../src/api/headless-host";
import { parseProject } from "../../../src/core/project/serialize";
import { parseScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import { GALLERY, type GalleryExample } from "../../../src/gallery/examples";
import type { AccuracyMode } from "../../../src/sim/modes";
import { assembleProblem } from "../../../src/sim/raster/assemble";
import { rasterizeScene } from "../../../src/sim/raster/raster-cpu";
import { buildCoefficients } from "../../../src/sim/ref/coefficients";
import { solveSteady } from "../../../src/sim/ref/implicit";

const ex = (id: string) => GALLERY.find((g) => g.id === id) as GalleryExample;

function value<T>(r: Awaited<ReturnType<HeatApi["call"]>>): T {
  if (!r.ok) throw new Error(`${r.error.code}: ${r.error.message}`);
  return r.value as T;
}

/** Referenzfeld (tol 1e-12) ab dem Startfeld der Szene: min, max und Höchstwert im Chip */
function reference(doc: SceneDocument, chipId: string) {
  const { problem, T0 } = assembleProblem(doc, rasterizeScene(doc));
  const { T } = solveSteady(buildCoefficients(problem), { tol: 1e-12, multigrid: {}, initial: T0 });
  const chip = doc.shapes.find((s) => s.id === chipId);
  if (chip?.geometry.kind !== "rect") throw new Error("Chip fehlt");
  const { nx, ny } = doc.grid;
  const dx = doc.domain.width / nx;
  const dy = doc.domain.height / ny;
  let lo = Number.POSITIVE_INFINITY;
  let hi = Number.NEGATIVE_INFINITY;
  let chipMax = Number.NEGATIVE_INFINITY;
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      const v = T[j * nx + i] as number;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
      const x = (i + 0.5) * dx;
      const y = (j + 0.5) * dy;
      if (
        Math.abs(x - chip.transform.x) <= chip.geometry.width / 2 &&
        Math.abs(y - chip.transform.y) <= chip.geometry.height / 2
      )
        chipMax = Math.max(chipMax, v);
    }
  return { lo, hi, chipMax };
}

const MODES: AccuracyMode[] = ["interactive", "accurate"];

describe("Kühlkörper-Varianten stationär, f64-Pfad, beide Modi", () => {
  for (const mode of MODES) {
    it(`${mode}: Chip-Höchsttemperatur je Variante auf 1e-3·ΔT wie solveSteady(1e-12)`, async () => {
      const g = ex("kuehlkoerper-varianten");
      const p = parseProject(g.project as string);
      const host = new HeadlessHost(p.cases[0]?.scene as SceneDocument);
      const api = new HeatApi(host);
      host.attach(api);
      await host.ready();
      value(await api.call("project.load", { project: JSON.parse(g.project as string) }));
      value(await api.call("case.setRunSettings", { kind: "steady", mode }));
      const run = value<{ cases: { status: string }[] }>(await api.call("case.run", { all: true }));
      expect(run.cases.every((c) => c.status === "computed")).toBe(true);
      const cmp = value<{ rows: { key: string; cells: { id: string; value: number | null }[] }[] }>(
        await api.call("case.compare", {}),
      );
      const row = cmp.rows.find((r) => r.key === "body.chip.max");
      for (const c of p.cases) {
        const ref = reference(c.scene, "chip");
        const got = row?.cells.find((x) => x.id === c.id)?.value as number;
        expect(Math.abs(got - ref.chipMax), c.id).toBeLessThanOrEqual(1e-3 * (ref.hi - ref.lo));
        // kein gleichförmiges Feld: Chip deutlich über der Umgebung (25 °C)
        expect(got - 298.15, c.id).toBeGreaterThan(30);
      }
    }, 300_000);
  }
});

describe("Leiterplatte mit Chip stationär, f64-Pfad, beide Modi", () => {
  for (const mode of MODES) {
    it(`${mode}: Feld-Minimum und -Maximum auf 1e-3·ΔT wie solveSteady(1e-12), nicht gleichförmig`, async () => {
      const doc = parseScene(ex("leiterplatte").file);
      const ref = reference(doc, doc.shapes.find((s) => s.role.kind === "heater")?.id as string);
      const host = new HeadlessHost(doc);
      const api = new HeatApi(host);
      host.attach(api);
      await host.ready();
      host.setMode(mode);
      const r = value<{ converged: boolean }>(await api.call("sim.solveSteady"));
      expect(r.converged).toBe(true);
      const f = host.stats()?.field as { minK: number; maxK: number };
      const dT = ref.hi - ref.lo;
      expect(f.maxK - f.minK).toBeGreaterThan(0.5 * dT);
      expect(Math.abs(f.maxK - ref.hi)).toBeLessThanOrEqual(1e-3 * dT);
      expect(Math.abs(f.minK - ref.lo)).toBeLessThanOrEqual(1e-3 * dT);
    }, 300_000);
  }
});
