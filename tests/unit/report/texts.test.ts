import { describe, expect, it } from "vitest";
import { REPORT_TEXTS, reportText, SHARED_UI_KEYS } from "../../../src/report/texts";
import { de as uiDe } from "../../../src/ui/i18n/de";
import { en as uiEn } from "../../../src/ui/i18n/en";

// Task_29: Textkatalog des Berichts. Orakel: gleiche Schlüssel DE/EN; Bezeichnungen, die auch die App zeigt
// (Ampel, Regime, Randtypen, Rollen, Sensortypen, Formen, Modi), sind wörtlich die der App-Wörterbücher.

describe("Textkatalog des Berichts", () => {
  it("DE und EN haben dieselben Schlüssel, keine leeren Texte", () => {
    const d = Object.keys(REPORT_TEXTS.de).sort();
    const e = Object.keys(REPORT_TEXTS.en).sort();
    expect(e).toEqual(d);
    for (const lang of ["de", "en"] as const)
      for (const [k, v] of Object.entries(REPORT_TEXTS[lang])) expect(v.trim(), `${lang}:${k}`).not.toBe("");
  });

  it("gemeinsame Bezeichnungen gleichen den App-Wörterbüchern", () => {
    expect(Object.keys(SHARED_UI_KEYS).length).toBeGreaterThanOrEqual(25);
    for (const [rk, uk] of Object.entries(SHARED_UI_KEYS)) {
      expect(REPORT_TEXTS.de[rk as keyof typeof REPORT_TEXTS.de], rk).toBe(uiDe[uk as keyof typeof uiDe]);
      expect(REPORT_TEXTS.en[rk as keyof typeof REPORT_TEXTS.en], rk).toBe(uiEn[uk as keyof typeof uiEn]);
    }
  });

  it("Platzhalter werden ersetzt, fehlende bleiben sichtbar", () => {
    expect(reportText("de", "head.page", { n: 2, m: 5 })).toBe("Seite 2 von 5");
    expect(reportText("en", "head.page", { n: 2, m: 5 })).toBe("Page 2 of 5");
    expect(reportText("en", "head.page", { n: 1 })).toBe("Page 1 of {m}");
  });

  it("Platzhalter je Schlüssel in DE und EN gleich", () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(REPORT_TEXTS.de) as (keyof typeof REPORT_TEXTS.de)[])
      expect(ph(REPORT_TEXTS.en[k]), k).toEqual(ph(REPORT_TEXTS.de[k]));
  });
});
