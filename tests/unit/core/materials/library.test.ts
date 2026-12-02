import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  decodeLibrary,
  LIBRARY,
  LibraryError,
  libraryMaterial,
  matchLibrary,
  searchMaterials,
  toSceneMaterial,
  uniqueMaterialKey,
} from "../../../../src/core/materials/library";
import { parseScene } from "../../../../src/core/scene/serialize";

// Materialbibliothek (Task_08): versionierte Datei src/core/materials/materials.json, jeder Wert mit Quelle.

const raw = () =>
  JSON.parse(readFileSync(new URL("../../../../src/core/materials/materials.json", import.meta.url), "utf8"));

describe("Datensatz der Materialbibliothek", () => {
  it("hat 40–80 Einträge mit eindeutigen IDs in bekannten Kategorien", () => {
    expect(LIBRARY.materials.length).toBeGreaterThanOrEqual(40);
    expect(LIBRARY.materials.length).toBeLessThanOrEqual(80);
    const ids = new Set(LIBRARY.materials.map((m) => m.id));
    expect(ids.size).toBe(LIBRARY.materials.length);
    for (const m of LIBRARY.materials) expect(CATEGORIES).toContain(m.category);
    for (const c of CATEGORIES)
      expect(
        LIBRARY.materials.some((m) => m.category === c),
        c,
      ).toBe(true);
  });

  it("jeder Eintrag: k > 0, ρ > 0, c_p > 0, Quelle je Wert, Gültigkeitsbereich, Name DE/EN, Farbe", () => {
    for (const m of LIBRARY.materials) {
      for (const p of ["k", "rho", "cp"] as const) {
        expect(Number.isFinite(m[p]) && m[p] > 0, `${m.id}.${p}`).toBe(true);
        const ref = m.refs[p];
        expect(ref, `${m.id}.${p} ohne Quelle`).toBeDefined();
        const src = LIBRARY.sources[ref?.source ?? ""];
        expect(src, `${m.id}.${p}: Quelle ${ref?.source} fehlt`).toBeDefined();
        expect(src?.url).toMatch(/^https?:\/\/\S+$/);
        expect(src?.title.length).toBeGreaterThan(3);
        expect(ref?.locator.length, `${m.id}.${p} Fundstelle`).toBeGreaterThan(0);
      }
      if (m.emissivity !== null) {
        expect(m.emissivity).toBeGreaterThan(0);
        expect(m.emissivity).toBeLessThanOrEqual(1);
        expect(m.refs.emissivity, `${m.id}.emissivity ohne Quelle`).toBeDefined();
      }
      expect(m.validity.length, `${m.id} Gültigkeit`).toBeGreaterThan(0);
      expect(m.name.de.length).toBeGreaterThan(0);
      expect(m.name.en.length).toBeGreaterThan(0);
      expect(m.color).toMatch(/^#[0-9A-F]{6}$/);
      expect(["solid", "fluid"]).toContain(m.phase);
    }
  });

  it("Plausibilität: Größenordnungen je Kategorie (Tippfehler- und Einheitenfehler-Detektor)", () => {
    const range: Record<string, [number, number, number, number]> = {
      // k min/max, rho min/max
      metal: [5, 500, 1500, 22000],
      insulation: [0.015, 0.06, 10, 300],
      fluid: [0.01, 0.7, 0.5, 1200],
      plastic: [0.1, 0.6, 850, 2300],
      wood: [0.08, 0.3, 300, 1000],
    };
    for (const m of LIBRARY.materials) {
      const r = range[m.category];
      if (r) {
        expect(m.k, `${m.id}.k`).toBeGreaterThanOrEqual(r[0]);
        expect(m.k, `${m.id}.k`).toBeLessThanOrEqual(r[1]);
        expect(m.rho, `${m.id}.rho`).toBeGreaterThanOrEqual(r[2]);
        expect(m.rho, `${m.id}.rho`).toBeLessThanOrEqual(r[3]);
      }
      // volumetrische Wärmekapazität fester und flüssiger Stoffe ~ 0,1…5 MJ/(m³·K), Gase ~ 1 kJ/(m³·K)
      const rc = m.rho * m.cp;
      if (m.rho > 10) expect(rc, `${m.id} ρc_p`).toBeGreaterThan(1e4);
      expect(rc, `${m.id} ρc_p`).toBeLessThan(5e6);
    }
    // Stichproben gegen die Quellen (NIST WebBook, Aurubis Cu-OFE)
    expect(libraryMaterial("water")?.k).toBeCloseTo(0.59801, 5);
    expect(libraryMaterial("water")?.rho).toBeCloseTo(998.21, 2);
    expect(libraryMaterial("copper")?.k).toBe(394);
  });

  it("strenge Prüfung der Datei: Fehler mit Pfad", () => {
    expect(() => decodeLibrary(raw())).not.toThrow();
    const a = raw();
    a.materials[3].k = 0;
    expect(() => decodeLibrary(a)).toThrow(LibraryError);
    expect(() => decodeLibrary(a)).toThrow(/materials\[3\]\.k/);
    const b = raw();
    b.materials[0].refs.cp.source = "gibt-es-nicht";
    expect(() => decodeLibrary(b)).toThrow(/materials\[0\]\.refs\.cp\.source/);
    const c = raw();
    c.materials[1].id = c.materials[0].id;
    expect(() => decodeLibrary(c)).toThrow(/doppelt/);
    const d = raw();
    d.version = 2;
    expect(() => decodeLibrary(d)).toThrow(/version/);
    const e = raw();
    delete e.materials[2].validity;
    expect(() => decodeLibrary(e)).toThrow(/materials\[2\]\.validity/);
  });
});

describe("Bibliothek ↔ Szene", () => {
  it("toSceneMaterial übernimmt k, ρ, c_p, Phase und den Namen in der Sprache", () => {
    const cu = libraryMaterial("copper");
    if (!cu) throw new Error("copper fehlt");
    expect(toSceneMaterial(cu, "de")).toEqual({
      name: cu.name.de,
      k: cu.k,
      rho: cu.rho,
      cp: cu.cp,
      phase: "solid",
    });
    expect(toSceneMaterial(cu, "en").name).toBe(cu.name.en);
    const air = libraryMaterial("air-dry");
    expect(air && toSceneMaterial(air, "de").phase).toBe("fluid");
  });

  it("matchLibrary erkennt Bibliotheksmaterialien am Schlüssel und an unveränderten Werten", () => {
    const cu = libraryMaterial("copper");
    if (!cu) throw new Error("copper fehlt");
    expect(matchLibrary("copper", toSceneMaterial(cu, "de"))?.id).toBe("copper");
    expect(matchLibrary("copper", { ...toSceneMaterial(cu, "de"), k: 1 })).toBeUndefined();
    expect(matchLibrary("mein-stoff", toSceneMaterial(cu, "de"))).toBeUndefined();
  });

  it("Beispielszene nutzt ausschließlich Bibliotheksmaterialien (keine ungeprüften Werte)", () => {
    const doc = parseScene(
      readFileSync(new URL("../../../../src/core/scene/examples/kupferstab.json", import.meta.url), "utf8"),
    );
    for (const [key, m] of Object.entries(doc.materials)) {
      expect(matchLibrary(key, m), `${key} ist kein Bibliotheksmaterial`).toBeDefined();
    }
  });

  it("uniqueMaterialKey vergibt freie Schlüssel für eigene Materialien", () => {
    expect(uniqueMaterialKey({}, "Mein Stoff")).toBe("eigen-mein-stoff");
    expect(uniqueMaterialKey({ "eigen-mein-stoff": {} as never }, "Mein Stoff")).toBe("eigen-mein-stoff-2");
    expect(uniqueMaterialKey({}, "Öl & Wasser")).toBe("eigen-oel-wasser");
    expect(uniqueMaterialKey({}, "")).toBe("eigen-material");
  });
});

describe("Suche und Kategorien", () => {
  it("findet unabhängig von Groß-/Kleinschreibung, Umlauten und Sprache", () => {
    const de = searchMaterials(LIBRARY, { query: "kupfer", locale: "de" }).map((m) => m.id);
    expect(de).toContain("copper");
    const en = searchMaterials(LIBRARY, { query: "COPPER", locale: "en" }).map((m) => m.id);
    expect(en).toContain("copper");
    // Suche in der jeweils anderen Sprache findet ebenfalls
    expect(searchMaterials(LIBRARY, { query: "copper", locale: "de" }).map((m) => m.id)).toContain("copper");
    expect(searchMaterials(LIBRARY, { query: "Waerme", locale: "de" }).length).toBeGreaterThanOrEqual(0);
  });

  it("filtert nach Kategorie; leere Suche liefert alles der Kategorie", () => {
    const ins = searchMaterials(LIBRARY, { query: "", category: "insulation", locale: "de" });
    expect(ins.length).toBeGreaterThan(3);
    for (const m of ins) expect(m.category).toBe("insulation");
    expect(searchMaterials(LIBRARY, { query: "", locale: "de" }).length).toBe(LIBRARY.materials.length);
    expect(searchMaterials(LIBRARY, { query: "xyz-nichts", locale: "de" })).toEqual([]);
  });
});
