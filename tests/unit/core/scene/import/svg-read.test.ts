// Task_44: SVG-Leser (XML-Teilmenge, Grundformen, Transformationen, Einheiten, Stile, use, Sicherheit).
// Orakel geschlossen: Flächen aus Trapezformel/Green, A(k) (Task_23, 2.4), Determinante der Abbildung, CSS-Einheiten
// (96 px/in). Aufarbeitung docs/research/Task_44-svg-import.md, Abschnitte 2, 3, 7, 9.
import { describe, expect, it, vi } from "vitest";
import { readSvg } from "../../../../../src/core/scene/import/svg";
import { SvgError } from "../../../../../src/core/scene/import/svg-path";
import type { ImportOutline } from "../../../../../src/core/scene/import/types";
import { cubicArea, K_CIRCLE } from "../../../../../src/core/scene/path";

const A_K = (k: number) => 2 + (12 * k) / 5 - (3 * k * k) / 5;
const svg = (body: string, attrs = 'viewBox="0 0 100 100"') =>
  `<svg xmlns="http://www.w3.org/2000/svg" ${attrs}>${body}</svg>`;
/** Fläche einer Umrisslinie mit einer Kontur (Betrag der vorzeichenbehafteten Fläche) */
const area1 = (o: ImportOutline | undefined) =>
  Math.abs((o?.contours[0]?.cubics ?? []).reduce((a, c) => a + cubicArea(c), 0));
const one = (body: string, attrs?: string) => {
  const r = readSvg(svg(body, attrs));
  expect(r.outlines).toHaveLength(1);
  return r.outlines[0] as ImportOutline;
};

describe("Grundformen", () => {
  it("rect 30 × 20 → 600 exakt, gefüllt, schwarz (Standard)", () => {
    const o = one('<rect x="10" y="10" width="30" height="20"/>');
    expect(area1(o)).toBe(600);
    expect(o.fill).toBe(true);
    expect(o.group).toBe("#000000");
    expect(o.contours[0]?.closed).toBe(true);
  });

  it("rect mit rx = ry = 4 → 600 − (4 − A(K_CIRCLE))·16; nur rx gesetzt → ry = rx", () => {
    const want = 600 - (4 - A_K(K_CIRCLE)) * 16;
    expect(area1(one('<rect width="30" height="20" rx="4" ry="4"/>'))).toBeCloseTo(want, 11);
    expect(area1(one('<rect width="30" height="20" rx="4"/>'))).toBeCloseTo(want, 11);
    // zu großer Radius auf halbe Seite begrenzt
    expect(area1(one('<rect width="30" height="20" rx="40" ry="40"/>'))).toBeCloseTo(
      600 - (4 - A_K(K_CIRCLE)) * 150,
      10,
    );
  });

  it("circle r = 10 → A(K_CIRCLE)·100, ellipse 12 × 5 → A·60", () => {
    expect(area1(one('<circle cx="50" cy="50" r="10"/>'))).toBeCloseTo(A_K(K_CIRCLE) * 100, 11);
    expect(area1(one('<ellipse cx="50" cy="50" rx="12" ry="5"/>'))).toBeCloseTo(A_K(K_CIRCLE) * 60, 11);
  });

  it("polygon → Trapezformel; polyline gefüllt = geschlossenes Polygon", () => {
    const pts = [
      [0, 0],
      [40, 0],
      [50, 30],
      [10, 45],
    ];
    let a = 0;
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i] as number[];
      const q = pts[(i + 1) % pts.length] as number[];
      a += (p[0] as number) * (q[1] as number) - (q[0] as number) * (p[1] as number);
    }
    const s = pts.map((p) => p.join(",")).join(" ");
    expect(area1(one(`<polygon points="${s}"/>`))).toBeCloseTo(Math.abs(a) / 2, 12);
    const pl = one(`<polyline points="${s}"/>`);
    expect(pl.contours[0]?.closed).toBe(false);
    expect(pl.fill).toBe(true);
  });

  it("line nur als Strich (keine Fläche)", () => {
    const o = one('<line x1="0" y1="0" x2="10" y2="0" stroke="red" stroke-width="2"/>');
    expect(o.fill).toBe(false);
    expect(o.stroke?.width).toBe(2);
    expect(o.group).toBe("#ff0000");
  });

  it("fill und stroke none → nichts; fill=none mit stroke → Strichumriss", () => {
    expect(readSvg(svg('<rect width="5" height="5" fill="none"/>')).outlines).toHaveLength(0);
    const o = one('<rect width="5" height="5" fill="none" stroke="#00f" stroke-width="0.5"/>');
    expect(o.fill).toBe(false);
    expect(o.stroke).toEqual({ width: 0.5, join: "miter", cap: "butt" });
    expect(o.group).toBe("#0000ff");
  });
});

describe("Transformationen", () => {
  const base = '<rect x="0" y="0" width="10" height="4"';
  it("rotate(30) und skewX(20) erhalten die Fläche, scale(2,3) ×6, matrix × |ad − bc|", () => {
    expect(area1(one(`${base} transform="rotate(30)"/>`))).toBeCloseTo(40, 12);
    expect(area1(one(`${base} transform="skewX(20)"/>`))).toBeCloseTo(40, 12);
    expect(area1(one(`${base} transform="scale(2,3)"/>`))).toBeCloseTo(240, 12);
    expect(area1(one(`${base} transform="matrix(1 2 3 4 5 6)"/>`))).toBeCloseTo(80, 12);
  });

  it("verschachtelte Gruppen = Produkt der Matrizen; rotate mit Zentrum", () => {
    const o = one(
      `<g transform="translate(10 20)"><g transform="scale(2)">${base} transform="rotate(90 5 2)"/></g></g>`,
    );
    // Ecke (0,0): rotate(90 um (5,2)) → (7,−3); scale 2 → (14,−6); translate → (24,14)
    const c = o.contours[0]?.cubics[0] ?? [];
    expect(c[0]).toBeCloseTo(24, 12);
    expect(c[1]).toBeCloseTo(14, 12);
  });
});

describe("Einheiten und viewBox", () => {
  it("width=100mm, viewBox 50 → 1 Nutzereinheit = 2 mm (Koordinaten in px, unit in m)", () => {
    const r = readSvg(
      svg('<rect width="50" height="10"/>', 'width="100mm" height="20mm" viewBox="0 0 50 10"'),
    );
    const o = r.outlines[0] as ImportOutline;
    const w = (o.contours[0]?.cubics[0]?.[6] ?? 0) - (o.contours[0]?.cubics[0]?.[0] ?? 0);
    expect((r.unit as number) * w).toBeCloseTo(0.1, 14);
  });

  it("1in = 72pt = 96px = 2,54 cm", () => {
    for (const w of ["1in", "72pt", "96px", "96", "2.54cm", "25.4mm", "6pc"]) {
      const r = readSvg(svg('<rect width="1" height="1"/>', `width="${w}" height="${w}" viewBox="0 0 1 1"`));
      const c = r.outlines[0]?.contours[0]?.cubics[0] ?? [];
      expect((r.unit as number) * ((c[6] as number) - (c[0] as number))).toBeCloseTo(0.0254, 14);
    }
  });

  it("Viewport (Bildfläche) in Quellkoordinaten: mit Größe 0/0/w/h px, nur viewBox = viewBox, sonst keiner", () => {
    expect(
      readSvg(svg("<rect width='1' height='1'/>", 'width="100mm" height="20mm" viewBox="0 0 50 10"'))
        .viewport,
    ).toEqual({
      x: 0,
      y: 0,
      width: (100 / 25.4) * 96,
      height: (20 / 25.4) * 96,
    });
    expect(readSvg(svg("<rect width='1' height='1'/>", 'viewBox="-5 2 40 30"')).viewport).toEqual({
      x: -5,
      y: 2,
      width: 40,
      height: 30,
    });
    expect(readSvg(svg("<rect width='1' height='1'/>", 'width="40" height="30"')).viewport).toEqual({
      x: 0,
      y: 0,
      width: 40,
      height: 30,
    });
    expect(readSvg(svg("<rect width='1' height='1'/>", "")).viewport).toBeUndefined();
  });

  it("ohne absolute Größe: unit = null (nur Einpassen/Bezugsmaß)", () => {
    expect(readSvg(svg('<rect width="1" height="1"/>')).unit).toBeNull();
    expect(readSvg(svg('<rect width="1" height="1"/>', 'width="100%" viewBox="0 0 1 1"')).unit).toBeNull();
  });

  it("preserveAspectRatio meet/slice mit Versatz", () => {
    const at = (par: string) => {
      const r = readSvg(
        svg(
          '<rect width="10" height="10"/>',
          `width="200px" height="100px" viewBox="0 0 10 10" preserveAspectRatio="${par}"`,
        ),
      );
      return r.outlines[0]?.contours[0]?.cubics[0]?.slice(0, 2);
    };
    expect(at("xMidYMid meet")).toEqual([50, 0]); // s = 10, Versatz (200 − 100)/2
    expect(at("xMinYMin meet")).toEqual([0, 0]);
    expect(at("xMidYMid slice")).toEqual([0, -50]); // s = 20
    const none = readSvg(
      svg(
        '<rect width="10" height="10"/>',
        'width="200px" height="100px" viewBox="0 0 10 10" preserveAspectRatio="none"',
      ),
    ).outlines[0]?.contours[0]?.cubics[0];
    expect(none?.[6]).toBe(200);
  });

  it("Koordinaten bleiben y nach unten (yDown)", () => {
    expect(readSvg(svg('<rect width="1" height="1"/>')).yDown).toBe(true);
  });
});

describe("Stile, Gruppen, use", () => {
  it("Vererbung: fill und fill-rule von der Gruppe, style-Attribut gewinnt", () => {
    const r = readSvg(
      svg(
        '<g fill="#123456" fill-rule="evenodd"><path d="M0 0H10V10H0Z"/><path style="fill:#abcdef;fill-rule:nonzero" d="M0 0H1V1H0Z"/></g>',
      ),
    );
    expect(r.outlines.map((o) => [o.group, o.fillRule])).toEqual([
      ["#123456", "evenodd"],
      ["#abcdef", "nonzero"],
    ]);
  });

  it("Farben normalisiert: #abc, rgb(), Namen", () => {
    const r = readSvg(
      svg(
        '<rect width="1" height="1" fill="#ABC"/><rect width="1" height="1" fill="rgb(255, 0, 10)"/><rect width="1" height="1" fill="white"/>',
      ),
    );
    expect(r.outlines.map((o) => o.group)).toEqual(["#aabbcc", "#ff000a", "#ffffff"]);
  });

  it("<style> mit einfachen Selektoren (.klasse, #id, Element), Spezifität vor Reihenfolge", () => {
    const r = readSvg(
      svg(
        '<style>.a{fill:#ff0000} #b{fill:#00ff00} rect{fill:#0000ff} .x > .y {fill:#111111}</style><rect class="a" width="1" height="1"/><rect id="b" class="a" width="1" height="1"/><rect width="1" height="1"/>',
      ),
    );
    expect(r.outlines.map((o) => o.group)).toEqual(["#ff0000", "#00ff00", "#0000ff"]);
    expect(r.ignored.some((g) => g.what === "style-selector")).toBe(true);
  });

  it("display:none, visibility:hidden, opacity 0 → weggelassen", () => {
    const r = readSvg(
      svg(
        '<g display="none"><rect width="1" height="1"/></g><rect width="1" height="1" visibility="hidden"/><g style="opacity:0"><rect width="1" height="1"/></g><rect width="2" height="2"/>',
      ),
    );
    expect(r.outlines).toHaveLength(1);
  });

  it("Name aus id bzw. inkscape:label", () => {
    const r = readSvg(
      svg(
        '<rect id="karosserie" width="1" height="1"/><rect inkscape:label="Fenster" width="1" height="1"/>',
      ),
    );
    expect(r.outlines.map((o) => o.name)).toEqual(["karosserie", "Fenster"]);
  });

  it("defs + use (#id) mit x/y; defs selbst wird nicht gezeichnet", () => {
    const r = readSvg(
      svg(
        '<defs><rect id="r" width="2" height="3"/></defs><use href="#r" x="10" y="5"/><use xlink:href="#r"/>',
      ),
    );
    expect(r.outlines).toHaveLength(2);
    expect(r.outlines[0]?.contours[0]?.cubics[0]?.slice(0, 2)).toEqual([10, 5]);
  });

  it("Verlauf zählt als gefüllt (Gruppe „gradient“)", () => {
    const r = readSvg(svg('<rect width="1" height="1" fill="url(#g)"/>'));
    expect(r.outlines[0]?.group).toBe("gradient");
  });

  it("text, image, foreignObject, clip-path werden ignoriert und gezählt", () => {
    const r = readSvg(
      svg(
        '<text>Auto</text><image href="a.png"/><foreignObject/><rect width="1" height="1" clip-path="url(#c)"/>',
      ),
    );
    expect(r.outlines).toHaveLength(1);
    const what = r.ignored.map((g) => g.what).sort();
    expect(what).toEqual(["clip-path", "foreignObject", "image", "text"]);
  });
});

describe("Sicherheit", () => {
  it("DTD mit interner Teilmenge, Entitäten (Billion Laughs) → schnell abgewiesen", () => {
    const lol = `<?xml version="1.0"?><!DOCTYPE svg [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>${svg("<text>&b;</text>")}`;
    const t0 = performance.now();
    expect(() => readSvg(lol)).toThrow(SvgError);
    expect(performance.now() - t0).toBeLessThan(50);
    expect(() => readSvg(`<!DOCTYPE svg SYSTEM "file:///etc/passwd">${svg("")}`)).not.toThrow();
  });

  it("Skripte, Ereignisattribute, externe Verweise: nichts wird ausgeführt oder geladen", () => {
    const f = vi.fn();
    const g = globalThis as { fetch?: unknown; eval?: unknown };
    const fetchSpy = vi.spyOn(g as { fetch: () => void }, "fetch").mockImplementation(f as never);
    const r = readSvg(
      svg(
        '<script>fetch("http://x")</script><rect onload="fetch(1)" width="1" height="1"/><use href="http://example.com/a.svg#x"/><use href="data:image/svg+xml,abc"/>',
      ),
    );
    expect(f).not.toHaveBeenCalled();
    fetchSpy.mockRestore();
    expect(r.outlines).toHaveLength(1);
    expect(r.ignored.map((g) => g.what).sort()).toEqual(["script", "use-external"]);
    expect(r.ignored.find((g) => g.what === "use-external")?.count).toBe(2);
  });

  it("use-Zyklen und zu tiefe Ketten werden ignoriert", () => {
    const r = readSvg(
      svg('<g id="a"><use href="#b"/></g><g id="b"><use href="#a"/></g><rect width="1" height="1"/>'),
    );
    expect(r.outlines.length).toBeGreaterThanOrEqual(1);
    expect(r.ignored.some((g) => g.what === "use-cycle")).toBe(true);
  });

  it("Schranken: Größe, Elementzahl, Tiefe – mit verständlicher Meldung ohne Dateiinhalt", () => {
    expect(() => readSvg(svg("<rect/>".repeat(30)), { maxElements: 10 })).toThrow(/Elemente/);
    expect(() => readSvg(svg("<g>".repeat(80) + "</g>".repeat(80)))).toThrow(/verschachtelt/);
    expect(() => readSvg(" ".repeat(100) + svg(""), { maxChars: 50 })).toThrow(/groß/);
    try {
      readSvg("<svg><geheim></svg>");
    } catch (e) {
      expect((e as Error).message).not.toContain("geheim");
    }
  });

  it("kein SVG / kaputtes XML → SvgError", () => {
    expect(() => readSvg("<html></html>")).toThrow(SvgError);
    expect(() => readSvg("<svg><rect></svg>")).toThrow(SvgError);
    expect(() => readSvg("kein xml")).toThrow(SvgError);
    expect(() => readSvg(svg("&unbekannt;"))).toThrow(SvgError);
  });

  it("1 MB SVG < 500 ms", () => {
    const body = '<path d="M0 0 L10 0 L10 10 C5 15 2 15 0 10 Z" fill="#336699"/>'.repeat(15_000);
    const t0 = performance.now();
    const r = readSvg(svg(body));
    expect(r.outlines).toHaveLength(15_000);
    expect(performance.now() - t0).toBeLessThan(500);
  });
});
