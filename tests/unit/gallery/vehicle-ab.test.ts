// Task_79: Beispielprojekt „Kombi gegen Kleinbus im Windkanal“ (A/B-Vergleich mit zwei Varianten). Die Datei ist
// genau die Ausgabe des Erzeugers (neu schreiben mit `HEAT2D_WRITE_EXAMPLES=1`, danach `npx biome format --write` auf
// die Datei – Biome fasst die Pfadknoten-Arrays in eine Zeile, der Vergleich läuft über `parseProject`), lädt
// verlustfrei, beide Varianten unterscheiden sich laut Änderungsliste („Änderungen gegenüber A“, `diffScenes`) nur in der Fahrzeugform, Flächen
// und Maße der Silhouetten stimmen mit den im Task notierten Werten (±1 %), gleiche Bodenlinie und gleicher
// Abstand zum Einlass, der Motorraum liegt in beiden Fahrzeugen, Galerie-Regeln (Bibliotheksmaterialien,
// ≥ 10 Zellen je Körper) und keine Marken- oder Modellnamen.
import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { matchLibrary } from "../../../src/core/materials/library";
import { diffScenes } from "../../../src/core/project/diff";
import { parseProject, serializeProject } from "../../../src/core/project/serialize";
import { shapeBounds } from "../../../src/core/scene/geometry";
import { flattenPath, type PathGeometry, pathArea, segmentsOf } from "../../../src/core/scene/path";
import type { PathNode, SceneDocument, Shape } from "../../../src/core/scene/types";
import { GALLERY, galleryCaseCount, galleryProject } from "../../../src/gallery/examples";
import { minCellsAcrossBodies } from "../../../src/sim/balance";
import { VEHICLE, vehicleProject } from "./vehicle-ab-builder";

const root = resolve(import.meta.dirname, "../../..");
const FILE = "src/core/project/examples/kombi-kleinbus.heat2d-project.json";
const WRITE = process.env.HEAT2D_WRITE_EXAMPLES === "1";

/** Werte aus Roadmap/Tasks/RUN_Task_79.md („Entscheidungen per Delegation“), Modellmaßstab 1:20 */
const NOTED = {
  kombi: { length: 0.2339, height: 0.0716, area: 0.011766 },
  kleinbus: { length: 0.2524, height: 0.0971, area: 0.018738 },
};

const vehicle = (doc: SceneDocument) => doc.shapes.find((s) => s.id === "fahrzeug") as Shape;
const path = (s: Shape): PathGeometry => {
  if (s.geometry.kind !== "path") throw new Error("Fahrzeug ist kein Pfad");
  return s.geometry;
};
/** Umriss als Linienzug in Weltkoordinaten (Abweichung ≤ 0,02 mm) */
const pts = (s: Shape) => {
  const f = flattenPath(path(s), 2e-5)[0] as Float64Array;
  const out: [number, number][] = [];
  for (let k = 0; k < f.length; k += 2)
    out.push([(f[k] as number) + s.transform.x, (f[k + 1] as number) + s.transform.y]);
  return out;
};
/** Punkt im Polygon (gerade/ungerade) */
const inside = (p: [number, number][], x: number, y: number) => {
  let c = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i] as [number, number];
    const [xj, yj] = p[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
};

describe("Kombi gegen Kleinbus (Task_79)", () => {
  it("Datei = Erzeuger, lädt verlustfrei, zwei Varianten, B von A abgeleitet, ohne Ergebnisse", () => {
    const file = resolve(root, FILE);
    const p = vehicleProject();
    if (WRITE) writeFileSync(file, serializeProject(p), "utf8");
    const raw = readFileSync(file, "utf8");
    const q = parseProject(raw);
    expect(q).toEqual(p);
    expect(parseProject(serializeProject(q))).toEqual(q);
    expect(q.cases.map((c) => c.id)).toEqual(["C1", "C2"]);
    expect(q.cases.map((c) => c.name)).toEqual(["A Kombi", "B Kleinbus"]);
    expect(q.cases[1]?.basedOn).toBe("C1");
    expect(q.compare?.reference).toBe("C1");
    expect(q.run).toEqual({ kind: "duration", duration: VEHICLE.duration, mode: "interactive" });
    for (const c of q.cases) expect(c.result).toBeUndefined();
    expect(raw.length).toBeLessThan(64 * 1024);
  });

  it("Änderungen gegenüber A: nur die Fahrzeugform (Geometrie), alles andere gleich", () => {
    const [a, b] = vehicleProject().cases.map((c) => c.scene) as [SceneDocument, SceneDocument];
    const d = diffScenes(a, b);
    expect(d.scene).toEqual([]);
    expect(d.sensors).toEqual([]);
    expect(d.objects).toEqual([]);
    expect(d.shapes.map((s) => [s.id, s.status, s.changes.map((c) => c.kind)])).toEqual([
      ["fahrzeug", "changed", ["geometry"]],
    ]);
    expect(a.flow).toBeDefined();
    expect(a.flow).toEqual(b.flow);
  });

  it("Silhouetten: Länge, Höhe und Fläche wie im Task notiert (±1 %), gleicher Boden und Abstand zum Einlass", () => {
    const [a, b] = vehicleProject().cases.map((c) => vehicle(c.scene)) as [Shape, Shape];
    for (const [s, n] of [
      [a, NOTED.kombi],
      [b, NOTED.kleinbus],
    ] as const) {
      const bb = shapeBounds(s);
      expect(bb.x1 - bb.x0).toBeCloseTo(n.length, 4);
      expect(Math.abs(bb.x1 - bb.x0 - n.length) / n.length).toBeLessThan(0.01);
      expect(Math.abs(bb.y1 - bb.y0 - n.height) / n.height).toBeLessThan(0.01);
      expect(Math.abs(pathArea(path(s)) - n.area) / n.area).toBeLessThan(0.01);
      expect(bb.x0).toBeCloseTo(VEHICLE.front, 4);
      expect(bb.y0).toBeCloseTo(0, 5);
    }
    // Kleinbus höher und länger als der Kombi; Querschnitt (Versperrung) unter 30 % der Kanalhöhe
    expect(shapeBounds(b).y1).toBeGreaterThan(1.3 * shapeBounds(a).y1);
    expect(shapeBounds(b).y1 / VEHICLE.domain.height).toBeLessThan(0.3);
  });

  it("glatt: wenige Knoten, keine kurzen Stücke, Knicke nur an wenigen gewollten Ecken", () => {
    for (const c of vehicleProject().cases) {
      const g = path(vehicle(c.scene));
      expect(g.contours).toHaveLength(1);
      const nodes = g.contours[0] as readonly PathNode[];
      expect(nodes.length, c.id).toBeLessThanOrEqual(40);
      const segs = segmentsOf(nodes);
      // Tangenten am Anfang und Ende jedes Stücks (Griff, sonst Sehne)
      const dir = (x: number, y: number, fx: number, fy: number): [number, number] => {
        const l = Math.hypot(x, y) > 1e-12 ? Math.hypot(x, y) : Math.hypot(fx, fy);
        return Math.hypot(x, y) > 1e-12 ? [x / l, y / l] : [fx / l, fy / l];
      };
      let corners = 0;
      segs.forEach((q, i) => {
        const chord = Math.hypot(q[6] - q[0], q[7] - q[1]);
        // Mindestlänge 2 mm im Modell (≈ 4 Bildpixel): keine Zacken aus kurzen Stücken
        expect(chord, `${c.id} Stück ${i}`).toBeGreaterThan(0.002);
        const n = segs[(i + 1) % segs.length] as typeof q;
        const a = dir(q[6] - q[4], q[7] - q[5], q[6] - q[0], q[7] - q[1]);
        const b = dir(n[2] - n[0], n[3] - n[1], n[6] - n[0], n[7] - n[1]);
        const turn = (Math.acos(Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1]))) * 180) / Math.PI;
        if (turn > 1) corners++;
      });
      // gewollte Ecken: Haube/Scheibe, Heckkante, Radläufe (je zwei) u. Ä.; alle übrigen Übergänge tangential
      expect(corners, c.id).toBeLessThanOrEqual(10);
      // Linienzug ohne Zacken: zwischen Ecken dreht die Richtung je 0,5-mm-Schritt höchstens 15°
      const p = pts(vehicle(c.scene));
      let sharp = 0;
      for (let k = 0; k < p.length; k++) {
        const [x0, y0] = p[(k + p.length - 1) % p.length] as [number, number];
        const [x1, y1] = p[k] as [number, number];
        const [x2, y2] = p[(k + 1) % p.length] as [number, number];
        const t =
          Math.abs(
            Math.atan2(
              (x1 - x0) * (y2 - y1) - (y1 - y0) * (x2 - x1),
              (x1 - x0) * (x2 - x1) + (y1 - y0) * (y2 - y1),
            ),
          ) *
          (180 / Math.PI);
        if (t > 15) sharp++;
      }
      expect(sharp, c.id).toBeLessThanOrEqual(corners);
    }
  });

  it("Motorraum liegt ganz in beiden Fahrzeugen, Nachlauf-Sensoren hinter, Anemometer über beiden Fahrzeugen", () => {
    for (const c of vehicleProject().cases) {
      const doc = c.scene;
      const p = pts(vehicle(doc));
      const m = doc.shapes.find((s) => s.id === "motor") as Shape;
      expect(m.role.kind).not.toBe("none");
      const bb = shapeBounds(m);
      for (let i = 0; i <= 10; i++)
        for (let j = 0; j <= 10; j++)
          expect(
            inside(p, bb.x0 + ((bb.x1 - bb.x0) * i) / 10, bb.y0 + ((bb.y1 - bb.y0) * j) / 10),
            `${c.id} ${i}/${j}`,
          ).toBe(true);
      const rear = Math.max(...vehicleProject().cases.map((k) => shapeBounds(vehicle(k.scene)).x1));
      const roof = Math.max(...vehicleProject().cases.map((k) => shapeBounds(vehicle(k.scene)).y1));
      for (const s of doc.sensors ?? [])
        if (s.kind === "anemometer") expect(s.y, s.id).toBeGreaterThan(roof + 0.03);
        else expect(s.x, s.id).toBeGreaterThan(rear + 0.05);
      expect((doc.sensors ?? []).map((s) => s.kind).sort()).toEqual([
        "anemometer",
        "thermometer",
        "volumeFlow",
      ]);
    }
  });

  it("Galerie-Regeln je Variante: Bibliotheksmaterialien, ≥ 10 Zellen je Körper, Strömung an", () => {
    for (const c of vehicleProject().cases) {
      for (const [k, m] of Object.entries(c.scene.materials)) expect(matchLibrary(k, m), k).toBeDefined();
      expect(minCellsAcrossBodies(c.scene) ?? 0).toBeGreaterThanOrEqual(10);
      expect(c.scene.flow?.boundary.west.type).toBe("inlet");
    }
  });

  it("Galerie-Eintrag: „Varianten und Optimierung“, WebGPU-Hinweis, 2 Varianten, Texte DE/EN mit nächsten Schritten", () => {
    const g = GALLERY.find((x) => x.id === "kombi-kleinbus");
    expect(g).toBeDefined();
    if (!g) return;
    expect(g.category).toBe("cases");
    // gpu: true → Karte zeigt das Badge „WebGPU“ mit Hinweis, wie die anderen Strömungsbeispiele
    expect(g.gpu).toBe(true);
    expect(galleryCaseCount(g)).toBe(2);
    expect(galleryProject(g)).toEqual(vehicleProject());
    expect(g.title.de).toBe("Kombi gegen Kleinbus im Windkanal");
    for (const re of [/Alle rechnen/, /Vergleich/, /Änderungen/, /2D/, /kein cw-Wert/])
      expect(g.text.de).toMatch(re);
    for (const re of [/Compute all/, /Compare/, /Changes/, /2D/, /no drag coefficient/])
      expect(g.text.en).toMatch(re);
  });

  it("keine Marken- oder Modellnamen in Datei und Erzeuger", () => {
    const texts = [
      readFileSync(resolve(root, FILE), "utf8"),
      readFileSync(resolve(import.meta.dirname, "vehicle-ab-builder.ts"), "utf8"),
      JSON.stringify(GALLERY.find((x) => x.id === "kombi-kleinbus")?.text),
      JSON.stringify(GALLERY.find((x) => x.id === "kombi-kleinbus")?.title),
    ];
    // Sperrliste Base64-kodiert, damit die Namen auch hier nicht im Klartext stehen
    const banned = [
      "bWVyY2VkZXM=",
      "YmVueg==",
      "Y2xh",
      "c2hvb3RpbmcgYnJha2U=",
      "Zm9yZA==",
      "dG91cm5lbw==",
      "dHJhbnNpdA==",
    ].map((w) => Buffer.from(w, "base64").toString("utf8"));
    for (const t of texts)
      for (const w of banned) expect(t.toLowerCase()).not.toMatch(new RegExp(`\\b${w}\\b`));
  });
});
