// Flächenstücke aus der Szene (Task_16): analytische Konturen, nur an Grenzen undurchsichtig ↔ durchsichtig,
// Normale ins Durchsichtige, keine Doppelkanten, Randstücke und Außenflächen je Seite, Zellgewichte.
import { describe, expect, it } from "vitest";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { buildPatches } from "../../../../src/sim/radiation/model";
import { MAT, scene, shape } from "../raster/helpers";

const env = { type: "environment" as const };
const refl = { type: "reflective" as const };

function rad(
  doc: SceneDocument,
  sides: Partial<Record<"west" | "east" | "south" | "north", typeof env | typeof refl>> = {},
): SceneDocument {
  return {
    ...doc,
    radiation: { boundary: { west: refl, east: refl, south: refl, north: refl, ...sides } },
  };
}

const total = (ps: { length: number }[]) => ps.reduce((a, p) => a + p.length, 0);

describe("Flächenstücke aus der Szene", () => {
  it("Rechteck aus Kupfer in Luft: Umfang, Normalen nach außen, Zellen im Körper, Gewichte = 1", () => {
    const doc = rad(
      scene({ shapes: [shape({ kind: "rect", width: 0.3, height: 0.2 }, { x: 0.5, y: 0.5 })] }),
    );
    const { patches } = buildPatches(doc, { patchLength: 0.05 });
    const surf = patches.filter((p) => p.kind === "surface");
    expect(total(surf)).toBeCloseTo(1.0, 10);
    for (const p of surf) {
      expect(p.length).toBeLessThanOrEqual(0.05 + 1e-12);
      const mx = (p.x0 + p.x1) / 2;
      const my = (p.y0 + p.y1) / 2;
      // Normale zeigt vom Mittelpunkt des Körpers weg
      expect((mx - 0.5) * p.nx + (my - 0.5) * p.ny).toBeGreaterThan(0);
      let w = 0;
      p.cells.forEach((c, k) => {
        w += p.weights[k] as number;
        const i = c % 50;
        const j = Math.floor(c / 50);
        const cx = (i + 0.5) / 50;
        const cy = (j + 0.5) / 50;
        expect(Math.abs(cx - 0.5)).toBeLessThan(0.15 + 0.02);
        expect(Math.abs(cy - 0.5)).toBeLessThan(0.1 + 0.02);
      });
      expect(w).toBeCloseTo(1, 12);
      expect(p.eps).toBe(0.9); // Kupfer ohne ε in der Testdatei: Standardwert
    }
  });

  it("aneinanderstoßende Körper: gemeinsame Kante strahlt nicht; deckungsgleiche Formen zählen einmal", () => {
    const a = shape({ kind: "rect", width: 0.2, height: 0.2 }, { x: 0.4, y: 0.5 });
    const b = shape({ kind: "rect", width: 0.2, height: 0.2 }, { x: 0.6, y: 0.5 }, { material: "steel" });
    const { patches } = buildPatches(rad(scene({ shapes: [a, b] })), { patchLength: 0.05 });
    expect(total(patches.filter((p) => p.kind === "surface"))).toBeCloseTo(1.2, 10);
    const c = shape({ kind: "rect", width: 0.2, height: 0.2 }, { x: 0.4, y: 0.5 });
    const { patches: p2 } = buildPatches(rad(scene({ shapes: [a, c] })), { patchLength: 0.05 });
    expect(total(p2.filter((p) => p.kind === "surface"))).toBeCloseTo(0.8, 10);
  });

  it("Lufthohlraum im Festkörper: Normalen zeigen in den Hohlraum, ε vom umgebenden Material", () => {
    const doc = scene({
      background: { material: "pvc" },
      materials: { ...MAT, pvc: { ...MAT.pvc, emissivity: 0.93 } } as SceneDocument["materials"],
      shapes: [shape({ kind: "ellipse", width: 0.4, height: 0.2 }, { x: 0.5, y: 0.5 }, { material: "air" })],
    });
    const { patches } = buildPatches(rad(doc), { patchLength: 0.02 });
    const surf = patches.filter((p) => p.kind === "surface");
    // Umfang der Ellipse (Ramanujan) auf 0,5 %
    const a = 0.2;
    const b = 0.1;
    const per = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
    expect(Math.abs(total(surf) / per - 1)).toBeLessThan(0.005);
    for (const p of surf) {
      const mx = (p.x0 + p.x1) / 2 - 0.5;
      const my = (p.y0 + p.y1) / 2 - 0.5;
      expect(mx * p.nx + my * p.ny).toBeLessThan(0);
      expect(p.eps).toBe(0.93);
    }
    // keine Randstücke: an den Gebietsrändern liegt PVC
    expect(patches.some((p) => p.kind !== "surface")).toBe(false);
  });

  it("Randstücke nur an durchsichtigen Randzellen; Außenflächen der Festkörper an Umgebungsseiten", () => {
    // Kupferstreifen entlang der Südseite (untere 0,1 m), Rest Luft
    const doc = rad(
      scene({ shapes: [shape({ kind: "rect", width: 1, height: 0.1 }, { x: 0.5, y: 0.05 })] }),
      { south: { type: "environment" }, west: { type: "environment" } },
    );
    const { patches, exterior } = buildPatches(doc, { patchLength: 0.1 });
    const south = patches.filter((p) => p.side === "south");
    expect(south).toHaveLength(0);
    const west = patches.filter((p) => p.side === "west");
    expect(total(west)).toBeCloseTo(0.9, 10);
    for (const p of west) {
      expect(p.kind).toBe("environment");
      expect(p.eps).toBe(1);
      expect(p.tFixed).toBe(doc.initialTemperature);
      expect([p.nx, p.ny]).toEqual([1, 0]);
    }
    expect(
      patches.filter((p) => p.side === "north").every((p) => p.kind === "reflective" && p.eps === 0),
    ).toBe(true);
    // Außenflächen: Südseite 50 Zellen, Westseite 5 Zellen (Kupfer bis y = 0,1)
    expect(exterior.filter((e) => e.side === "south")).toHaveLength(50);
    expect(exterior.filter((e) => e.side === "west")).toHaveLength(5);
    expect(exterior.filter((e) => e.side === "east")).toHaveLength(0); // reflektierend: keine Außenfläche
    // Oberseite des Streifens strahlt, Unterseite liegt auf dem Gebietsrand (keine Fläche)
    expect(total(patches.filter((p) => p.kind === "surface"))).toBeCloseTo(1, 10);
  });

  it("Formen über den Gebietsrand hinaus werden auf das Gebiet beschnitten", () => {
    const doc = rad(
      scene({ shapes: [shape({ kind: "rect", width: 0.4, height: 0.4 }, { x: 0.1, y: 0.5 })] }),
    );
    const { patches } = buildPatches(doc, { patchLength: 0.05 });
    const surf = patches.filter((p) => p.kind === "surface");
    // sichtbar: rechte Kante (0,4) + oben/unten je 0,3
    expect(total(surf)).toBeCloseTo(1.0, 10);
    for (const p of surf) expect(Math.min(p.x0, p.x1)).toBeGreaterThanOrEqual(0);
  });
});
