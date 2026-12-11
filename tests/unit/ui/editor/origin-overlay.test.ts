// Task_51: Überlagerung der Ursprungsvariante – welche Geisterkonturen gezeigt werden (Schalter, „nur geänderte“ /
// „alle“, frei wählbare Vergleichsvariante). Rein darstellend: Szenen und Rasterung bleiben bitgleich.
import { describe, expect, it } from "vitest";
import { addCase, projectFromScene, setCaseScene } from "../../../../src/core/project/project";
import type { Project } from "../../../../src/core/project/types";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { rasterizeScene } from "../../../../src/sim/raster/raster-cpu";
import {
  DEFAULT_EDITOR_SETTINGS,
  parseEditorSettings,
  serializeEditorSettings,
} from "../../../../src/ui/editor/editor-settings";
import { comparisonCase, originOverlay } from "../../../../src/ui/editor/origin-overlay";
import { sampleScene } from "../../core/scene/fixtures";

/** C1 = Ursprung, C2 = Kopie (aktiv) mit verschobener s1 */
function project(): Project {
  let p = projectFromScene(sampleScene());
  p = addCase(p, { from: "C1" }).project;
  const b = structuredClone(p.cases[1]?.scene) as SceneDocument;
  (b.shapes[0] as { transform: { x: number } }).transform.x = 0.12;
  p = setCaseScene(p, "C2", b);
  return { ...p, active: "C2" };
}

describe("Vergleichsvariante", () => {
  it("Standard: Ursprung (basedOn) der aktiven; frei gewählt; ohne Ursprung keine", () => {
    const p = project();
    expect(comparisonCase(p, null)?.id).toBe("C1");
    expect(comparisonCase(p, "C1")?.id).toBe("C1");
    // ungültige Wahl oder die aktive selbst → Ursprung
    expect(comparisonCase(p, "C2")?.id).toBe("C1");
    expect(comparisonCase(p, "C9")?.id).toBe("C1");
    expect(comparisonCase({ ...p, active: "C1" }, null)).toBeNull();
    expect(comparisonCase({ ...p, active: "C1" }, "C2")?.id).toBe("C2");
  });
});

describe("Geisterkonturen", () => {
  it("nur bei eingeschaltetem Schalter; „nur geänderte“ zeigt nur s1, „alle“ alle Formen", () => {
    const p = project();
    const doc = p.cases[1]?.scene as SceneDocument;
    expect(originOverlay(p, doc, { on: false, mode: "changed", compareTo: null }).ghosts).toEqual([]);
    const ch = originOverlay(p, doc, { on: true, mode: "changed", compareTo: null });
    expect(ch.base?.id).toBe("C1");
    expect(ch.ghosts.map((s) => s.id)).toEqual(["s1"]);
    expect(ch.ghosts[0]?.transform.x).toBe(0.1);
    expect(ch.count).toBe(1);
    const all = originOverlay(p, doc, { on: true, mode: "all", compareTo: null });
    expect(all.ghosts.map((s) => s.id)).toEqual(["s1", "s2", "s3"]);
    // Zähler und Diff gibt es auch bei ausgeschalteter Überlagerung
    expect(originOverlay(p, doc, { on: false, mode: "all", compareTo: null }).count).toBe(1);
  });

  it("ohne Ursprung: keine Geister, kein Diff", () => {
    const p = { ...project(), active: "C1" };
    const o = originOverlay(p, p.cases[0]?.scene as SceneDocument, {
      on: true,
      mode: "all",
      compareTo: null,
    });
    expect(o).toMatchObject({ base: null, ghosts: [], diff: null, count: 0 });
  });

  it("Physik unverändert: Rasterung der Variante mit und ohne Überlagerung bitgleich", () => {
    const p = project();
    const doc = p.cases[1]?.scene as SceneDocument;
    const before = rasterizeScene(doc);
    const json = JSON.stringify(doc);
    originOverlay(p, doc, { on: true, mode: "all", compareTo: null });
    expect(JSON.stringify(doc)).toBe(json);
    const after = rasterizeScene(doc);
    expect(after.data).toEqual(before.data);
  });
});

describe("Editoreinstellung der Überlagerung", () => {
  it("Standard aus, „nur geänderte“; Rundreise; ungültige Werte → Standard", () => {
    expect(DEFAULT_EDITOR_SETTINGS.origin).toBe(false);
    expect(DEFAULT_EDITOR_SETTINGS.originMode).toBe("changed");
    const s = { ...DEFAULT_EDITOR_SETTINGS, origin: true, originMode: "all" as const };
    expect(parseEditorSettings(serializeEditorSettings(s))).toEqual(s);
    expect(parseEditorSettings('{"origin":1,"originMode":"x"}')).toEqual(DEFAULT_EDITOR_SETTINGS);
  });
});
