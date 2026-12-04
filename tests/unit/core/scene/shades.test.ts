// Task_41: Verschatter im Szenendokument. Orakel: Rundreise und Fehlerpfade der Prüfung, Kommandos mit Inversen,
// gemeinsamer ID-Raum, Lage mit Wiedereintritt (Periode W + b), Umriss (Rechteck exakt, Ellipse 64 Ecken auf
// der Ellipse).
import { describe, expect, it } from "vitest";
import { applyCommand } from "../../../../src/core/scene/commands";
import { usedIds } from "../../../../src/core/scene/particles";
import { serializeScene } from "../../../../src/core/scene/serialize";
import { newShade, sceneShades, shadeAt, shadeOutline, shadesAt } from "../../../../src/core/scene/shades";
import type { SceneDocument, SunShade } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { MAT, scene } from "../../sim/raster/helpers";

const cloud: SunShade = {
  id: "V1",
  name: "Wolke",
  kind: "cloud",
  x: 0.5,
  y: 0.9,
  width: 0.2,
  height: 0.08,
  transmittance: 0.3,
  velocity: { x: 0.1, y: 0 },
};

function doc(shades?: SunShade[]): SceneDocument {
  return {
    ...scene({ domain: { width: 1, height: 1 }, shapes: [] }),
    materials: { ...MAT },
    ...(shades ? { sunShades: shades } : {}),
  } as SceneDocument;
}

describe("Verschatter im Format", () => {
  it("Rundreise über JSON", () => {
    const d = doc([cloud]);
    const back = decodeScene(JSON.parse(serializeScene(d)).scene);
    expect(back.sunShades).toEqual([cloud]);
    expect(sceneShades(doc())).toEqual([]);
  });

  it.each([
    [{ ...cloud, transmittance: 1.2 }, "sunShades[0].transmittance"],
    [{ ...cloud, kind: "storm" }, "sunShades[0].kind"],
    [{ ...cloud, width: 0 }, "sunShades[0].width"],
    [{ ...cloud, velocity: { x: 1 } }, "sunShades[0].velocity"],
    [{ ...cloud, extra: 1 }, "sunShades[0].extra"],
  ])("Fehler mit Pfad %#", (bad, path) => {
    const raw = JSON.parse(serializeScene(doc())).scene;
    raw.sunShades = [bad];
    try {
      decodeScene(raw);
      throw new Error("kein Fehler");
    } catch (e) {
      expect(e).toBeInstanceOf(SceneValidationError);
      expect((e as Error).message).toContain(path);
    }
  });

  it("ID im gemeinsamen Raum: doppelt mit Form oder Sensor ist ein Fehler", () => {
    const raw = JSON.parse(serializeScene(doc())).scene;
    raw.sensors = [{ id: "V1", name: "T", kind: "thermometer", x: 0.1, y: 0.1 }];
    raw.sunShades = [cloud];
    expect(() => decodeScene(raw)).toThrow(/V1/);
    expect(usedIds(doc([cloud])).has("V1")).toBe(true);
  });
});

describe("Kommandos", () => {
  it("add/update/delete mit Inversen", () => {
    const d0 = doc();
    const a = applyCommand(d0, { type: "addShade", shade: cloud });
    expect(a.doc.sunShades).toEqual([cloud]);
    const u = applyCommand(a.doc, {
      type: "updateShade",
      id: "V1",
      changes: { transmittance: 0.5, velocity: undefined },
    });
    expect(u.doc.sunShades?.[0]?.transmittance).toBe(0.5);
    expect(u.doc.sunShades?.[0]?.velocity).toBeUndefined();
    expect(applyCommand(u.doc, u.inverse).doc.sunShades).toEqual([cloud]);
    const r = applyCommand(a.doc, { type: "deleteShade", id: "V1" });
    expect(r.doc.sunShades ?? []).toEqual([]);
    expect(applyCommand(r.doc, r.inverse).doc.sunShades).toEqual([cloud]);
    expect(applyCommand(a.doc, a.inverse).doc.sunShades ?? []).toEqual([]);
  });

  it("newShade: Vorlagen Wolke und Baum, freie ID", () => {
    const d = doc([cloud]);
    const w = newShade(d, "cloud");
    const b = newShade(d, "tree");
    expect(w.id).toBe("V2");
    expect(w.kind).toBe("cloud");
    expect(w.velocity?.x).toBeGreaterThan(0);
    expect(b.kind).toBe("tree");
    expect(b.velocity).toBeUndefined();
    expect(b.transmittance).toBeGreaterThan(0);
    expect(b.transmittance).toBeLessThan(1);
  });
});

describe("Bewegung mit Wiedereintritt", () => {
  it("Lage x₀ + v t, nach der Periode (W + b)/v wieder am Anfang, dazwischen ganz außerhalb", () => {
    const d = doc([cloud]);
    const P = (1 + 0.2) / 0.1;
    expect(shadeAt(d, cloud, 1).x).toBeCloseTo(0.6, 12);
    expect(shadeAt(d, cloud, P).x).toBeCloseTo(0.5, 9);
    // x₀ + v t = 1,1 → rechter Rand + b/2: wird zu −b/2 + … = −0,1
    expect(shadeAt(d, cloud, 6).x).toBeCloseTo(-0.1, 9);
    expect(shadeAt(d, cloud, 5.99).x).toBeCloseTo(1.099, 9);
    expect(shadeAt(d, { ...cloud, velocity: undefined }, 100).x).toBe(0.5);
    expect(shadesAt(d, 1).sunShades?.[0]?.x).toBeCloseTo(0.6, 12);
    expect(shadesAt(doc(), 1).sunShades).toBeUndefined();
  });
});

describe("Umriss", () => {
  it("Rechteck exakt, Ellipse 64 Ecken auf der Ellipse, gegen den Uhrzeigersinn", () => {
    const r = shadeOutline({ ...cloud, kind: "custom" });
    const want = [
      [0.4, 0.86],
      [0.6, 0.86],
      [0.6, 0.94],
      [0.4, 0.94],
    ];
    expect(r.length).toBe(4);
    r.forEach(([x, y], k) => {
      expect(x).toBeCloseTo(want[k]?.[0] as number, 14);
      expect(y).toBeCloseTo(want[k]?.[1] as number, 14);
    });
    const e = shadeOutline(cloud);
    expect(e.length).toBe(64);
    for (const [x, y] of e) expect(((x - 0.5) / 0.1) ** 2 + ((y - 0.9) / 0.04) ** 2).toBeCloseTo(1, 12);
    let a = 0;
    for (let i = 0; i < e.length; i++) {
      const p = e[i] as [number, number];
      const q = e[(i + 1) % e.length] as [number, number];
      a += p[0] * q[1] - q[0] * p[1];
    }
    expect(a).toBeGreaterThan(0);
  });
});
