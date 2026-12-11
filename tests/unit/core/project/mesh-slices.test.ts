// Task_53: Schnitte eines 3D-Modells als Varianten – Erzeugen mit Herkunft (origin), „Schnitt neu legen“,
// Rücknahme der ganzen Serie, Modell in der Projektdatei (eingebettet/nicht eingebettet, Größengrenze).
import { describe, expect, it } from "vitest";
import { weldTriangles } from "../../../../src/core/mesh/read";
import { sliceSeries } from "../../../../src/core/mesh/series";
import {
  addSliceCases,
  isMeshSliceOrigin,
  type MeshSliceOrigin,
  resliceCommand,
  revertSliceCases,
  sliceCaseName,
  sliceGroupOptions,
} from "../../../../src/core/project/mesh-slices";
import {
  decodeModel,
  encodeModel,
  MODEL_EMBED_MAX_BYTES,
  meshChecksum,
} from "../../../../src/core/project/models";
import {
  addCase,
  decodeOrigin,
  deleteCase,
  ProjectError,
  projectFromScene,
} from "../../../../src/core/project/project";
import { parseProject, serializeProject } from "../../../../src/core/project/serialize";
import { applyCommand } from "../../../../src/core/scene/commands";
import { planImport } from "../../../../src/core/scene/import/outlines";
import type { SceneDocument } from "../../../../src/core/scene/types";
import { cone } from "../mesh/series-fixtures";
import { sampleScene } from "../scene/fixtures";

const mesh = weldTriangles(cone(10, 20, 32));
const MODEL = { name: "kegel.stl", checksum: meshChecksum(mesh) };

function base(): SceneDocument {
  return {
    ...sampleScene(),
    sensors: [{ id: "T1", name: "T1", x: 0.02, y: 0.02, kind: "thermometer" }], // Reihenfolge wie decodeScene
  };
}

function plans(doc: SceneDocument, zs: number[]) {
  const r = sliceSeries(
    mesh,
    zs.map((position) => ({ axis: "z" as const, position })),
    { unit: 0.001 },
  );
  return r.items.map((it) => ({
    name: sliceCaseName("z", it.plane.position, "mm", "de"),
    plane: it.plane,
    plan: planImport(doc, it.source, {
      placement: { mode: "fit" },
      simplify: 0,
      groups: { model: { material: "pvc" } },
    }),
  }));
}

describe("addSliceCases", () => {
  it("Serie erzeugt N Varianten mit Herkunft, übrige Szene (Ränder, Sensoren, Körper) wie die Ausgangsvariante", () => {
    const p0 = projectFromScene(base());
    const items = plans(base(), [3, 8, 14]);
    const { project, ids } = addSliceCases(p0, { model: MODEL, unit: 0.001, items });
    expect(ids).toEqual(["C2", "C3", "C4"]);
    expect(project.active).toBe("C1");
    expect(project.cases.map((c) => c.name)).toEqual(["A", "Z = 3 mm", "Z = 8 mm", "Z = 14 mm"]);
    const b = base();
    project.cases.slice(1).forEach((c, k) => {
      expect(c.basedOn).toBe("C1");
      const o = c.origin;
      if (!isMeshSliceOrigin(o)) throw new Error("Schnitt-Herkunft erwartet");
      expect(o).toMatchObject({
        kind: "mesh-slice",
        model: MODEL,
        axis: "z",
        position: [3, 8, 14][k],
        unit: 0.001,
      });
      expect(o.matrix).toEqual(items[k]?.plan.matrix);
      const { shapes, ...rest } = c.scene;
      const { shapes: bs, ...brest } = b;
      expect(rest).toEqual(brest); // Gebiet, Ränder, Hintergrund, Materialien, Sensoren
      expect(shapes.slice(0, bs.length)).toEqual(bs); // übrige Körper unverändert
      const added = shapes.slice(bs.length);
      expect(added.map((s) => s.id)).toEqual(o.shapes);
      expect(added.length).toBeGreaterThan(0);
      for (const s of added) expect(s.material).toBe("pvc");
    });
    // Herkunft hält der strengen Prüfung stand
    expect(decodeOrigin(project.cases[1]?.origin)).toEqual(project.cases[1]?.origin);
  });

  it("leere aktive Variante übernimmt den ersten Schnitt (keine leere Variante übrig)", () => {
    const empty = { ...base(), shapes: [] };
    const p0 = projectFromScene(empty);
    const { project, ids } = addSliceCases(p0, {
      model: MODEL,
      unit: 0.001,
      items: plans(empty, [3, 8]),
      reuseEmpty: true,
    });
    expect(ids).toEqual(["C1", "C2"]);
    expect(project.cases).toHaveLength(2);
    expect(project.cases[0]?.name).toBe("Z = 3 mm");
    expect(isMeshSliceOrigin(project.cases[0]?.origin)).toBe(true);
    expect(project.cases[0]?.scene.shapes.length).toBeGreaterThan(0);
  });

  it("Rücknahme der Serie stellt das Projekt vor der Serie her (übrige Änderungen bleiben)", () => {
    const empty = { ...base(), shapes: [] };
    const p0 = addCase(projectFromScene(empty), { from: "C1", name: "frei" }).project;
    const { project, ids } = addSliceCases(p0, {
      model: MODEL,
      unit: 0.001,
      items: plans(empty, [3, 8]),
      reuseEmpty: true,
    });
    const back = revertSliceCases(project, p0, ids);
    expect(back.cases.map((c) => [c.id, c.name])).toEqual([
      ["C1", "A"],
      ["C2", "frei"],
    ]);
    expect(back.cases[0]?.scene).toEqual(empty);
    expect(back.cases[0]?.origin).toBeUndefined();
    expect(back.active).toBe("C1");
  });

  it("Name aus Achse und Lage in der Modelleinheit (DE Komma, EN Punkt)", () => {
    expect(sliceCaseName("y", 120, "mm", "de")).toBe("Y = 120 mm");
    expect(sliceCaseName("x", -2.5, "cm", "de")).toBe("X = −2,5 cm");
    expect(sliceCaseName("z", 0.125, "in", "en")).toBe("Z = 0.125 in");
  });
});

describe("Herkunft mesh-slice", () => {
  it("strenge Prüfung der festen Felder mit Pfad", () => {
    const ok: MeshSliceOrigin = {
      kind: "mesh-slice",
      model: MODEL,
      axis: "z",
      position: 3,
      unit: 0.001,
      matrix: [1, 0, 0, 1, 0, 0],
      shapes: ["path-1"],
    };
    expect(decodeOrigin(ok)).toEqual(ok);
    expect(() => decodeOrigin({ ...ok, axis: "w" }, "cases[1].origin")).toThrow(/cases\[1\]\.origin\.axis/);
    expect(() => decodeOrigin({ ...ok, matrix: [1, 2] })).toThrow(/origin\.matrix/);
    expect(() => decodeOrigin({ ...ok, unit: 0 })).toThrow(/origin\.unit/);
    expect(() => decodeOrigin({ ...ok, shapes: [1] })).toThrow(/origin\.shapes/);
    expect(() => decodeOrigin({ ...ok, model: { name: "x" } })).toThrow(/origin\.model\.checksum/);
    // andere Arten bleiben frei
    expect(decodeOrigin({ kind: "eigene", irgendwas: [1] })).toEqual({ kind: "eigene", irgendwas: [1] });
  });
});

describe("Schnitt neu legen", () => {
  it("ersetzt nur die Schnittkörper (gleiche IDs, gleiche Stelle in der Reihenfolge), übrige Körper bleiben", () => {
    const p0 = projectFromScene(base());
    const { project } = addSliceCases(p0, { model: MODEL, unit: 0.001, items: plans(base(), [3]) });
    const c = project.cases[1];
    if (!c || !isMeshSliceOrigin(c.origin)) throw new Error("Schnitt-Variante erwartet");
    // Nutzer zeichnet danach noch einen Körper dazu
    const extra = { ...(c.scene.shapes[0] as SceneDocument["shapes"][0]), id: "neu", name: "neu" };
    const doc = applyCommand(c.scene, { type: "addShape", shape: extra }).doc;
    const origin = c.origin;
    const r = sliceSeries(mesh, [{ axis: "z", position: 15 }], { unit: 0.001 });
    const item = r.items[0];
    if (!item) throw new Error("Schnitt erwartet");
    const plan = planImport(doc, item.source, {
      placement: { mode: "matrix", m: origin.matrix as never },
      simplify: 0,
      groups: { model: sliceGroupOptions(doc, origin) },
    });
    const re = resliceCommand(doc, origin, plan, 15);
    const next = applyCommand(doc, re.command).doc;
    expect(re.origin).toEqual({ ...origin, position: 15 });
    const ids = next.shapes.map((s) => s.id);
    expect(ids).toEqual(doc.shapes.map((s) => s.id)); // gleiche IDs in gleicher Reihenfolge
    for (const s of next.shapes) {
      const before = doc.shapes.find((x) => x.id === s.id);
      if (origin.shapes.includes(s.id)) {
        expect(s.geometry).not.toEqual(before?.geometry);
        expect(s.material).toBe("pvc"); // aus dem alten Schnittkörper
        expect(s.name).toBe(before?.name);
      } else expect(s).toEqual(before);
    }
    // ein Undo-Schritt: das Inverse stellt alles her
    expect(applyCommand(next, applyCommand(doc, re.command).inverse).doc).toEqual(doc);
  });
});

describe("Modell im Projekt", () => {
  it("Kodierung kompakt (f32 bei verlustfreien Koordinaten), Rundreise mit gleicher Prüfsumme", () => {
    const m = encodeModel(mesh, "kegel.stl");
    expect(m.checksum).toBe(MODEL.checksum);
    expect(m.vertices).toBe(mesh.positions.length / 3);
    expect(m.triangles).toBe(mesh.indices.length / 3);
    const back = decodeModel(m);
    expect(Array.from(back.positions)).toEqual(Array.from(mesh.positions));
    expect(Array.from(back.indices)).toEqual(Array.from(mesh.indices));
    expect(back.bounds).toEqual(mesh.bounds);
    // nicht in float32 darstellbare Koordinaten → f64
    const fine = weldTriangles([0.1, 0, 0, 1, 0, 0, 0, 1, 0]);
    const ef = encodeModel(fine, "fein.obj");
    expect(ef.precision).toBe("f64");
    expect(Array.from(decodeModel(ef).positions)).toEqual(Array.from(fine.positions));
  });

  it("Rundreise der Projektdatei mit und ohne eingebettetes Modell", () => {
    const p0 = projectFromScene(base());
    const items = plans(base(), [3, 8]);
    const without = addSliceCases(p0, { model: MODEL, unit: 0.001, items }).project;
    expect(without.models).toBeUndefined();
    const t1 = serializeProject(without);
    expect(parseProject(t1)).toEqual(without);
    expect(t1).not.toContain('"models"');
    const withModel = addSliceCases(p0, {
      model: MODEL,
      unit: 0.001,
      items,
      embed: encodeModel(mesh, "kegel.stl"),
    }).project;
    expect(withModel.models).toHaveLength(1);
    const t2 = serializeProject(withModel);
    const back = parseProject(t2);
    expect(back).toEqual(withModel);
    expect(serializeProject(back)).toBe(t2);
    const m = back.models?.[0];
    if (!m) throw new Error("Modell erwartet");
    expect(meshChecksum(decodeModel(m))).toBe(MODEL.checksum);
  });

  it("beschädigtes eingebettetes Modell wird mit Pfad abgelehnt", () => {
    const p = addSliceCases(projectFromScene(base()), {
      model: MODEL,
      unit: 0.001,
      items: plans(base(), [3]),
      embed: encodeModel(mesh, "kegel.stl"),
    }).project;
    const raw = JSON.parse(serializeProject(p));
    raw.models[0].checksum = "0000000000000000";
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/models\[0\]\.checksum/);
    raw.models[0].checksum = MODEL.checksum;
    raw.models[0].indices = raw.models[0].indices.slice(8);
    expect(() => parseProject(JSON.stringify(raw))).toThrow(/models\[0\]/);
  });

  it("Größengrenze greift", () => {
    expect(MODEL_EMBED_MAX_BYTES).toBe(8 * 1024 * 1024);
    expect(() => encodeModel(mesh, "kegel.stl", { maxBytes: 100 })).toThrow(ProjectError);
  });

  it("Löschen der letzten Schnitt-Variante entfernt das nicht mehr genutzte Modell", () => {
    const p = addSliceCases(projectFromScene(base()), {
      model: MODEL,
      unit: 0.001,
      items: plans(base(), [3, 8]),
      embed: encodeModel(mesh, "kegel.stl"),
    }).project;
    const one = deleteCase(p, "C2");
    expect(one.models).toHaveLength(1);
    const none = deleteCase(one, "C3");
    expect(none.models).toBeUndefined();
  });
});
