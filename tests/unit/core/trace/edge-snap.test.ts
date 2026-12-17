// Task_77: Kantenfang beim Nachzeichnen über einem Bild. Orakel: analytische Sollkontur des synthetischen Autos
// (photo-fixtures.ts, Szenen C und D auf texturiertem Grund), analytische Abbildung Bildpixel ↔ Welt (Mitte, Größe,
// y nach oben), Stufenkante mit bekannter Lage. Schranken aus Roadmap/Tasks/Task_77.md (Tests).
import { describe, expect, it } from "vitest";
import {
  EdgeSnapper,
  imageToWorld,
  simplifyPolyline,
  worldToImage,
} from "../../../../src/core/trace/edge-snap";
import type { RgbaImage } from "../../../../src/core/trace/trace";
import { carBoundary, H, scenePhoto, W, WHEEL_R, WHEELS } from "./photo-fixtures";

/** Abstand eines Punkts zur Sollkontur (Randpunkte im Abstand ≈ 0,25 px, Gitter-Buckets) */
function nearest(): (p: readonly [number, number]) => number {
  const cell = 4;
  const grid = new Map<number, [number, number][]>();
  for (const q of carBoundary()) {
    const key = Math.floor(q[0] / cell) * 100000 + Math.floor(q[1] / cell);
    const l = grid.get(key);
    if (l) l.push(q);
    else grid.set(key, [q]);
  }
  return ([x, y]) => {
    let best = Infinity;
    const cx = Math.floor(x / cell);
    const cy = Math.floor(y / cell);
    for (let dx = -3; dx <= 3; dx++)
      for (let dy = -3; dy <= 3; dy++)
        for (const [qx, qy] of grid.get((cx + dx) * 100000 + cy + dy) ?? [])
          best = Math.min(best, Math.hypot(qx - x, qy - y));
    return best;
  };
}
const dist = nearest();

/** Polylinie dicht nachabtasten (offen) */
function densifyOpen(p: readonly [number, number][], step = 0.5): [number, number][] {
  const out: [number, number][] = [];
  for (let k = 0; k + 1 < p.length; k++) {
    const [x0, y0] = p[k] as [number, number];
    const [x1, y1] = p[k + 1] as [number, number];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let s = 0; s < n; s++) out.push([x0 + ((x1 - x0) * s) / n, y0 + ((y1 - y0) * s) / n]);
  }
  out.push(p[p.length - 1] as [number, number]);
  return out;
}

/** Punkt auf dem Rad unter dem Winkel a (rad, Bildkoordinaten: y nach unten) */
const onWheel = (k: number, a: number): [number, number] => {
  const [cx, cy] = WHEELS[k] as [number, number];
  return [cx + WHEEL_R * Math.cos(a), cy + WHEEL_R * Math.sin(a)];
};

/**
 * Sollpunkt, Außennormale (Bildpixel); abseits fremder Kanten im Hintergrund (Horizont y = 150, Fassadenende
 * x = 300, Fensterkanten), die im Umkreis gleich nah wie die Autokante lägen
 */
const PROBES: { at: [number, number]; n: [number, number] }[] = [
  { at: [128, 160], n: [-1, 0] },
  { at: [512, 165], n: [1, 0] },
  { at: [340, 70], n: [0, -1] },
  { at: [280, 70], n: [0, -1] },
  { at: [470, 120], n: [0, -1] },
  { at: [160, 120], n: [0, -1] },
  { at: onWheel(0, (3 * Math.PI) / 4), n: [Math.cos((3 * Math.PI) / 4), Math.sin((3 * Math.PI) / 4)] },
  { at: onWheel(1, Math.PI / 4), n: [Math.cos(Math.PI / 4), Math.sin(Math.PI / 4)] },
];

describe("Abbildung Bildpixel ↔ Welt", () => {
  // Bild 640 × 260 px, Mitte (1,5 | −0,4) m, 2,4 m × 0,8 m (in x und y verschieden gestreckt)
  const box = { x: 1.5, y: -0.4, width: 2.4, height: 0.8 };
  it("analytische Matrix: X = x₀ + px · b/W, Y = y₁ − py · h/H", () => {
    for (const [px, py] of [
      [0, 0],
      [640, 260],
      [100.5, 37.25],
      [320, 130],
    ] as [number, number][]) {
      const [X, Y] = imageToWorld(box, W, H, [px, py]);
      expect(X).toBeCloseTo(1.5 - 1.2 + (px * 2.4) / 640, 12);
      expect(Y).toBeCloseTo(-0.4 + 0.4 - (py * 0.8) / 260, 12);
      const back = worldToImage(box, W, H, [X, Y]);
      expect(back[0]).toBeCloseTo(px, 9);
      expect(back[1]).toBeCloseTo(py, 9);
    }
  });
});

describe("Punkt an die Kante rasten (Szene C, texturierter Grund)", () => {
  const snapper = new EdgeSnapper(scenePhoto("C"));
  for (const sign of [1, -1]) {
    it(`Klick 4 px ${sign > 0 ? "außen" : "innen"} neben der Kontur → ≤ 1 px von der Sollkontur`, () => {
      for (const { at, n } of PROBES) {
        // Dachkante oben: 8 px darunter beginnt die Scheibe – innen nur, wo keine zweite Kante gleich nah liegt
        if (sign < 0 && n[1] === -1 && at[1] === 70) continue;
        const click: [number, number] = [at[0] + 4 * sign * n[0], at[1] + 4 * sign * n[1]];
        const s = snapper.snap(click, 6);
        expect(s, `Probe ${at}`).not.toBeNull();
        expect(dist(s as [number, number]), `Probe ${at} → ${s}`).toBeLessThanOrEqual(1);
      }
    });
  }

  it("ohne Kante im Umkreis (glatte Fläche): null", () => {
    const img: RgbaImage = { width: 64, height: 64, data: new Uint8ClampedArray(64 * 64 * 4).fill(200) };
    expect(new EdgeSnapper(img).snap([32, 32], 6)).toBeNull();
  });

  it("Stufenkante bei x = 40: Teilpixel-Lage ≤ 0,25 px", () => {
    const w = 80;
    const h = 60;
    const data = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const p = 4 * (j * w + i);
        const v = i < 40 ? 30 : 220;
        data[p] = v;
        data[p + 1] = v;
        data[p + 2] = v;
        data[p + 3] = 255;
      }
    const s = new EdgeSnapper({ width: w, height: h, data }).snap([43.2, 30.5], 6) as [number, number];
    expect(Math.abs(s[0] - 40)).toBeLessThanOrEqual(0.25);
    expect(s[1]).toBeCloseTo(30.5, 6);
  });
});

describe("Live-Wire-Abschnitt zwischen zwei Klicks", () => {
  const cases: { scene: "C" | "D"; a: [number, number]; b: [number, number]; name: string }[] = [
    { scene: "C", a: [124, 144], b: [176, 116], name: "Bug → Dachansatz (Rundung)" },
    { scene: "C", a: [205, 92], b: [300, 66], name: "Frontscheibe → Dach" },
    { scene: "C", a: [300, 66], b: [424, 90], name: "Dach → Heckscheibe" },
    { scene: "C", a: [516, 165], b: [480, 194], name: "Heck → Schweller" },
    { scene: "D", a: [516, 165], b: [480, 194], name: "Heck → Schweller (helles Auto vor hellem Grund)" },
    {
      scene: "C",
      a: onWheel(1, 0.25 * Math.PI).map((v) => v + 3) as [number, number],
      b: [380, 194],
      name: "Rad hinten",
    },
  ];
  for (const c of cases) {
    it(`Szene ${c.scene}, ${c.name}: mittlerer Abstand ≤ 1 px, größter ≤ 2 px`, () => {
      const snapper = new EdgeSnapper(scenePhoto(c.scene));
      const a = snapper.snap(c.a, 6) ?? c.a;
      const b = snapper.snap(c.b, 6) ?? c.b;
      const path = snapper.path(a, b, 0.5);
      expect(path[0]).toEqual(a);
      expect(path[path.length - 1]).toEqual(b);
      const d = densifyOpen(path).map(dist);
      const mean = d.reduce((s, v) => s + v, 0) / d.length;
      expect(mean, c.name).toBeLessThanOrEqual(1);
      expect(Math.max(...d), c.name).toBeLessThanOrEqual(2);
    });
  }

  it("Polylinie vereinfacht: Gerade → nur Endpunkte, Abweichung ≤ Toleranz", () => {
    const line: [number, number][] = Array.from({ length: 50 }, (_, k) => [k, 0.1 * Math.sin(k)]);
    expect(simplifyPolyline(line, 0.5)).toEqual([line[0], line[49]]);
    const arc: [number, number][] = Array.from({ length: 200 }, (_, k) => {
      const t = (k / 199) * Math.PI;
      return [50 * Math.cos(t), 50 * Math.sin(t)];
    });
    const s = simplifyPolyline(arc, 0.5);
    expect(s.length).toBeLessThan(40);
    for (const [x, y] of densifyOpen(s, 0.25))
      expect(Math.abs(Math.hypot(x, y) - 50)).toBeLessThanOrEqual(0.5 + 1e-9);
  });
});

describe("Leistung (1024-px-Bild)", () => {
  it("Vorschau je Mausbewegung im Mittel ≤ 16 ms (Weg entlang der Kontur, Schritte 4 px)", () => {
    // Szene C auf 1024 × 416 vergrößert (nächster Nachbar), Anker vorn am Dach, Zeiger wandert über das Dach
    const src = scenePhoto("C");
    const f = 1.6;
    const w = Math.round(W * f);
    const h = Math.round(H * f);
    const data = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const q = 4 * (Math.min(H - 1, Math.floor(j / f)) * W + Math.min(W - 1, Math.floor(i / f)));
        for (let c = 0; c < 4; c++) data[4 * (j * w + i) + c] = src.data[q + c] as number;
      }
    const t0 = performance.now();
    const snapper = new EdgeSnapper({ width: w, height: h, data });
    const prep = performance.now() - t0;
    const a: [number, number] = [205 * f, 92 * f];
    const times: number[] = [];
    for (let x = 230 * f; x <= 390 * f; x += 4) {
      const t = performance.now();
      const b = snapper.snap([x, 67 * f], 6) ?? ([x, 67 * f] as [number, number]);
      snapper.path(a, b, 0.5);
      times.push(performance.now() - t);
    }
    const mean = times.reduce((s, v) => s + v, 0) / times.length;
    console.info(
      `Kantenfang 1024 px: Vorbereitung ${prep.toFixed(0)} ms, Bewegung Mittel ${mean.toFixed(2)} ms, max ${Math.max(...times).toFixed(1)} ms`,
    );
    expect(mean).toBeLessThanOrEqual(16);
  });
});
