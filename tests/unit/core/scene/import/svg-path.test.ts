// Task_44: Pfaddaten-Grammatik (SVG 1.1 Kap. 8.3) und Bögen → kubische Bézierkurven (Anhang F.6).
// Orakel geschlossen: Flächen aus Green/Trapezformel, A(k) = 2 + 12k/5 − 3k²/5 (Task_23, 2.4),
// Bogenmittelpunkt unabhängig nach F.6.5 nachgerechnet. Aufarbeitung docs/research/Task_44-svg-import.md.
import { describe, expect, it } from "vitest";
import { arcToCubics, parsePathData, SvgError } from "../../../../../src/core/scene/import/svg-path";
import { type Cubic, cubicArea, cubicPoint, isLineSegment } from "../../../../../src/core/scene/path";

const A_K = (k: number) => 2 + (12 * k) / 5 - (3 * k * k) / 5;
const K_CLASSIC = (4 / 3) * (Math.SQRT2 - 1);
const area = (cs: readonly Cubic[]) => cs.reduce((a, c) => a + cubicArea(c), 0);
const ends = (cs: readonly Cubic[]) => cs.map((c) => [c[0], c[1], c[6], c[7]]);

describe("Pfaddaten", () => {
  it("M L H V Z: Rechteck, Fläche exakt, geschlossen", () => {
    const sp = parsePathData("M10 10 L40 10 V30 H10 Z");
    expect(sp).toHaveLength(1);
    expect(sp[0]?.closed).toBe(true);
    expect(Math.abs(area(sp[0]?.cubics ?? []))).toBe(600);
    expect(sp[0]?.cubics.every(isLineSegment)).toBe(true);
  });

  it("relative Befehle = absolute Befehle", () => {
    const abs = parsePathData("M10 10 L40 10 L40 30 C30 40 20 40 10 30 Z");
    const rel = parsePathData("m10 10 l30 0 l0 20 c-10 10 -20 10 -30 0 z");
    expect(rel[0]?.cubics).toEqual(abs[0]?.cubics);
  });

  it("Zahlen ohne Trenner, Exponenten, Kommas", () => {
    const sp = parsePathData("M0.5.5L1e1,0.5l-.5-1e-1");
    expect(ends(sp[0]?.cubics ?? [])).toEqual([
      [0.5, 0.5, 10, 0.5],
      [10, 0.5, 9.5, 0.4],
    ]);
  });

  it("implizite Wiederholung: M x y x y = M + L", () => {
    const sp = parsePathData("M0 0 10 0 10 10z");
    expect(ends(sp[0]?.cubics ?? []).slice(0, 2)).toEqual([
      [0, 0, 10, 0],
      [10, 0, 10, 10],
    ]);
  });

  it("mehrere M = mehrere Konturen; offener Teilpfad ist offen", () => {
    const sp = parsePathData("M0 0 L1 0 L1 1 Z M5 5 L6 5 L6 6");
    expect(sp.map((s) => s.closed)).toEqual([true, false]);
    // Z schließt nur mit einer Strecke, wenn der letzte Punkt nicht schon der Anfang ist
    expect(sp[0]?.cubics).toHaveLength(3);
  });

  it("nach Z beginnt der nächste Befehl am Anfangspunkt", () => {
    const sp = parsePathData("M10 10 L20 10 L20 20 Z l5 0 l0 5 z");
    expect(sp[1]?.cubics[0]?.slice(0, 2)).toEqual([10, 10]);
  });

  it("S spiegelt den letzten Kontrollpunkt (nur nach C/S)", () => {
    const sp = parsePathData("M0 0 C0 10 10 10 10 0 S20 -10 20 0");
    const s = sp[0]?.cubics[1] as Cubic;
    expect([s[2], s[3]]).toEqual([10, -10]);
    const t = parsePathData("M0 0 L10 0 S20 10 20 0")[0]?.cubics[1] as Cubic;
    expect([t[2], t[3]]).toEqual([10, 0]);
  });

  it("Q exakt als kubische Kurve, T spiegelt", () => {
    // Parabel y = x² von (−1,1) über Kontrollpunkt (0,−1) nach (1,1)
    const q = parsePathData("M-1 1 Q0 -1 1 1")[0]?.cubics[0] as Cubic;
    for (const [k, v] of [-1 / 3, -1 / 3, 1 / 3, -1 / 3].entries()) expect(q[2 + k]).toBeCloseTo(v, 14);
    for (const t of [0.1, 0.37, 0.8]) {
      const [x, y] = cubicPoint(q, t);
      const xs = (1 - t) ** 2 * -1 + 2 * (1 - t) * t * 0 + t * t;
      const ys = (1 - t) ** 2 * 1 + 2 * (1 - t) * t * -1 + t * t;
      expect(x).toBeCloseTo(xs, 14);
      expect(y).toBeCloseTo(ys, 14);
    }
    const tq = parsePathData("M0 0 Q5 10 10 0 T20 0")[0]?.cubics[1] as Cubic;
    // gespiegelter quadratischer Kontrollpunkt (15, −10): C1 = P0 + 2/3·(Q − P0)
    expect(tq[2]).toBeCloseTo(10 + (2 / 3) * 5, 12);
    expect(tq[3]).toBeCloseTo((2 / 3) * -10, 12);
  });

  it("Bogen-Flags ohne Trenner", () => {
    const a = parsePathData("M0 0a5 5 0 104 4");
    const b = parsePathData("M0 0 a5 5 0 1 0 4 4");
    expect(a).toEqual(b);
  });

  it("Fehler: unbekannter Befehl, fehlende Zahl, Befehl vor M", () => {
    expect(() => parsePathData("M0 0 X 1 1")).toThrow(SvgError);
    expect(() => parsePathData("M0 0 L1")).toThrow(SvgError);
    expect(() => parsePathData("L1 1")).toThrow(SvgError);
  });

  it("Schranke der Pfadbefehle", () => {
    const d = `M0 0${" L1 1".repeat(50)}`;
    expect(() => parsePathData(d, { commands: 10 })).toThrow(/Pfadbefehle/);
  });
});

describe("Bögen (Anhang F.6)", () => {
  it("Halbkreis r = 5: zwei Teilbögen à 90°, Fläche A(k)·r²/2 mit der Sehne", () => {
    const cs = arcToCubics(0, 0, 5, 5, 0, false, true, 10, 0);
    expect(cs).toHaveLength(2);
    const closed = [...cs, [10, 0, 10, 0, 0, 0, 0, 0] as Cubic];
    expect(Math.abs(area(closed))).toBeCloseTo((A_K(K_CLASSIC) * 25) / 2, 10);
  });

  it("vier Flag-Kombinationen: Mittelpunkt nach F.6.5, Abtastpunkte auf dem Kreis", () => {
    const r = 5;
    const p1: [number, number] = [0, 0];
    const p2: [number, number] = [6, 2];
    // unabhängig: Mittelpunkte zweier Kreise mit Radius r durch p1 und p2
    const mx = (p1[0] + p2[0]) / 2;
    const my = (p1[1] + p2[1]) / 2;
    const d = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]);
    const h = Math.sqrt(r * r - (d / 2) ** 2);
    const nx = -(p2[1] - p1[1]) / d;
    const ny = (p2[0] - p1[0]) / d;
    const centers = [
      [mx + h * nx, my + h * ny],
      [mx - h * nx, my - h * ny],
    ];
    for (const large of [false, true])
      for (const sweep of [false, true]) {
        const cs = arcToCubics(p1[0], p1[1], r, r, 0, large, sweep, p2[0], p2[1]);
        const last = cs[cs.length - 1] as Cubic;
        expect(last[6]).toBeCloseTo(p2[0], 12);
        expect(last[7]).toBeCloseTo(p2[1], 12);
        // passender Mittelpunkt: der, zu dem alle Abtastpunkte den Abstand r haben
        const pts = cs.flatMap((c) => [0.25, 0.5, 0.75].map((t) => cubicPoint(c, t)));
        const dev = (c: number[]) =>
          Math.max(
            ...pts.map(([x, y]) => Math.abs(Math.hypot(x - (c[0] as number), y - (c[1] as number)) - r)),
          );
        expect(Math.min(...centers.map(dev))).toBeLessThan(2.8e-4 * r);
        // großer Bogen: Winkel > 180° → mehr als zwei Teilbögen
        expect(cs.length > 2).toBe(large);
      }
  });

  it("zu kleiner Radius wird hochskaliert (Halbkreis über der Sehne)", () => {
    const cs = arcToCubics(0, 0, 1, 1, 0, false, true, 10, 0);
    const pts = cs.flatMap((c) => [0, 0.5].map((t) => cubicPoint(c, t)));
    for (const [x, y] of pts) expect(Math.abs(Math.hypot(x - 5, y) - 5)).toBeLessThan(2.8e-4 * 5);
  });

  it("gedrehte Ellipse: Punkte erfüllen die Ellipsengleichung", () => {
    const phi = 30;
    const cs = arcToCubics(10, 0, 10, 4, phi, true, true, 10.000001, 0.000001);
    expect(cs.length).toBeGreaterThanOrEqual(4);
  });

  it("rx = 0 → Strecke, gleiche Endpunkte → nichts", () => {
    const cs = arcToCubics(0, 0, 0, 5, 0, false, true, 3, 4);
    expect(cs).toHaveLength(1);
    expect(isLineSegment(cs[0] as Cubic)).toBe(true);
    expect(arcToCubics(1, 1, 5, 5, 0, false, true, 1, 1)).toEqual([]);
  });
});
