import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import type { Geometry, SceneDocument, Shape } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import { outletArrows } from "../../../../src/ui/editor/outlet-arrows";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

// Task_30: Austrittsfläche im Feld wählen (Modus und Alt-Klick) und Pfeilgeometrie. Orakel: erwartete Kante
// bei bekanntem Maßstab (1000 px/m), genau ein Kommando, Trefferzonen wie die Griffe (Maus 6, Touch 22 px).

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function fanShape(geometry: Geometry = { kind: "rect", width: 0.2, height: 0.1 }, speed = 0.5): Shape {
  return {
    id: "fan",
    name: "Lüfter",
    geometry,
    transform: { x: 0.3, y: 0.2, rotation: 0 },
    material: "copper",
    role: { kind: "fan", speed },
  };
}

function setup(shape: Shape = fanShape()) {
  const doc: SceneDocument = { ...sampleScene(), shapes: [shape] };
  const history = new SceneHistory(doc);
  const commits: Command[] = [];
  let selected: string | null = shape.id;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: () => {},
    commit: (cmd) => {
      commits.push(cmd);
      history.execute(cmd);
    },
    selected: () => selected,
    select: (id) => {
      selected = id;
    },
    newShapeDefaults: () => ({ name: "Neu", material: "copper" }),
  };
  return { ctl: new EditorController(host), history, commits };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});
const click = (ctl: EditorController, x: number, y: number, over: Partial<PointerInput> = {}) => {
  ctl.down(P(x, y, over));
  ctl.up(P(x, y, over));
};
const outletOf = (h: SceneHistory) => (h.doc.shapes[0]?.role as { outlet?: unknown } | undefined)?.outlet;

// Rechteck 0,2 × 0,1 m um (0,3 | 0,2) m → Bildschirm x 200…400, y 150…250 px
describe("Modus „Austrittsfläche wählen“", () => {
  it("nur für einen ausgewählten Ventilator; Überfahren hebt die Kante hervor; Klick = ein Kommando", () => {
    const { ctl, history, commits } = setup();
    expect(ctl.setOutletPick(true)).toBe(true);
    expect(ctl.outletPickActive).toBe(true);
    ctl.move(P(398, 200));
    const hov = ctl.overlay().outlet;
    const want = [400, 250, 400, 150];
    for (const [k, x] of (hov?.edge?.flat() ?? []).entries()) expect(x).toBeCloseTo(want[k] as number, 9);
    expect(hov?.edge).toHaveLength(2);
    click(ctl, 398, 200);
    expect(commits).toHaveLength(1);
    expect(commits[0]).toMatchObject({
      type: "updateShape",
      id: "fan",
      changes: { role: { kind: "fan", speed: 0.5 } },
    });
    expect(outletOf(history)).toEqual({ edge: 0 });
    expect(ctl.outletPickActive).toBe(false);
    history.undo();
    expect(outletOf(history)).toBeUndefined();
    const other = setup({ ...fanShape(), role: { kind: "none" } });
    expect(other.ctl.setOutletPick(true)).toBe(false);
  });

  it("Klick im Inneren wählt die nächste Kante; Touch-Trefferzone 22 px, Maus 6 px", () => {
    const a = setup();
    a.ctl.setOutletPick(true);
    click(a.ctl, 300, 160);
    expect(outletOf(a.history)).toEqual({ edge: 1 });
    const b = setup();
    b.ctl.setOutletPick(true);
    click(b.ctl, 300, 130, { type: "touch" });
    expect(outletOf(b.history)).toEqual({ edge: 1 });
    const c = setup();
    c.ctl.setOutletPick(true);
    click(c.ctl, 300, 140);
    expect(c.commits).toHaveLength(0);
    expect(c.ctl.outletPickActive).toBe(false);
  });

  it("Ellipse: Normale am Klickpunkt, rastet auf die Hauptachse, Umschalt 15°", () => {
    const e = fanShape({ kind: "ellipse", width: 0.2, height: 0.1 });
    const a = setup(e);
    a.ctl.setOutletPick(true);
    // Randpunkt nahe oben (lokal ≈ (0,004 | 0,05)) → Normale ≈ 87,7° → 90°
    click(a.ctl, 304, 150);
    expect((outletOf(a.history) as { angle: number }).angle).toBeCloseTo(Math.PI / 2, 12);
    const b = setup(e);
    b.ctl.setOutletPick(true);
    // t = 45°: (0,0707 | 0,0354) → Normale 63,4° → mit Umschalt 60°
    click(b.ctl, 300 + 70.71, 200 - 35.36, { shift: true });
    expect((outletOf(b.history) as { angle: number }).angle).toBeCloseTo(Math.PI / 3, 12);
  });

  it("Esc beendet den Modus ohne Kommando; gesperrte Form bleibt wählbar", () => {
    const { ctl, commits } = setup();
    ctl.setOutletPick(true);
    expect(ctl.cancel()).toBe(true);
    expect(ctl.outletPickActive).toBe(false);
    expect(ctl.overlay().outlet).toBeNull();
    expect(commits).toHaveLength(0);
    const locked = setup({ ...fanShape(), locked: { size: true, position: true, rotation: true } });
    locked.ctl.setOutletPick(true);
    click(locked.ctl, 200, 200);
    expect(outletOf(locked.history)).toEqual({ edge: 2 });
  });

  it("Alt-Klick auf eine Kante des ausgewählten Ventilators setzt sie direkt; ohne Alt wird verschoben", () => {
    const { ctl, history, commits } = setup();
    click(ctl, 300, 251, { alt: true });
    expect(outletOf(history)).toEqual({ edge: 3 });
    expect(commits).toHaveLength(1);
    ctl.down(P(300, 200));
    for (let k = 1; k <= 4; k++) ctl.move(P(300 + 5 * k, 200));
    ctl.up(P(320, 200));
    expect(history.doc.shapes[0]?.transform.x).toBeCloseTo(0.32, 12);
    expect(outletOf(history)).toEqual({ edge: 3 });
  });
});

describe("Pfeilgeometrie", () => {
  const len = (a: { tail: number[]; head: number[] }) =>
    Math.hypot((a.head[0] as number) - (a.tail[0] as number), (a.head[1] as number) - (a.tail[1] as number));

  it("Anzahl nach Kantenlänge in px (÷ 28, 1…7), feste Länge in px, Richtung = sgn(speed)·n", () => {
    // Kante 0 ist 100 px lang → 4 Pfeile, nach rechts (Bildschirm +x)
    const a = outletArrows(fanShape(), VIEW);
    expect(a).toHaveLength(4);
    for (const r of a) {
      expect(len(r)).toBeCloseTo(14, 9);
      expect(r.tail[0]).toBeCloseTo(400, 9);
      expect((r.head[0] as number) - (r.tail[0] as number)).toBeCloseTo(14, 9);
    }
    // doppelter Zoom: 200 px → 7 Pfeile, Länge gleich
    const z = outletArrows(fanShape(), { scale: 2000, ox: 0, oy: 800 });
    expect(z).toHaveLength(7);
    for (const r of z) expect(len(r)).toBeCloseTo(14, 9);
    // Kante 1 (oben, 200 px) → 7 Pfeile nach oben (Bildschirm −y)
    const top = outletArrows({ ...fanShape(), role: { kind: "fan", speed: 0.5, outlet: { edge: 1 } } }, VIEW);
    expect(top).toHaveLength(7);
    for (const r of top) expect((r.head[1] as number) - (r.tail[1] as number)).toBeCloseTo(-14, 9);
    // Ansaugen: Pfeile zeigen in den Körper, Spitze an der Kante
    const suck = outletArrows(fanShape(undefined, -0.5), VIEW);
    for (const r of suck) {
      expect(r.head[0]).toBeCloseTo(400, 9);
      expect((r.head[0] as number) - (r.tail[0] as number)).toBeCloseTo(-14, 9);
    }
  });

  it("Ellipse und Winkel: Pfeile beginnen am Austritt aus der Form in Blasrichtung", () => {
    const e = {
      ...fanShape({ kind: "ellipse", width: 0.2, height: 0.1 }),
      role: { kind: "fan" as const, speed: 1, outlet: { angle: Math.PI / 2 } },
    };
    const a = outletArrows(e, VIEW);
    expect(a.length).toBeGreaterThanOrEqual(3);
    for (const r of a) {
      // auf dem Rand: ((x−300)/100)² + ((200−y)/50)² = 1, oberhalb der Mitte
      const u = ((r.tail[0] as number) - 300) / 100;
      const v = (200 - (r.tail[1] as number)) / 50;
      expect(u * u + v * v).toBeCloseTo(1, 3);
      expect(v).toBeGreaterThan(0);
      expect((r.head[1] as number) - (r.tail[1] as number)).toBeCloseTo(-14, 9);
    }
  });
});
