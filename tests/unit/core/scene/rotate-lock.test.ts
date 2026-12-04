import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { localToWorld, shapeArea } from "../../../../src/core/scene/geometry";
import {
  LOCK_ALL,
  lockViolation,
  normalizeLock,
  shapeLock,
  toggleLock,
} from "../../../../src/core/scene/lock";
import { flipShape, rotateAbout, selectionPivot, snapAngle } from "../../../../src/core/scene/rotate";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import type { Shape } from "../../../../src/core/scene/types";
import { F, FIELD_COUNT } from "../../../../src/sim/raster/fields";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import { sampleScene } from "./fixtures";

// Task_27: Drehen um einen Punkt, Spiegeln, Sperren. Orakel: Geometrie (fester Punkt, Fläche, Gruppen-
// eigenschaft 4 × 90° = Identität, Spiegelung zweimal = Identität) und die Rasterung der ungedrehten Form.

const L: Shape = {
  id: "l",
  name: "L",
  geometry: {
    kind: "polygon",
    points: [
      [-0.02, -0.02],
      [0.02, -0.02],
      [0.02, -0.01],
      [-0.01, -0.01],
      [-0.01, 0.02],
      [-0.02, 0.02],
    ],
  },
  transform: { x: 0.05, y: 0.04, rotation: 0.3 },
  material: "copper",
  role: { kind: "none" },
};
const world = (s: Shape) =>
  (s.geometry as { points: readonly (readonly [number, number])[] }).points.map((p) =>
    localToWorld(s.transform, p as [number, number]),
  );
const close = (a: number[][], b: number[][], tol = 1e-12) => {
  expect(a.length).toBe(b.length);
  a.forEach((p, i) => {
    expect(Math.abs((p[0] as number) - (b[i]?.[0] as number))).toBeLessThan(tol);
    expect(Math.abs((p[1] as number) - (b[i]?.[1] as number))).toBeLessThan(tol);
  });
};

describe("Drehen um einen Punkt", () => {
  it("Drehpunkt bleibt fest, Fläche unverändert, Weltpunkte um den Winkel gedreht", () => {
    const pivot: [number, number] = [0.07, 0.01];
    const a = 0.7;
    const r = { ...L, ...rotateAbout(L, pivot, a) };
    expect(shapeArea(r)).toBeCloseTo(shapeArea(L), 15);
    const c = Math.cos(a);
    const s = Math.sin(a);
    const expected = world(L).map(([x, y]) => {
      const dx = x - pivot[0];
      const dy = y - pivot[1];
      return [pivot[0] + c * dx - s * dy, pivot[1] + s * dx + c * dy];
    });
    close(world(r), expected);
  });

  it("4 × 90° ergibt die Ausgangslage", () => {
    let s: Shape = L;
    for (let k = 0; k < 4; k++) s = { ...s, ...rotateAbout(s, [0.01, 0.02], Math.PI / 2) };
    close(world(s), world(L));
    expect(Math.abs(s.transform.rotation - L.transform.rotation)).toBeLessThan(1e-12);
  });

  it("Rasten auf 15° und gemeinsamer Drehpunkt der Auswahl", () => {
    expect(snapAngle((44 * Math.PI) / 180, Math.PI / 12)).toBeCloseTo((45 * Math.PI) / 180, 15);
    expect(snapAngle(0.3, 0)).toBe(0.3);
    const b = { ...L, id: "b", transform: { x: 0.15, y: 0.06, rotation: 0 } };
    const p = selectionPivot([L, b]);
    // Mitte der gemeinsamen Hülle
    const xs = [...world(L), ...world(b)].map((q) => q[0] as number);
    const ys = [...world(L), ...world(b)].map((q) => q[1] as number);
    expect(p[0]).toBeCloseTo((Math.min(...xs) + Math.max(...xs)) / 2, 12);
    expect(p[1]).toBeCloseTo((Math.min(...ys) + Math.max(...ys)) / 2, 12);
    expect(selectionPivot([L])).toEqual([L.transform.x, L.transform.y]);
  });
});

describe("Spiegeln", () => {
  for (const axis of ["h", "v"] as const) {
    it(`${axis}: Weltpunkte an der Achse durch den Punkt gespiegelt, zweimal = Ausgangslage`, () => {
      const about: [number, number] = [0.06, 0.03];
      const f = { ...L, ...flipShape(L, axis, about) };
      const expected = world(L).map(([x, y]) =>
        axis === "h" ? [2 * about[0] - (x as number), y] : [x, 2 * about[1] - (y as number)],
      );
      close(world(f), expected as number[][]);
      expect(shapeArea(f)).toBeCloseTo(shapeArea(L), 15);
      const ff = { ...f, ...flipShape(f, axis, about) };
      close(world(ff), world(L));
    });
  }

  it("Ventilator bläst nach dem Spiegeln in die gespiegelte Richtung", () => {
    const fan: Shape = {
      ...L,
      geometry: { kind: "rect", width: 0.04, height: 0.01 },
      role: { kind: "fan", speed: 1 },
      transform: { x: 0.05, y: 0.04, rotation: 0.4 },
    };
    const f = flipShape(fan, "h", [0.05, 0.04]);
    // +x-Achse der Form: (cos θ, sin θ) → (−cos θ, sin θ)
    expect(Math.cos(f.transform.rotation)).toBeCloseTo(-Math.cos(0.4), 14);
    expect(Math.sin(f.transform.rotation)).toBeCloseTo(Math.sin(0.4), 14);
  });
});

describe("Sperren", () => {
  const moved = { geometry: L.geometry, transform: { ...L.transform, x: 0.06 } };
  const rotated = { geometry: L.geometry, transform: { ...L.transform, rotation: 1 } };
  const resized = {
    geometry: { kind: "rect" as const, width: 0.01, height: 0.01 },
    transform: L.transform,
  };

  it("Größe gesperrt: Skalieren verboten, Verschieben und Drehen erlaubt", () => {
    const s = { ...L, locked: { size: true } };
    expect(lockViolation(s, resized)).toBe("size");
    expect(lockViolation(s, moved)).toBeNull();
    expect(lockViolation(s, rotated)).toBeNull();
  });

  it("Lage gesperrt: Drehen nur um die eigene Position", () => {
    const s = { ...L, locked: { position: true } };
    expect(lockViolation(s, moved)).toBe("position");
    expect(lockViolation(s, rotated)).toBeNull();
    expect(lockViolation(s, rotateAbout(s, [0, 0], 0.2))).toBe("position");
  });

  it("alles gesperrt: jede Geometrieänderung verboten, ungesperrt alles erlaubt", () => {
    const s = { ...L, locked: { ...LOCK_ALL } };
    expect(lockViolation(s, moved)).toBe("position");
    expect(lockViolation(s, rotated)).toBe("rotation");
    expect(lockViolation(s, resized)).toBe("size");
    expect(lockViolation(s, flipShape(s, "v", [s.transform.x, s.transform.y]))).not.toBeNull();
    expect(lockViolation(L, resized)).toBeNull();
    expect(lockViolation(s, { geometry: s.geometry, transform: s.transform })).toBeNull();
  });

  it("Stufen: toggleLock sperrt die Größe bzw. entsperrt, normalizeLock entfernt leere Sperren", () => {
    expect(shapeLock(L)).toEqual({ size: false, position: false, rotation: false });
    expect(toggleLock(L)).toEqual({ size: true });
    expect(toggleLock({ ...L, locked: { rotation: true } })).toBeNull();
    expect(normalizeLock({ size: false, position: false })).toBeNull();
    expect(normalizeLock({ size: true, position: false, rotation: true })).toEqual({
      size: true,
      rotation: true,
    });
  });

  it("Kommando updateShape setzt und entfernt die Sperre (ein Undo-Schritt)", () => {
    const d = sampleScene();
    const id = (d.shapes[0] as Shape).id;
    const r = applyCommand(d, { type: "updateShape", id, changes: { locked: { size: true } } });
    expect(r.doc.shapes[0]?.locked).toEqual({ size: true });
    const back = applyCommand(r.doc, r.inverse);
    expect(back.doc.shapes[0]?.locked).toBeUndefined();
    const off = applyCommand(r.doc, { type: "updateShape", id, changes: { locked: null } });
    expect(off.doc.shapes[0] && "locked" in off.doc.shapes[0]).toBe(false);
  });

  it("Datei: Rundreise, Prüfung, alte Dateien unverändert", () => {
    const d = sampleScene();
    const plain = serializeScene(d);
    expect(plain).not.toContain("locked");
    expect(parseScene(plain)).toEqual(d);
    (d.shapes[0] as Shape).locked = { size: true, rotation: true };
    const txt = serializeScene(d);
    expect(parseScene(txt).shapes[0]?.locked).toEqual({ size: true, rotation: true });
    const bad = JSON.parse(txt);
    bad.scene.shapes[0].locked = { size: "ja" };
    expect(() => parseScene(JSON.stringify(bad))).toThrow(/shapes\[0\]\.locked\.size/);
    bad.scene.shapes[0].locked = { scale: true };
    expect(() => parseScene(JSON.stringify(bad))).toThrow(/locked\.scale/);
  });
});

describe("Physik unverändert", () => {
  it("Rasterung der um 90° gedrehten Form = gedrehte Rasterung der ungedrehten", () => {
    const n = 32;
    const d = sampleScene();
    d.domain = { width: 0.08, height: 0.08 };
    d.grid = { nx: n, ny: n };
    d.shapes = [{ ...L, transform: { x: 0.04, y: 0.04, rotation: 0 } }];
    const a = rasterizeScene(d).data;
    const r = { ...L, transform: { x: 0.04, y: 0.04, rotation: 0 } };
    d.shapes = [{ ...r, ...rotateAbout(r, [0.04, 0.04], Math.PI / 2) }];
    const b = rasterizeScene(d).data;
    let maxErr = 0;
    let scale = 0;
    for (let j = 0; j < n; j++)
      for (let i = 0; i < n; i++) {
        // (x, y) → (−y, x) um die Gebietsmitte: Zelle (i, j) → (n−1−j, i)
        const va = a[(j * n + i) * FIELD_COUNT + F.RHOCP] as number;
        const vb = b[(i * n + (n - 1 - j)) * FIELD_COUNT + F.RHOCP] as number;
        maxErr = Math.max(maxErr, Math.abs(va - vb));
        scale = Math.max(scale, Math.abs(va));
      }
    expect(maxErr / scale).toBeLessThan(1e-9);
  });
});
