import { describe, expect, it } from "vitest";
import { libraryMaterial, toSceneMaterial } from "../../../../src/core/materials/library";
import { applyCommand } from "../../../../src/core/scene/commands";
import type { BoundarySpec } from "../../../../src/core/scene/types";
import { parseDisplayUnits, unitFor } from "../../../../src/ui/display-units";
import { ambientChanges, BOUNDARY_TYPES, boundaryWithType } from "../../../../src/ui/editor/boundary";
import {
  assignLibraryMaterial,
  customMaterialCommand,
  deleteMaterialCommand,
  materialUsers,
} from "../../../../src/ui/editor/materials";
import { sampleScene } from "../../core/scene/fixtures";

const lib = (id: string) => {
  const m = libraryMaterial(id);
  if (!m) throw new Error(id);
  return m;
};

describe("Bibliotheksmaterial zuweisen", () => {
  it("legt das Material in der Szene an und weist es der Form zu – ein Kommando, Undo stellt alles her", () => {
    const doc = sampleScene();
    const id = doc.shapes[0]?.id as string;
    const cmd = assignLibraryMaterial(doc, { kind: "shape", id }, lib("eps"), "de");
    const r = applyCommand(doc, cmd);
    expect(r.doc.shapes[0]?.material).toBe("eps");
    expect(r.doc.materials.eps).toEqual(toSceneMaterial(lib("eps"), "de"));
    expect(applyCommand(r.doc, r.inverse).doc).toEqual(doc);
  });

  it("vorhandenes gleiches Material wird nur zugewiesen, abweichendes unter neuem Schlüssel angelegt", () => {
    let doc = sampleScene();
    const id = doc.shapes[0]?.id as string;
    doc = applyCommand(doc, assignLibraryMaterial(doc, { kind: "shape", id }, lib("eps"), "de")).doc;
    const again = assignLibraryMaterial(
      doc,
      { kind: "shape", id: doc.shapes[1]?.id as string },
      lib("eps"),
      "de",
    );
    expect(again).toEqual({ type: "updateShape", id: doc.shapes[1]?.id, changes: { material: "eps" } });
    // Schlüssel „eps“ mit fremden Werten (z. B. aus einer alten Datei) wird nicht überschrieben
    doc = applyCommand(doc, {
      type: "setMaterial",
      id: "eps",
      material: { ...toSceneMaterial(lib("eps"), "de"), k: 1 },
    }).doc;
    const r = applyCommand(doc, assignLibraryMaterial(doc, { kind: "shape", id }, lib("eps"), "de"));
    expect(r.doc.shapes[0]?.material).toBe("eps-2");
    expect(r.doc.materials.eps?.k).toBe(1);
    expect(r.doc.materials["eps-2"]?.k).toBe(lib("eps").k);
  });

  it("Hintergrund kann ebenfalls ein Bibliotheksmaterial erhalten", () => {
    const doc = sampleScene();
    const r = applyCommand(doc, assignLibraryMaterial(doc, { kind: "background" }, lib("air-dry"), "en"));
    expect(r.doc.background.material).toBe("air-dry");
    expect(r.doc.materials["air-dry"]?.name).toBe(lib("air-dry").name.en);
  });
});

describe("Eigene Materialien", () => {
  it("anlegen (neuer Schlüssel), bearbeiten (gleicher Schlüssel), löschen nur unbenutzt", () => {
    let doc = sampleScene();
    const create = customMaterialCommand(doc, null, {
      name: "Mein Stoff",
      k: 0.5,
      rho: 1000,
      cp: 1500,
      phase: "solid",
    });
    expect(create.type).toBe("setMaterial");
    doc = applyCommand(doc, create).doc;
    expect(doc.materials["eigen-mein-stoff"]?.k).toBe(0.5);
    doc = applyCommand(
      doc,
      customMaterialCommand(doc, "eigen-mein-stoff", {
        name: "Mein Stoff",
        k: 0.6,
        rho: 1000,
        cp: 1500,
        phase: "solid",
      }),
    ).doc;
    expect(doc.materials["eigen-mein-stoff"]?.k).toBe(0.6);
    expect(materialUsers(doc, "eigen-mein-stoff")).toBe(0);
    doc = applyCommand(doc, deleteMaterialCommand("eigen-mein-stoff")).doc;
    expect(doc.materials["eigen-mein-stoff"]).toBeUndefined();
    const used = doc.shapes[0]?.material as string;
    expect(materialUsers(doc, used)).toBeGreaterThan(0);
  });
});

describe("Randbedingungen im Editor", () => {
  it("Typwechsel setzt sinnvolle Vorgaben (Umgebungstemperatur, h = 10 W/(m²·K), q = 0)", () => {
    const amb = 293.15;
    const ad: BoundarySpec = { type: "adiabatic" };
    expect(boundaryWithType(ad, "dirichlet", amb)).toEqual({ type: "dirichlet", T: amb });
    expect(boundaryWithType(ad, "neumann", amb)).toEqual({ type: "neumann", qIn: 0 });
    expect(boundaryWithType(ad, "robin", amb)).toEqual({ type: "robin", h: 10, Tinf: amb });
    expect(boundaryWithType({ type: "robin", h: 3, Tinf: 300 }, "dirichlet", amb)).toEqual({
      type: "dirichlet",
      T: 300,
    });
    expect(boundaryWithType({ type: "dirichlet", T: 310 }, "robin", amb)).toEqual({
      type: "robin",
      h: 10,
      Tinf: 310,
    });
    expect(boundaryWithType({ type: "dirichlet", T: 310 }, "dirichlet", amb)).toEqual({
      type: "dirichlet",
      T: 310,
    });
    expect(BOUNDARY_TYPES).toEqual(["adiabatic", "dirichlet", "neumann", "robin"]);
  });
});

describe("Umgebungstemperatur", () => {
  it("setzt die Anfangstemperatur der Szene und zieht Ränder mit, die auf der alten Umgebung standen", () => {
    const doc = {
      ...sampleScene(),
      initialTemperature: 293.15,
      boundary: {
        west: { type: "dirichlet", T: 293.15 },
        east: { type: "robin", h: 5, Tinf: 293.15 },
        south: { type: "robin", h: 5, Tinf: 350 },
        north: { type: "adiabatic" },
      },
    } satisfies ReturnType<typeof sampleScene>;
    const c = ambientChanges(doc, 283.15);
    expect(c.initialTemperature).toBe(283.15);
    expect(c.boundary).toEqual({
      west: { type: "dirichlet", T: 283.15 },
      east: { type: "robin", h: 5, Tinf: 283.15 },
    });
    expect(applyCommand(doc, { type: "updateScene", changes: c }).doc.boundary.south).toEqual(
      doc.boundary.south,
    );
  });
});

describe("Anzeigeeinheiten (Einstellung, nicht im Dokument)", () => {
  it("Standard °C und W/m; gespeicherte Einstellung wird streng gelesen", () => {
    expect(parseDisplayUnits(null)).toEqual({ temperature: "°C", power: "W/m" });
    expect(parseDisplayUnits('{"temperature":"K","power":"W"}')).toEqual({ temperature: "K", power: "W" });
    expect(parseDisplayUnits('{"temperature":"F"}')).toEqual({ temperature: "°C", power: "W/m" });
    expect(parseDisplayUnits("kaputt")).toEqual({ temperature: "°C", power: "W/m" });
    const u = { temperature: "K", power: "W" } as const;
    expect(unitFor("temperature", u)).toBe("K");
    expect(unitFor("power", u)).toBe("W");
    expect(unitFor("length", u)).toBe("mm");
  });
});
