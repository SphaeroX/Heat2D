// Task_52: Gitterfelder der Ergebnisse – Mittelung auf ein gröberes Gitter (flächentreu) und Differenzfeld.
import { describe, expect, it } from "vitest";
import { differenceField, type GridField, reduceField, remapField } from "../../../../src/core/project/field";

/** Feld aus einer Funktion der Zellmittelpunkte */
function sampled(
  nx: number,
  ny: number,
  w: number,
  h: number,
  f: (x: number, y: number) => number,
): GridField {
  const data = new Float64Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) data[j * nx + i] = f(((i + 0.5) * w) / nx, ((j + 0.5) * h) / ny);
  return { nx, ny, width: w, height: h, data };
}

const mean = (f: GridField) => {
  let s = 0;
  for (let k = 0; k < f.data.length; k++) s += f.data[k] as number;
  return s / f.data.length;
};

describe("remapField", () => {
  it("Mittelung 2:1 erhält den Flächenmittelwert exakt und mittelt je 2×2-Block", () => {
    let seed = 7;
    const rnd = () => {
      seed = (seed * 16807) % 2147483647;
      return seed / 2147483647;
    };
    const fine = sampled(8, 6, 0.4, 0.3, () => 280 + 40 * rnd());
    const coarse = remapField(fine, 4, 3);
    expect(coarse).toMatchObject({ nx: 4, ny: 3, width: 0.4, height: 0.3 });
    expect(mean(coarse)).toBeCloseTo(mean(fine), 12);
    const at = (f: GridField, i: number, j: number) => f.data[j * f.nx + i] as number;
    for (let J = 0; J < 3; J++)
      for (let I = 0; I < 4; I++) {
        const m =
          (at(fine, 2 * I, 2 * J) +
            at(fine, 2 * I + 1, 2 * J) +
            at(fine, 2 * I, 2 * J + 1) +
            at(fine, 2 * I + 1, 2 * J + 1)) /
          4;
        expect(at(coarse, I, J)).toBeCloseTo(m, 12);
      }
  });

  it("nicht ganzzahliges Verhältnis: Flächenmittel bleibt, Überlappung von Hand (3 → 2 Zellen)", () => {
    const fine = sampled(9, 7, 0.9, 0.7, (x, y) => 300 + 50 * x - 20 * y);
    expect(mean(remapField(fine, 4, 3))).toBeCloseTo(mean(fine), 12);
    // 1D: Zellen a, b, c → (a + b/2)/1,5 und (b/2 + c)/1,5
    const r = remapField({ nx: 3, ny: 1, width: 3, height: 1, data: [1, 4, 10] }, 2, 1);
    expect(r.data[0]).toBeCloseTo((1 + 2) / 1.5, 12);
    expect(r.data[1]).toBeCloseTo((2 + 10) / 1.5, 12);
  });

  it("gleiches Gitter: Werte unverändert", () => {
    const f = sampled(3, 2, 1, 1, (x, y) => x + 10 * y);
    expect(Array.from(remapField(f, 3, 2).data)).toEqual(Array.from(f.data));
  });
});

describe("reduceField", () => {
  it("begrenzt die längere Seite, behält das Seitenverhältnis", () => {
    const f = sampled(256, 128, 2, 1, (x) => x);
    const r = reduceField(f, 64);
    expect([r.nx, r.ny]).toEqual([64, 32]);
    expect(mean(r)).toBeCloseTo(mean(f), 12);
    expect(reduceField(f, 512)).toBe(f);
  });
});

describe("differenceField", () => {
  it("zwei lineare Profile: Differenz = analytische Differenz (1e-12)", () => {
    const a = sampled(20, 10, 0.2, 0.1, (x) => 373.15 - 800 * x);
    const b = sampled(20, 10, 0.2, 0.1, (x) => 353.15 - 600 * x);
    const d = differenceField(a, b);
    if (!d.ok) throw new Error("Gebiet");
    for (let j = 0; j < 10; j++)
      for (let i = 0; i < 20; i++) {
        const x = ((i + 0.5) * 0.2) / 20;
        expect(d.field.data[j * 20 + i]).toBeCloseTo(20 - 200 * x, 12);
      }
    expect(d.maxAbs).toBeCloseTo(Math.max(Math.abs(20 - 200 * 0.005), Math.abs(20 - 200 * 0.195)), 12);
  });

  it("unterschiedliche Gitter werden auf das gröbere gemittelt", () => {
    const lin = (x: number) => 300 + 100 * x;
    const a = sampled(40, 20, 0.2, 0.1, lin);
    const b = sampled(20, 10, 0.2, 0.1, (x) => lin(x) - 5);
    const d = differenceField(a, b);
    if (!d.ok) throw new Error("Gebiet");
    expect([d.field.nx, d.field.ny]).toEqual([20, 10]);
    for (const v of d.field.data) expect(v).toBeCloseTo(5, 10);
  });

  it("anderes Gebiet: kein Differenzfeld", () => {
    const a = sampled(4, 4, 0.2, 0.1, () => 1);
    const b = sampled(4, 4, 0.2, 0.2, () => 1);
    expect(differenceField(a, b)).toEqual({ ok: false, reason: "domain" });
  });
});
