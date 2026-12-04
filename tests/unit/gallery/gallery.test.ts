// Task_21: Beispielgalerie. Jede Szene lädt, nutzt nur Bibliotheksmaterialien (jede Zahl mit Quelle), löst jeden
// Körper mit ≥ 10 Zellen auf und hat Texte DE/EN; Smoke-Test im f64-Rechenkern: 100 Schritte ohne
// Warnung der Genauigkeitsampel (Strömung rechnet nur die GPU – dort prüft tests/browser/ui/gallery.test.ts).
import { describe, expect, it } from "vitest";
import { matchLibrary } from "../../../src/core/materials/library";
import { sceneSensors } from "../../../src/core/scene/sensors";
import { parseScene } from "../../../src/core/scene/serialize";
import { CATEGORY_TITLE, GALLERY } from "../../../src/gallery/examples";
import { minCellsAcrossBodies, summarizeBalance } from "../../../src/sim/balance";
import { CpuEngine } from "../../../src/sim/cpu/engine";
import { accuracyOf } from "../../../src/sim/metrics";

describe("Beispielgalerie", () => {
  it("10–20 Szenen, alle Kategorien, eindeutige IDs, Texte DE/EN", () => {
    expect(GALLERY.length).toBeGreaterThanOrEqual(10);
    expect(GALLERY.length).toBeLessThanOrEqual(20);
    expect(new Set(GALLERY.map((g) => g.id)).size).toBe(GALLERY.length);
    for (const c of Object.keys(CATEGORY_TITLE))
      expect(
        GALLERY.some((g) => g.category === c),
        c,
      ).toBe(true);
    for (const g of GALLERY) {
      for (const l of ["de", "en"] as const) {
        expect(g.title[l].length, g.id).toBeGreaterThan(3);
        expect(g.text[l].length, g.id).toBeGreaterThan(40);
      }
    }
  });

  it("Ausnahmen von der Zellregel (`coarse`, Freigabe des Nutzers 2026-12-04): nur das Haus in der Sonne", () => {
    expect(GALLERY.filter((g) => g.coarse).map((g) => g.id)).toEqual(["haus"]);
  });

  for (const g of GALLERY) {
    it(`${g.id}: lädt, nur Bibliotheksmaterialien, ≥ 10 Zellen je Körper (coarse: ≥ 2)`, () => {
      const doc = parseScene(g.file);
      for (const [k, m] of Object.entries(doc.materials))
        expect(matchLibrary(k, m), `${g.id}: ${k}`).toBeDefined();
      expect(minCellsAcrossBodies(doc) ?? 0).toBeGreaterThanOrEqual(g.coarse ? 2 : 10);
      expect(!!doc.flow).toBe(g.gpu);
    });
  }

  for (const g of GALLERY.filter((x) => !x.gpu)) {
    it(`${g.id}: 100 Schritte im f64-Rechenkern ohne Warnung der Ampel`, async () => {
      const doc = parseScene(g.file);
      const e = new CpuEngine();
      await e.setScene(doc, true);
      e.setProbe(sceneSensors(doc).map((s) => s as never));
      let f = await e.frame({ steps: 0, arrows: null });
      // Strahlung/Sonne begrenzen die simulierte Zeit je Bild: so viele Bilder wie nötig
      for (let k = 0; k < 200 && (f?.stepCount ?? 0) < 100; k++)
        f = await e.frame({ steps: 10, arrows: null });
      const fr = f as NonNullable<typeof f>;
      expect(fr.stepCount).toBeGreaterThanOrEqual(100);
      const v = accuracyOf(
        doc,
        { plan: fr.plan, flow: null, solver: null, field: fr.field },
        fr.energy ? summarizeBalance(fr.energy) : null,
        "interactive",
      );
      expect(v.level, `${g.id}: ${JSON.stringify(v.checks)}`).toBe("ok");
      for (const x of fr.sensors) expect(Number.isFinite(x)).toBe(true);
    }, 120_000);
  }
});
