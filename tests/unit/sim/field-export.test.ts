// Task_20: Feldexport als CSV (x, y, T je Zelle) und als VTK-Bild (Legacy, STRUCTURED_POINTS, für ParaView).
import { describe, expect, it } from "vitest";
import { fieldCsv, fieldVtk } from "../../../src/sim/field-export";

const snap = {
  nx: 3,
  ny: 2,
  tRef: 300,
  theta: Float32Array.from([0, 1, 2, 10, 11, 12]),
  domain: { width: 0.3, height: 0.1 },
};

describe("Feldexport", () => {
  it("CSV: Kopf mit Einheiten, eine Zeile je Zellmittelpunkt (j = 0 unten), Werte in K bzw. °C", () => {
    const k = fieldCsv(snap, "K").trim().split("\n");
    expect(k[0]).toBe("x (m),y (m),T (K)");
    expect(k.length).toBe(1 + 6);
    expect(k[1]).toBe("0.05,0.025,300");
    expect(k[3]).toBe("0.25,0.025,302");
    expect(k[4]).toBe("0.05,0.075,310");
    const c = fieldCsv(snap, "°C").trim().split("\n");
    expect(c[0]).toBe("x (m),y (m),T (°C)");
    expect(c[6]).toBe("0.25,0.075,38.85");
  });

  it("VTK: Kopf, Maße, Abstände, Ursprung im ersten Zellmittelpunkt, Werte in K", () => {
    const v = fieldVtk(snap, "Kupferstab").split("\n");
    expect(v[0]).toBe("# vtk DataFile Version 3.0");
    expect(v[1]).toBe("Heat2D Temperaturfeld: Kupferstab");
    expect(v[2]).toBe("ASCII");
    expect(v[3]).toBe("DATASET STRUCTURED_POINTS");
    expect(v).toContain("DIMENSIONS 3 2 1");
    expect(v).toContain("SPACING 0.1 0.05 1");
    expect(v).toContain("ORIGIN 0.05 0.025 0");
    expect(v).toContain("POINT_DATA 6");
    expect(v).toContain("SCALARS temperature_K double 1");
    const i = v.indexOf("LOOKUP_TABLE default");
    expect(v.slice(i + 1, i + 7).map(Number)).toEqual([300, 301, 302, 310, 311, 312]);
  });
});
