// Task_42: Lektionen = Folge von Galerieszenen mit Erklärtext je Schritt. Orakel: jede Lektion verweist nur auf
// vorhandene Galeriebeispiele ohne WebGPU-Pflicht, Texte DE/EN vorhanden, Schritte begrenzt (vor/zurück),
// Ansichtsvorgaben gültig; Adressparameter ?lesson=<id>&step=<n> (1-basiert).
import { describe, expect, it } from "vitest";
import { GALLERY } from "../../../src/gallery/examples";
import { LESSONS, lessonById, lessonFromUrl, lessonStepIndex } from "../../../src/gallery/lessons";
import { FIELD_COLORMAP_NAMES } from "../../../src/render/colormap";
import { parseViewSettings } from "../../../src/ui/view-settings";

describe("Lektionen", () => {
  it("mindestens zwei Lektionen mit je ≥ 2 Schritten, Texte DE/EN, eindeutige IDs", () => {
    expect(LESSONS.length).toBeGreaterThanOrEqual(2);
    expect(new Set(LESSONS.map((l) => l.id)).size).toBe(LESSONS.length);
    for (const l of LESSONS) {
      expect(l.steps.length).toBeGreaterThanOrEqual(2);
      for (const t of [l.title, l.text, ...l.steps.flatMap((s) => [s.title, s.text])]) {
        expect(t.de.length).toBeGreaterThan(3);
        expect(t.en.length).toBeGreaterThan(3);
      }
    }
  });

  it("Schritte verweisen auf Galeriebeispiele ohne WebGPU-Pflicht; Ansichtsvorgaben gültig", () => {
    for (const l of LESSONS)
      for (const s of l.steps) {
        const g = GALLERY.find((x) => x.id === s.example);
        expect(g, `${l.id}: ${s.example}`).toBeDefined();
        expect(g?.gpu).toBe(false);
        if (s.view) {
          const parsed = parseViewSettings(JSON.stringify(s.view));
          for (const [k, v] of Object.entries(s.view)) expect(parsed[k as keyof typeof parsed]).toEqual(v);
          if (s.view.colormap) expect(FIELD_COLORMAP_NAMES).toContain(s.view.colormap);
        }
      }
  });

  it("vor/zurück bleibt in 0…n−1", () => {
    const l = LESSONS[0];
    if (!l) throw new Error("keine Lektion");
    const n = l.steps.length;
    expect(lessonStepIndex(l, 0, -1)).toBe(0);
    expect(lessonStepIndex(l, 0, 1)).toBe(1);
    expect(lessonStepIndex(l, n - 1, 1)).toBe(n - 1);
    expect(lessonStepIndex(l, 99, 0)).toBe(n - 1);
  });

  it("Adresse ?lesson=<id>&step=<n>", () => {
    const l = LESSONS[0];
    if (!l) throw new Error("keine Lektion");
    expect(lessonById(l.id)).toBe(l);
    expect(lessonById("gibtsnicht")).toBeNull();
    expect(lessonFromUrl(`https://x.test/?embed=1&lesson=${l.id}&step=2`)).toEqual({ lesson: l, step: 1 });
    expect(lessonFromUrl(`https://x.test/?lesson=${l.id}`)).toEqual({ lesson: l, step: 0 });
    expect(lessonFromUrl(`https://x.test/?lesson=${l.id}&step=999`)).toEqual({
      lesson: l,
      step: l.steps.length - 1,
    });
    expect(lessonFromUrl("https://x.test/?lesson=nix")).toBeNull();
    expect(lessonFromUrl("https://x.test/")).toBeNull();
  });
});
