// Task_50: Projekt mit Varianten – reine Operationen des Kerns (src/core/project/project.ts).
import { describe, expect, it } from "vitest";
import {
  activeCase,
  addCase,
  deleteCase,
  emptyScene,
  moveCase,
  nextCaseName,
  ProjectError,
  projectFromScene,
  renameCase,
  selectCase,
  setCaseNote,
  setCaseScene,
} from "../../../../src/core/project/project";
import { applyCommand } from "../../../../src/core/scene/commands";
import { sampleScene } from "../scene/fixtures";

const base = () => projectFromScene(sampleScene());

describe("Projekt aus einer Szene", () => {
  it("eine Variante „A“, aktiv, ohne basedOn; Projektname = Szenenname", () => {
    const p = base();
    expect(p.name).toBe("Probe");
    expect(p.cases).toHaveLength(1);
    expect(p.cases[0]).toMatchObject({ id: "C1", name: "A", note: "" });
    expect(p.cases[0]?.basedOn).toBeUndefined();
    expect(p.active).toBe("C1");
    expect(activeCase(p).scene).toEqual(sampleScene());
  });
});

describe("Variante anlegen", () => {
  it("Kopie: neue eindeutige ID, basedOn = Ursprung, Name B, Szene gleich mit gleichen IDs", () => {
    const p0 = base();
    const { project: p, id } = addCase(p0, { from: "C1" });
    expect(id).toBe("C2");
    const c = p.cases[1];
    expect(c).toMatchObject({ id: "C2", name: "B", note: "", basedOn: "C1" });
    expect(c?.scene).toEqual(p0.cases[0]?.scene);
    expect(c?.scene.shapes.map((s) => s.id)).toEqual(p0.cases[0]?.scene.shapes.map((s) => s.id));
    expect(c?.scene.sensors?.map((s) => s.id)).toEqual(p0.cases[0]?.scene.sensors?.map((s) => s.id));
    // aktiv bleibt der Ursprung (Wechsel ist eine eigene Operation), Eingabe unverändert
    expect(p.active).toBe("C1");
    expect(p0.cases).toHaveLength(1);
  });

  it("Kopie ist tief: Ändern der Kopie ändert das Original nicht", () => {
    const { project: p } = addCase(base(), { from: "C1" });
    const copy = p.cases[1]?.scene;
    const orig = p.cases[0]?.scene;
    expect(copy).not.toBe(orig);
    expect(copy?.shapes[0]).not.toBe(orig?.shapes[0]);
    // auch eine direkte Mutation der Kopie erreicht das Original nicht
    (copy?.shapes[0]?.transform as { x: number }).x = 0.123;
    expect(orig?.shapes[0]?.transform.x).toBe(0.1);
    // und über ein Kommando
    const moved = applyCommand(orig ?? sampleScene(), {
      type: "transformShape",
      id: "s1",
      transform: { x: 0.05 },
    }).doc;
    const p2 = setCaseScene(p, "C1", moved);
    expect(p2.cases[1]?.scene.shapes[0]?.transform.x).toBe(0.123);
    expect(p2.cases[0]?.scene.shapes[0]?.transform.x).toBe(0.05);
  });

  it("leer: Einstellungen der Vorlage ohne Körper, Sensoren und Feldobjekte, ohne basedOn", () => {
    const { project: p, id } = addCase(base(), { empty: true, name: "Leer" });
    const c = p.cases.find((x) => x.id === id);
    expect(c?.name).toBe("Leer");
    expect(c?.basedOn).toBeUndefined();
    expect(c?.scene.shapes).toEqual([]);
    expect(c?.scene.sensors).toBeUndefined();
    expect(c?.scene.domain).toEqual(sampleScene().domain);
    expect(c?.scene.boundary).toEqual(sampleScene().boundary);
    expect(emptyScene(sampleScene()).materials).toEqual(sampleScene().materials);
  });

  it("IDs bleiben eindeutig, Namen laufen A, B, C … Z, AA", () => {
    let p = base();
    for (let i = 0; i < 27; i++) p = addCase(p, { from: p.active }).project;
    const ids = p.cases.map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(p.cases[25]?.name).toBe("Z");
    expect(p.cases[26]?.name).toBe("AA");
    // nach dem Löschen wird keine vorhandene ID vergeben
    p = deleteCase(p, "C5");
    const { id } = addCase(p, { from: "C1" });
    expect(p.cases.some((c) => c.id === id)).toBe(false);
    expect(nextCaseName(projectFromScene(sampleScene()))).toBe("B");
  });

  it("unbekannte Vorlage, leerer Name → ProjectError", () => {
    expect(() => addCase(base(), { from: "C9" })).toThrow(ProjectError);
    expect(() => addCase(base(), { from: "C1", name: "  " })).toThrow(/Name/);
  });
});

describe("umbenennen, Notiz, wählen, umsortieren", () => {
  it("renameCase/setCaseNote ändern nur die eine Variante", () => {
    let p = addCase(base(), { from: "C1" }).project;
    p = renameCase(p, "C2", "dicker");
    p = setCaseNote(p, "C2", "Wand 2 cm");
    expect(p.cases[1]).toMatchObject({ name: "dicker", note: "Wand 2 cm" });
    expect(p.cases[0]).toMatchObject({ name: "A", note: "" });
    expect(() => renameCase(p, "C2", "")).toThrow(ProjectError);
    expect(() => renameCase(p, "C7", "x")).toThrow(/C7/);
  });

  it("selectCase setzt die aktive Variante; unbekannt → Fehler", () => {
    const p = selectCase(addCase(base(), { from: "C1" }).project, "C2");
    expect(p.active).toBe("C2");
    expect(activeCase(p).id).toBe("C2");
    expect(() => selectCase(p, "X")).toThrow(ProjectError);
  });

  it("moveCase verschiebt an die Zielposition (begrenzt)", () => {
    let p = base();
    p = addCase(p, { from: "C1" }).project;
    p = addCase(p, { from: "C1" }).project;
    expect(moveCase(p, "C3", 0).cases.map((c) => c.id)).toEqual(["C3", "C1", "C2"]);
    expect(moveCase(p, "C1", 99).cases.map((c) => c.id)).toEqual(["C2", "C3", "C1"]);
    expect(moveCase(p, "C2", 1)).toBe(p);
  });
});

describe("Löschen", () => {
  it("letzte Variante ist nicht löschbar", () => {
    expect(() => deleteCase(base(), "C1")).toThrow(/letzte/);
  });

  it("Nachfolger hängen auf den Vorgänger der gelöschten um", () => {
    // C1 ← C2 ← C3, C2 ← C4
    let p = base();
    p = addCase(p, { from: "C1" }).project;
    p = addCase(p, { from: "C2" }).project;
    p = addCase(p, { from: "C2" }).project;
    const q = deleteCase(p, "C2");
    expect(q.cases.map((c) => [c.id, c.basedOn])).toEqual([
      ["C1", undefined],
      ["C3", "C1"],
      ["C4", "C1"],
    ]);
  });

  it("gelöschte Wurzel: basedOn der Nachfolger entfällt (Feld fehlt)", () => {
    let p = base();
    p = addCase(p, { from: "C1" }).project;
    const q = deleteCase(p, "C1");
    expect(q.cases).toHaveLength(1);
    expect("basedOn" in (q.cases[0] ?? {})).toBe(false);
  });

  it("gelöschte aktive Variante: Nachbar wird aktiv (rechts, sonst links)", () => {
    let p = base();
    p = addCase(p, { from: "C1" }).project;
    p = addCase(p, { from: "C1" }).project;
    expect(deleteCase(selectCase(p, "C2"), "C2").active).toBe("C3");
    expect(deleteCase(selectCase(p, "C3"), "C3").active).toBe("C2");
    expect(deleteCase(p, "C2").active).toBe("C1");
  });
});

describe("origin (Herkunft, für Task_53)", () => {
  it("wird bei der Kopie nicht übernommen, beim Anlegen geprüft und tief kopiert", () => {
    const origin = { kind: "meshSlice", axis: "y", position: 0.12, ids: ["s1"] };
    const { project: p, id } = addCase(base(), { from: "C1", origin });
    const c = p.cases.find((x) => x.id === id);
    expect(c?.origin).toEqual(origin);
    expect(c?.origin).not.toBe(origin);
    const copy = addCase(p, { from: id }).project.cases[2];
    expect(copy?.origin).toBeUndefined();
    expect(() => addCase(base(), { from: "C1", origin: { axis: "y" } as never })).toThrow(/kind/);
  });
});
