// Task_46: Werkzeuglogik des Dialogs „Umrisse erkennen“ ohne DOM – Ansicht (Einpassen, Zoom um einen Punkt,
// Umrechnung Bildschirm ↔ Bildanteile), Klickauswahl („erster Klick wählt nur dieses Teil“), Löcher per Klick,
// Rahmen mit acht Griffen, Foto-Hinweis, Rückgängig im Dialog. Orakel: analytische Bilder (Kreise, Ring).
import { describe, expect, it } from "vitest";
import { prepareTrace, type RgbaImage, traceParts, traceResult } from "../../../../src/core/trace/trace";
import {
  anchorAt,
  clickPick,
  dragFrame,
  fitView,
  frameHandle,
  History,
  invertPicks,
  largestPick,
  moveAnchor,
  photoHint,
  screenToUV,
  uvToScreen,
  zoomView,
} from "../../../../src/ui/editor/trace-tools";

function image(w: number, h: number, inside: (x: number, y: number) => boolean): RgbaImage {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      let n = 0;
      for (let a = 0; a < 4; a++)
        for (let b = 0; b < 4; b++) if (inside(i + (a + 0.5) / 4, j + (b + 0.5) / 4)) n++;
      const p = 4 * (j * w + i);
      data[p] = data[p + 1] = data[p + 2] = Math.round(255 * (1 - n / 16));
      data[p + 3] = 255;
    }
  return { width: w, height: h, data };
}
const d2 = (x: number, y: number, cx: number, cy: number) => (x - cx) ** 2 + (y - cy) ** 2;
// Ring R 60 / r 35 um (100, 100); Scheiben r 20 um (185, 190) und r 10 um (30, 190)
const IMG = image(
  220,
  220,
  (x, y) =>
    (d2(x, y, 100, 100) < 3600 && d2(x, y, 100, 100) > 1225) ||
    d2(x, y, 185, 190) < 400 ||
    d2(x, y, 30, 190) < 100,
);
const uv = (x: number, y: number) => [x / 220, y / 220] as const;
const TP = traceParts(prepareTrace(IMG, { blur: 0 }), { threshold: 0.5, minArea: 0 });
const chosen = (picks: {
  select: readonly (readonly [number, number])[];
  holes: readonly (readonly [number, number])[];
}) => traceResult(TP, { select: picks.select, holes: picks.holes, detail: 1 });

describe("Ansicht", () => {
  it("Einpassen zentriert mit Rand; Bildschirm ↔ Bildanteile sind invers; Zoom hält den Punkt fest", () => {
    const v = fitView(500, 300, 220, 110, 4);
    expect(v.s).toBeCloseTo((500 - 8) / 220, 12);
    expect(v.oy).toBeCloseTo((300 - v.s * 110) / 2, 12);
    const [u, w] = screenToUV(v, 220, 110, 123, 77);
    const [x, y] = uvToScreen(v, 220, 110, u, w);
    expect(x).toBeCloseTo(123, 9);
    expect(y).toBeCloseTo(77, 9);
    const z = zoomView(v, 2.5, 123, 77, 0.1, 40);
    expect(z.s).toBeCloseTo(v.s * 2.5, 12);
    const [x2, y2] = uvToScreen(z, 220, 110, u, w);
    expect(x2).toBeCloseTo(123, 9);
    expect(y2).toBeCloseTo(77, 9);
    expect(zoomView(v, 1e6, 0, 0, 0.1, 40).s).toBe(40);
  });
});

describe("Klickauswahl", () => {
  it("erster Klick wählt nur dieses Teil, zweiter Klick auf ein anderes fügt hinzu, erneuter Klick nimmt weg", () => {
    const none = { select: [], holes: [] };
    expect(chosen(none).stats.parts).toBe(3);
    const a = clickPick(TP, none, uv(152, 100), 6);
    expect(chosen(a).stats.parts).toBe(1);
    expect(chosen(a).stats.holes).toBe(1);
    const b = clickPick(TP, a, uv(185, 190), 6);
    expect(chosen(b).stats.parts).toBe(2);
    const c = clickPick(TP, b, uv(50, 100), 6); // anderer Punkt im Ring nimmt den Ring weg
    expect(chosen(c).stats.parts).toBe(1);
    expect(c.select).toHaveLength(1);
    expect(clickPick(TP, c, uv(5, 5), 6)).toBe(c); // ins Leere: unverändert
  });
  it("Klick ins Loch eines gewählten Teils füllt es, zweiter Klick öffnet es wieder", () => {
    const a = clickPick(TP, { select: [], holes: [] }, uv(152, 100), 6);
    const f = clickPick(TP, a, uv(100, 100), 6);
    expect(chosen(f).stats).toMatchObject({ parts: 1, holes: 0 });
    const o = clickPick(TP, f, uv(110, 95), 6);
    expect(chosen(o).stats).toMatchObject({ parts: 1, holes: 1 });
  });
  it("Nur größtes und Umkehren", () => {
    const l = largestPick(TP);
    expect(chosen(l).stats).toMatchObject({ parts: 1, holes: 1 });
    const inv = invertPicks(TP, l, { keep: "all", fillHoles: false });
    expect(chosen(inv).stats.parts).toBe(2);
    expect(chosen(inv).stats.holes).toBe(0);
  });
});

describe("Rahmen", () => {
  const v = fitView(440, 440, 220, 220, 0); // s = 2
  const F = [0.25, 0.25, 0.75, 0.75] as const; // Bildschirm 110 … 330
  it("Griffe: Ecken, Kanten, Inneres (verschieben), außerhalb nichts", () => {
    expect(frameHandle(F, v, 220, 220, 110, 110, 6)).toBe("nw");
    expect(frameHandle(F, v, 220, 220, 330, 220, 6)).toBe("e");
    expect(frameHandle(F, v, 220, 220, 220, 334, 6)).toBe("s");
    expect(frameHandle(F, v, 220, 220, 200, 200, 6)).toBe("move");
    expect(frameHandle(F, v, 220, 220, 20, 20, 6)).toBeNull();
  });
  it("Ziehen: Ecke verändert zwei Kanten, Verschieben bleibt im Bild, Überkreuzen wird normalisiert", () => {
    expect(dragFrame(F, "nw", -0.1, -0.05)).toEqual([0.15, 0.2, 0.75, 0.75]);
    expect(dragFrame(F, "move", 0.5, 0)).toEqual([0.5, 0.25, 1, 0.75]);
    const x = dragFrame(F, "e", -0.7, 0);
    expect(x[0]).toBeCloseTo(0.05, 12);
    expect(x[2]).toBeCloseTo(0.25, 12);
  });
});

describe("Anker nachträglich verschieben (Nachfahren)", () => {
  // Bild 200 × 100, Ansicht 2-fach mit Versatz (10, 20): Anker (u, v) liegt am Bildschirm bei (10 + 400u, 20 + 200v)
  const V = { s: 2, ox: 10, oy: 20 };
  const closed = [
    [
      [0.1, 0.1],
      [0.5, 0.1],
      [0.5, 0.5],
    ],
  ] as const;
  const open = [
    [0.7, 0.7],
    [0.9, 0.7],
  ] as const;
  it("Treffer in Bildschirmpixeln: nächster Anker innerhalb der Fangweite, offener Zug als Ring −1", () => {
    expect(anchorAt(closed, open, V, 200, 100, 10 + 400 * 0.5 + 3, 20 + 200 * 0.1 - 2, 6)).toEqual({
      ring: 0,
      k: 1,
    });
    expect(anchorAt(closed, open, V, 200, 100, 10 + 400 * 0.9, 20 + 200 * 0.7 + 5, 6)).toEqual({
      ring: -1,
      k: 1,
    });
    // knapp außerhalb (7 px)
    expect(anchorAt(closed, open, V, 200, 100, 10 + 400 * 0.1 + 7, 20 + 200 * 0.1, 6)).toBeNull();
    // Fangweite wächst nicht mit dem Zoom: bei 8-fach liegen 3 px nur 0,375 Bildpixel daneben, trifft weiterhin
    const Z = { s: 8, ox: 0, oy: 0 };
    expect(anchorAt(closed, open, Z, 200, 100, 8 * 0.5 * 200 + 3, 8 * 0.5 * 100, 6)).toEqual({
      ring: 0,
      k: 2,
    });
    // zwei Anker in Reichweite: der nähere gewinnt
    const near = [
      [
        [0.5, 0.5],
        [0.505, 0.5],
      ],
    ] as const;
    expect(anchorAt(near, [], V, 200, 100, 10 + 400 * 0.505 - 0.5, 20 + 100, 6)).toEqual({ ring: 0, k: 1 });
  });
  it("Verschieben ändert genau einen Anker, alles andere bleibt; Lage auf das Bild begrenzt", () => {
    const a = moveAnchor(closed, open, { ring: 0, k: 2 }, [0.6, 0.4]);
    expect(a.path).toEqual([
      [
        [0.1, 0.1],
        [0.5, 0.1],
        [0.6, 0.4],
      ],
    ]);
    expect(a.open).toBe(open);
    const b = moveAnchor(closed, open, { ring: -1, k: 0 }, [1.3, -0.2]);
    expect(b.open).toEqual([
      [1, 0],
      [0.9, 0.7],
    ]);
    expect(b.path).toBe(closed);
    // unbekannter Anker: unverändert
    const c = moveAnchor(closed, open, { ring: 3, k: 0 }, [0.2, 0.2]);
    expect(c.path).toBe(closed);
    expect(c.open).toBe(open);
  });
});

describe("Foto-Hinweis und Verlauf", () => {
  it("Hinweis bei mehr als 8 Teilen oder wenn das größte Teil zwei Bildränder berührt", () => {
    expect(photoHint(TP)).toBe(false);
    const many = image(200, 40, (x, y) => d2((x % 20) - 10, y, 0, 20) < 36);
    expect(photoHint(traceParts(prepareTrace(many, { blur: 0 }), { threshold: 0.5, minArea: 0 }))).toBe(true);
    const corner = image(100, 100, (x, y) => x < 60 && y < 50);
    expect(photoHint(traceParts(prepareTrace(corner, { blur: 0 }), { threshold: 0.5, minArea: 0 }))).toBe(
      true,
    );
  });
  it("Verlauf: Rückgängig/Wiederholen, neuer Schritt verwirft die Zukunft, gleicher Zustand zählt nicht", () => {
    const h = new History({ n: 0 });
    h.push({ n: 1 });
    h.push({ n: 2 });
    expect(h.undo()).toEqual({ n: 1 });
    expect(h.canRedo).toBe(true);
    h.push({ n: 5 });
    expect(h.canRedo).toBe(false);
    expect(h.undo()).toEqual({ n: 1 });
    expect(h.undo()).toEqual({ n: 0 });
    expect(h.canUndo).toBe(false);
    expect(h.undo()).toEqual({ n: 0 });
    expect(h.redo()).toEqual({ n: 1 });
    const len = h.size;
    h.push({ n: 1 });
    expect(h.size).toBe(len);
  });
});
