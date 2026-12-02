import { describe, expect, it } from "vitest";
import { de } from "../../../../src/ui/i18n/de";
import { en } from "../../../../src/ui/i18n/en";
import { formatInteger, formatNumber, formatQuantity } from "../../../../src/ui/i18n/format";
import { createTranslator, parseLocale } from "../../../../src/ui/i18n/translate";

const NNBSP = " "; // schmales geschütztes Leerzeichen (Tausendertrenner DE)
const NBSP = " "; // geschütztes Leerzeichen zwischen Zahl und Einheit

describe("i18n-Wörterbücher", () => {
  it("jeder Schlüssel existiert in DE und EN", () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
  });

  it("kein Wert ist leer", () => {
    for (const dict of [de, en]) {
      for (const [k, v] of Object.entries(dict)) expect(v.trim(), k).not.toBe("");
    }
  });

  it("Platzhalter stimmen in DE und EN überein", () => {
    const ph = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const k of Object.keys(de) as (keyof typeof de)[]) expect(ph(en[k]), k).toEqual(ph(de[k]));
  });

  it("Schlüssel folgen dem Schema bereich.element(.zweck)", () => {
    for (const k of Object.keys(de)) expect(k).toMatch(/^[a-z][a-zA-Z0-9]*(\.[a-zA-Z0-9]+)+$/);
  });
});

describe("Übersetzer", () => {
  it("setzt Parameter ein und wechselt die Sprache", () => {
    expect(createTranslator("de")("app.title")).toBe("Heat2D");
    expect(createTranslator("de")("gpu.unsupported.title")).toBe(de["gpu.unsupported.title"]);
    expect(createTranslator("en")("gpu.unsupported.title")).toBe(en["gpu.unsupported.title"]);
    expect(createTranslator("en")("status.grid", { n: "256 × 256" })).toBe("Grid 256 × 256");
  });

  it("Sprache aus Browser-Einstellung: de* → de, sonst en", () => {
    expect(parseLocale("de-AT")).toBe("de");
    expect(parseLocale("en-US")).toBe("en");
    expect(parseLocale("fr")).toBe("en");
    expect(parseLocale(undefined)).toBe("de");
  });
});

describe("Zahlenformat", () => {
  it("DE nutzt Dezimalkomma", () => {
    expect(formatNumber(71.4, "de", 1)).toBe("71,4");
    expect(formatNumber(0.5, "de", 2)).toBe("0,50");
  });

  it("EN nutzt Dezimalpunkt", () => {
    expect(formatNumber(71.4, "en", 1)).toBe("71.4");
  });

  it("Tausendertrenner: DE schmales geschütztes Leerzeichen, EN Komma", () => {
    expect(formatInteger(2380, "de")).toBe(`2${NNBSP}380`);
    expect(formatInteger(1234567, "de")).toBe(`1${NNBSP}234${NNBSP}567`);
    expect(formatInteger(2380, "en")).toBe("2,380");
  });

  it("Größe mit Einheit, getrennt durch geschütztes Leerzeichen", () => {
    expect(formatQuantity(71.4, "°C", "de", 1)).toBe(`71,4${NBSP}°C`);
    expect(formatQuantity(71.4, "°C", "en", 1)).toBe(`71.4${NBSP}°C`);
  });

  it("nicht endliche Werte werden als Gedankenstrich gezeigt (Leerzustand)", () => {
    expect(formatNumber(Number.NaN, "de", 1)).toBe("–");
    expect(formatQuantity(Number.POSITIVE_INFINITY, "K", "en", 1)).toBe("–");
  });

  it("negative Zahlen mit echtem Minuszeichen", () => {
    expect(formatNumber(-3.5, "de", 1)).toBe("−3,5");
  });
});
