import { describe, expect, it } from "vitest";
import type { Command } from "../../../../src/core/scene/commands";
import { SceneHistory } from "../../../../src/core/scene/history";
import { sceneSensors } from "../../../../src/core/scene/sensors";
import type { SceneDocument, Sensor } from "../../../../src/core/scene/types";
import { EditorController, type EditorHost, type PointerInput } from "../../../../src/ui/editor/controller";
import type { View } from "../../../../src/ui/editor/viewport";
import { sampleScene } from "../../core/scene/fixtures";

// Task_09: Sensor-Werkzeuge im Editor (Setzen, Ziehen, Auswählen, Verschieben). Orakel: erwartete
// Weltkoordinaten bei bekanntem Maßstab (1000 px/m, Fangraster 1 cm), Kommandos über die Historie.

const VIEW: View = { scale: 1000, ox: 0, oy: 400 };

function setup(doc: SceneDocument = sampleScene()) {
  const history = new SceneHistory(doc);
  const log = { previews: [] as (SceneDocument | null)[], commits: [] as Command[] };
  let shape: string | null = null;
  let sensor: string | null = null;
  const host: EditorHost = {
    doc: () => history.doc,
    view: () => VIEW,
    fitView: () => VIEW,
    setView: () => {},
    preview: (d) => log.previews.push(d),
    commit: (cmd) => {
      log.commits.push(cmd);
      history.execute(cmd);
    },
    selected: () => shape,
    select: (id) => {
      shape = id;
      if (id) sensor = null;
    },
    newShapeDefaults: (kind) => ({ name: `Neu ${kind}`, material: "copper" }),
    selectedSensor: () => sensor,
    selectSensor: (id) => {
      sensor = id;
      if (id) shape = null;
    },
    newSensorName: (kind, id) => `${kind} ${id}`,
  };
  const ctl = new EditorController(host);
  return { ctl, history, log, shape: () => shape, sensor: () => sensor };
}

const P = (x: number, y: number, over: Partial<PointerInput> = {}): PointerInput => ({
  id: 1,
  x,
  y,
  type: "mouse",
  ...over,
});

function drag(
  ctl: EditorController,
  from: [number, number],
  to: [number, number],
  over: Partial<PointerInput> = {},
) {
  ctl.down(P(from[0], from[1], over));
  for (let k = 1; k <= 4; k++) {
    ctl.move(P(from[0] + ((to[0] - from[0]) * k) / 4, from[1] + ((to[1] - from[1]) * k) / 4, over));
  }
  ctl.up(P(to[0], to[1], over));
}

const last = (d: SceneDocument) => sceneSensors(d).at(-1) as Sensor;

describe("Sensor-Werkzeuge", () => {
  it("Thermometer: Klick setzt einen Sensor am (gerasterten) Punkt, ein Kommando, Auswahl, zurück zu Auswahl", () => {
    const { ctl, history, log, sensor } = setup();
    ctl.setTool("thermometer");
    ctl.down(P(52, 349)); // (0,052; 0,051) m → Raster 1 cm: (0,05; 0,05)
    ctl.up(P(52, 349));
    expect(log.commits.map((c) => c.type)).toEqual(["addSensor"]);
    const s = last(history.doc);
    expect(s).toMatchObject({ id: "T1", kind: "thermometer", name: "thermometer T1" });
    expect(s.x).toBeCloseTo(0.05, 12);
    expect(s.y).toBeCloseTo(0.05, 12);
    expect(sensor()).toBe("T1");
    expect(ctl.tool).toBe("select");
  });

  it("Wärmestrom: Ziehen legt die Linie fest (Mitte, Länge, Normale rechts der Zugrichtung); live als Vorschau", () => {
    const { ctl, history, log } = setup();
    ctl.setTool("heatFlux");
    // von (0,1; 0,02) nach (0,1; 0,08) m: senkrecht nach oben → Normale +x (angle 0)
    drag(ctl, [100, 380], [100, 320]);
    expect(log.commits).toHaveLength(1);
    const s = last(history.doc);
    expect(s.kind).toBe("heatFlux");
    if (s.kind !== "heatFlux") return;
    expect(s.x).toBeCloseTo(0.1, 12);
    expect(s.y).toBeCloseTo(0.05, 12);
    expect(s.length).toBeCloseTo(0.06, 12);
    expect(Math.abs(s.angle)).toBeLessThan(1e-12);
    expect(log.previews.some((d) => d !== null && sceneSensors(d).length === 1)).toBe(true);
    expect(log.previews.at(-1)).toBeNull();
    // danach wieder Auswahl; waagerecht nach rechts → Normale −y
    expect(ctl.tool).toBe("select");
    ctl.setTool("heatFlux");
    drag(ctl, [20, 300], [80, 300]);
    const s2 = last(history.doc);
    expect(s2.id).toBe("Q2");
    if (s2.kind === "heatFlux") expect(s2.angle).toBeCloseTo(-Math.PI / 2, 12);
  });

  it("Wärmestrom und Bereichsmittel per Klick: Standardgröße 60 bzw. 40 px (gerastert)", () => {
    const { ctl, history } = setup();
    ctl.setTool("heatFlux");
    ctl.down(P(100, 350));
    ctl.up(P(100, 350));
    const q = last(history.doc);
    if (q.kind === "heatFlux") expect(q.length).toBeCloseTo(0.06, 12);
    ctl.setTool("areaMean");
    ctl.down(P(150, 350));
    ctl.up(P(150, 350));
    const m = last(history.doc);
    expect(m.kind).toBe("areaMean");
    if (m.kind === "areaMean") {
      expect(m.width).toBeCloseTo(0.04, 12);
      expect(m.height).toBeCloseTo(0.04, 12);
      expect(m.x).toBeCloseTo(0.15, 12);
    }
  });

  it("Bereichsmittel: Ziehen spannt das Rechteck auf", () => {
    const { ctl, history } = setup();
    ctl.setTool("areaMean");
    drag(ctl, [20, 390], [80, 350]);
    const m = last(history.doc);
    expect(m).toMatchObject({ kind: "areaMean" });
    if (m.kind !== "areaMean") return;
    expect(m.x).toBeCloseTo(0.05, 12);
    expect(m.y).toBeCloseTo(0.03, 12);
    expect(m.width).toBeCloseTo(0.06, 12);
    expect(m.height).toBeCloseTo(0.04, 12);
  });

  it("Auswahl: Treffer auf den Sensor-Pin hat Vorrang vor Formen; Ziehen verschiebt (ein Kommando, Undo)", () => {
    const doc: SceneDocument = {
      ...sampleScene(),
      sensors: [{ id: "T1", name: "T", kind: "thermometer", x: 0.1, y: 0.05 }],
    };
    const { ctl, history, log, sensor, shape } = setup(doc);
    ctl.setTool("select");
    // (0,1; 0,05) liegt in der Platte s1 – der Pin gewinnt
    drag(ctl, [102, 351], [132, 331]);
    expect(sensor()).toBe("T1");
    expect(shape()).toBeNull();
    expect(log.commits).toHaveLength(1);
    expect(log.commits[0]?.type).toBe("updateSensor");
    const s = last(history.doc);
    expect(s.x).toBeCloseTo(0.13, 12);
    expect(s.y).toBeCloseTo(0.07, 12);
    history.undo();
    expect(last(history.doc).x).toBeCloseTo(0.1, 12);
    // Klick daneben wählt wieder die Form
    ctl.down(P(80, 350));
    ctl.up(P(80, 350));
    expect(sensor()).toBeNull();
  });

  it("Touch: größerer Trefferradius für den Pin (≥ 20 px)", () => {
    const doc: SceneDocument = {
      ...sampleScene(),
      shapes: [],
      sensors: [{ id: "T1", name: "T", kind: "thermometer", x: 0.1, y: 0.05 }],
    };
    const { ctl, sensor } = setup(doc);
    ctl.down(P(118, 350, { type: "touch" }));
    ctl.up(P(118, 350, { type: "touch" }));
    expect(sensor()).toBe("T1");
  });

  it("hitSensor liefert den Sensor unter dem Zeiger (Cursor „move“)", () => {
    const doc: SceneDocument = {
      ...sampleScene(),
      shapes: [],
      sensors: [{ id: "Q1", name: "Q", kind: "heatFlux", x: 0.1, y: 0.05, length: 0.02, angle: 0 }],
    };
    const { ctl } = setup(doc);
    expect(ctl.cursorAt(P(100, 350))).toBe("move");
    expect(ctl.cursorAt(P(150, 350))).toBe("default");
  });
});
