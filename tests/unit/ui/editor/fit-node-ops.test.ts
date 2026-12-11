// Knotenbearbeitung von Passpunkt-Splines (Task_57): automatische Knoten passen sich beim Verschieben an,
// feste behalten ihre Griffe; Einfügen/Löschen halten die Kurve glatt; Umschalten glatt ↔ Ecke.
// Orakel: Neuberechnung mit fitSpline aus den neuen Passpunkten (Definition des Verfahrens, gegen Kreis/Gerade
// in fit-spline.test.ts geprüft), Tangentenstetigkeit über Kreuzprodukt, Kurve durch den eingefügten Punkt.
import { describe, expect, it } from "vitest";
import { type FitPoint, fitSpline } from "../../../../src/core/scene/fit-spline";
import { cubicPoint, type PathGeometry, pathFromEllipse, segmentsOf } from "../../../../src/core/scene/path";
import type { PathNode } from "../../../../src/core/scene/types";
import {
  autoNodes,
  deleteFitNode,
  insertFitNode,
  moveFitHandle,
  moveFitNode,
  moveHandle,
  moveNode,
  toggleNodeCorner,
} from "../../../../src/ui/editor/node-ops";

const H = (n: PathNode): number[] => (n.length === 6 ? [n[2], n[3], n[4], n[5]] : [0, 0, 0, 0]);
const smooth = (n: PathNode) => {
  const [ix, iy, ox, oy] = H(n) as [number, number, number, number];
  const li = Math.hypot(ix, iy);
  const lo = Math.hypot(ox, oy);
  return li > 0 && lo > 0 && Math.abs(ix * oy - iy * ox) < 1e-12 * li * lo && ix * ox + iy * oy < 0;
};
const close = (a: readonly PathNode[], b: readonly PathNode[], eps = 1e-12) => {
  expect(a).toHaveLength(b.length);
  a.forEach((n, i) => {
    const m = b[i] as PathNode;
    expect(n.length).toBe(m.length);
    n.forEach((v, j) => {
      expect(Math.abs(v - (m[j] as number))).toBeLessThan(eps);
    });
  });
};

const P: FitPoint[] = [
  { x: 0, y: 0 },
  { x: 0.3, y: 0.02 },
  { x: 0.35, y: 0.3 },
  { x: 0.1, y: 0.4 },
  { x: -0.1, y: 0.2 },
];
const g0 = (): PathGeometry => ({ kind: "path", contours: [fitSpline(P, true)] });
const c0 = (g: PathGeometry) => g.contours[0] as PathNode[];

describe("Passpunkt verschieben", () => {
  it("automatische Kontur: Ergebnis = fitSpline der verschobenen Passpunkte (glatt)", () => {
    const g = moveFitNode(g0(), 0, 2, [0.4, 0.35]);
    const want = fitSpline(
      P.map((p, i) => (i === 2 ? { x: 0.4, y: 0.35 } : p)),
      true,
    );
    close(c0(g), want);
    expect(c0(g).every(smooth)).toBe(true);
  });

  it("Knoten mit gesetzter Tangente behält sie; feste Kontur (Ellipse) verhält sich wie moveNode", () => {
    const pts: FitPoint[] = P.map((p, i) => (i === 3 ? { ...p, tangent: [-0.05, 0.01] } : p));
    const g: PathGeometry = { kind: "path", contours: [fitSpline(pts, true)] };
    const m = moveFitNode(g, 0, 2, [0.4, 0.35]);
    expect(H(c0(m)[3] as PathNode)).toEqual([0.05, -0.01, -0.05, 0.01]);
    const e = pathFromEllipse(0.2, 0.1);
    expect(moveFitNode(e, 0, 1, [0.01, 0.07])).toEqual(moveNode(e, 0, 1, [0.01, 0.07]));
  });
});

describe("Tangentengriff ziehen", () => {
  it("Knoten wird fest (gekoppelt: Richtung gemeinsam, Länge je Seite), automatische Nachbarn rechnen neu", () => {
    const g = g0();
    const n2 = c0(g)[2] as PathNode;
    const target: [number, number] = [n2[0] + 0.02, n2[1] + 0.08];
    const m = moveFitHandle(g, 0, 2, "out", target);
    const h = H(c0(m)[2] as PathNode);
    const ref = H(c0(moveHandle(g, 0, 2, "out", target))[2] as PathNode);
    h.forEach((v, j) => {
      expect(v).toBeCloseTo(ref[j] as number, 15);
    });
    expect(smooth(c0(m)[2] as PathNode)).toBe(true);
    const want = fitSpline(
      P.map((p, i) => (i === 2 ? { ...p, handles: ref as [number, number, number, number] } : p)),
      true,
    );
    close(c0(m), want);
    expect(autoNodes(c0(m))).toEqual([true, true, false, true, true]);
  });
});

describe("Einfügen, Löschen, Umschalten", () => {
  it("Einfügen auf der Kurve: neuer automatischer Passpunkt auf der alten Kurve, alles glatt", () => {
    const g = g0();
    const seg = segmentsOf(c0(g))[1];
    if (!seg) throw new Error();
    const q = cubicPoint(seg, 0.4);
    const m = insertFitNode(g, 0, 1, 0.4);
    expect(c0(m)).toHaveLength(6);
    expect((c0(m)[2] as PathNode)[0]).toBe(q[0]);
    expect((c0(m)[2] as PathNode)[1]).toBe(q[1]);
    expect(c0(m).every(smooth)).toBe(true);
    expect(autoNodes(c0(m)).every(Boolean)).toBe(true);
  });

  it("Löschen: Kurve durch die übrigen Punkte, glatt", () => {
    const m = deleteFitNode(g0(), 0, 2);
    if (!m) throw new Error();
    close(
      c0(m),
      fitSpline(
        P.filter((_, i) => i !== 2),
        true,
      ),
    );
    expect(c0(m).every(smooth)).toBe(true);
    const tri: PathGeometry = { kind: "path", contours: [fitSpline(P.slice(0, 3), true)] };
    expect(deleteFitNode(tri, 0, 0)).toBeNull();
  });

  it("Umschalten glatt → Ecke → glatt", () => {
    const e = toggleNodeCorner(g0(), 0, 1);
    expect(smooth(c0(e)[1] as PathNode)).toBe(false);
    close(
      c0(e),
      fitSpline(
        P.map((p, i) => (i === 1 ? { ...p, corner: true } : p)),
        true,
      ),
    );
    const s = toggleNodeCorner(e, 0, 1);
    close(c0(s), c0(g0()));
  });

  it("autoNodes: Ellipse fest, Passpunkt-Kontur automatisch", () => {
    expect(autoNodes(c0(pathFromEllipse(0.2, 0.2)))).toEqual([false, false, false, false]);
    expect(autoNodes(c0(g0())).every(Boolean)).toBe(true);
  });
});
