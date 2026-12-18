// Task_56: Galerie-Beispiele für Varianten, Vergleich, Optimierer und Objektfang. Die Galerie trägt neben Szenen
// auch Projektdateien (`project`); `file` ist dann die Szene der aktiven Variante, damit die Szenen-Regeln aus
// Task_21 (gallery.test.ts) unverändert gelten. Hier: Dateien = Erzeuger, Projekt lädt verlustfrei, `basedOn`
// gültig, jede Variante erfüllt die Galerie-Regeln (Bibliotheksmaterialien, ≥ 10 Zellen je Körper, 100 Schritte im
// f64-Rechenkern ohne Warnung), bündig liegende Körper haben exakt gleiche Kantenwerte, Kategorie und Texte.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { matchLibrary } from "../../../src/core/materials/library";
import { activeCase, projectFromScene } from "../../../src/core/project/project";
import { parseProject, serializeProject } from "../../../src/core/project/serialize";
import { shapeBounds } from "../../../src/core/scene/geometry";
import { sceneSensors } from "../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../src/core/scene/serialize";
import type { SceneDocument } from "../../../src/core/scene/types";
import {
  CATEGORY_TITLE,
  GALLERY,
  type GalleryExample,
  galleryCaseCount,
  galleryProject,
} from "../../../src/gallery/examples";
import { minCellsAcrossBodies, summarizeBalance } from "../../../src/sim/balance";
import { CpuEngine } from "../../../src/sim/cpu/engine";
import { accuracyOf } from "../../../src/sim/metrics";
import { coreScene, postProject, sinkProject, wallProject } from "./project-example-builders";

const root = resolve(import.meta.dirname, "../../..");
const WRITE = process.env.HEAT2D_WRITE_EXAMPLES === "1";

/** Beispiel-ID → Datei und Erzeuger */
const SOURCES = [
  {
    id: "daemmung-varianten",
    path: "src/core/project/examples/daemmung-vergleich.heat2d-project.json",
    project: wallProject,
  },
  {
    id: "kuehlkoerper-varianten",
    path: "src/core/project/examples/kuehlkoerper-varianten.heat2d-project.json",
    project: sinkProject,
  },
  { id: "optimierer-daemmkern", path: "src/core/scene/examples/optimierer-daemmkern.json", scene: coreScene },
  {
    id: "buendig-stuetze",
    path: "src/core/project/examples/buendig-stuetze.heat2d-project.json",
    project: postProject,
  },
] as const;

const byId = (id: string) => GALLERY.find((g) => g.id === id) as GalleryExample;
const projects = () => GALLERY.filter((g) => g.project !== undefined);

describe("Dateien der Beispiele = Erzeuger", () => {
  for (const s of SOURCES)
    it(`${s.id}: ${s.path}`, () => {
      const file = resolve(root, s.path);
      const text = "project" in s ? serializeProject(s.project()) : serializeScene(s.scene());
      if (WRITE) writeFileSync(file, text, "utf8");
      const raw = readFileSync(file, "utf8");
      if ("project" in s) expect(parseProject(raw)).toEqual(s.project());
      else expect(parseScene(raw)).toEqual(s.scene());
    });
});

describe("Galerie trägt Projekte (Task_56)", () => {
  it("Kategorie „Varianten und Optimierung“ (DE/EN) mit den fünf Beispielen", () => {
    expect(CATEGORY_TITLE.cases).toEqual({
      de: "Varianten und Optimierung",
      en: "Variants and optimisation",
    });
    // Task_79 (Freigabe des Nutzers 2026-12-18): Beispielprojekt „Kombi gegen Kleinbus“ (eigener Test vehicle-ab)
    expect(GALLERY.filter((g) => g.category === "cases").map((g) => g.id)).toEqual([
      ...SOURCES.map((s) => s.id),
      "kombi-kleinbus",
    ]);
    expect(projects().map((g) => g.id)).toEqual([
      "daemmung-varianten",
      "kuehlkoerper-varianten",
      "buendig-stuetze",
      "kombi-kleinbus",
    ]);
  });

  for (const g of GALLERY.filter((x) => x.project !== undefined))
    it(`${g.id}: lädt verlustfrei, file = Szene der aktiven Variante, basedOn gültig`, () => {
      const p = parseProject(g.project as string);
      expect(parseProject(serializeProject(p))).toEqual(p);
      expect(g.file).toBe(serializeScene(activeCase(p).scene));
      expect(galleryProject(g)).toEqual(p);
      expect(galleryCaseCount(g)).toBe(p.cases.length);
      expect(p.cases.length).toBeGreaterThanOrEqual(2);
      expect(p.run).toBeDefined();
      expect(p.compare?.reference).toBe(p.cases[0]?.id);
      const ids = new Set(p.cases.map((c) => c.id));
      for (const c of p.cases.slice(1)) {
        expect(c.basedOn, c.id).toBe(p.cases[0]?.id);
        expect(ids.has(c.basedOn as string)).toBe(true);
      }
      // keine gespeicherten Ergebnisse: „Rechnen“ ist der erste Klick, die Dateien bleiben klein
      for (const c of p.cases) expect(c.result, c.id).toBeUndefined();
      expect((g.project as string).length).toBeLessThan(64 * 1024);
    });

  it("Szenenbeispiele öffnen als Projekt mit einer Variante (wie Datei → Öffnen)", () => {
    const g = byId("kupferstab");
    expect(galleryCaseCount(g)).toBe(1);
    expect(galleryProject(g)).toEqual(projectFromScene(parseScene(g.file)));
    expect(galleryCaseCount(byId("optimierer-daemmkern"))).toBe(1);
  });

  it("Erklärungen sagen, was man als Nächstes klickt (DE/EN)", () => {
    const must: Record<string, { de: RegExp[]; en: RegExp[] }> = {
      "daemmung-varianten": {
        de: [/Alle rechnen/, /Vergleich/, /Bericht/],
        en: [/Compute all/, /Compare/, /report/],
      },
      "kuehlkoerper-varianten": {
        de: [/Alle rechnen/, /Änderungen/, /Differenz/],
        en: [/Compute all/, /Changes/, /Difference field/],
      },
      "optimierer-daemmkern": {
        de: [/Optimieren/, /50/, /300 mm/, /6,25 W\/m/],
        en: [/Optimi[sz]e/, /50/, /300 mm/, /6\.25 W\/m/],
      },
      "buendig-stuetze": { de: [/Objektfang/, /Zurücksetzen/], en: [/snap/i, /Reset/] },
    };
    for (const [id, m] of Object.entries(must)) {
      const g = byId(id);
      for (const l of ["de", "en"] as const)
        for (const re of m[l]) expect(g.text[l], `${id}/${l}`).toMatch(re);
    }
  });
});

/** alle Szenen eines Beispiels (Projekt: jede Variante) */
function scenesOf(g: GalleryExample): { name: string; doc: SceneDocument }[] {
  if (!g.project) return [{ name: g.id, doc: parseScene(g.file) }];
  return parseProject(g.project).cases.map((c) => ({ name: `${g.id}/${c.id}`, doc: c.scene }));
}

describe("Jede Variante erfüllt die Galerie-Regeln", () => {
  // Task_79 (Freigabe des Nutzers 2026-12-18): Strömungsbeispiele (gpu) prüft vehicle-ab.test.ts bzw. die GPU
  for (const g of GALLERY.filter((x) => x.category === "cases" && !x.gpu))
    for (const { name, doc } of scenesOf(g)) {
      it(`${name}: Bibliotheksmaterialien, ≥ 10 Zellen je Körper, ohne Strömung`, () => {
        for (const [k, m] of Object.entries(doc.materials))
          expect(matchLibrary(k, m), `${name}: ${k}`).toBeDefined();
        expect(minCellsAcrossBodies(doc) ?? 0).toBeGreaterThanOrEqual(10);
        expect(doc.flow).toBeUndefined();
        expect(g.gpu).toBe(false);
      });
      it(`${name}: 100 Schritte im f64-Rechenkern ohne Warnung der Ampel`, async () => {
        const e = new CpuEngine();
        await e.setScene(doc, true);
        e.setProbe(sceneSensors(doc).map((s) => s as never));
        let f = await e.frame({ steps: 0, arrows: null });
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
        expect(v.level, `${name}: ${JSON.stringify(v.checks)}`).toBe("ok");
      }, 120_000);
    }
});

describe("Bündig gebaut: gemeinsame Kanten haben exakt denselben Zahlenwert", () => {
  // zwei Körper berühren sich, wenn sich ihre Hüllen bis auf 1e-9 m an einer Kante treffen und sich in der
  // anderen Richtung überlappen; dann muss die Kante bitgleich sein (Objektfang, Task_49)
  for (const id of ["daemmung-varianten", "kuehlkoerper-varianten", "buendig-stuetze"])
    it(id, () => {
      let touching = 0;
      for (const { name, doc } of scenesOf(byId(id))) {
        const boxes = doc.shapes.map((s) => ({ id: s.id, b: shapeBounds(s) }));
        for (const a of boxes)
          for (const c of boxes) {
            if (a === c) continue;
            const overlapY = Math.min(a.b.y1, c.b.y1) - Math.max(a.b.y0, c.b.y0) > 1e-9;
            const overlapX = Math.min(a.b.x1, c.b.x1) - Math.max(a.b.x0, c.b.x0) > 1e-9;
            if (overlapY && Math.abs(a.b.x1 - c.b.x0) < 1e-9) {
              touching++;
              expect(a.b.x1, `${name}: ${a.id}|${c.id}`).toBe(c.b.x0);
            }
            if (overlapX && Math.abs(a.b.y1 - c.b.y0) < 1e-9) {
              touching++;
              expect(a.b.y1, `${name}: ${a.id}/${c.id}`).toBe(c.b.y0);
            }
          }
      }
      expect(touching).toBeGreaterThan(0);
    });
});
