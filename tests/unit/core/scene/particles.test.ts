// Task_38: Partikel und Partikelquellen als Dokumentobjekte. Orakel: Rundreise, Prüfung mit Pfad, Undo je
// Objekt, freie IDs, Partikel ändern die Wärmerechnung nicht (physicsUnchanged), bestehende Szenen bitgleich.
import { describe, expect, it } from "vitest";
import { applyCommand, CommandError } from "../../../../src/core/scene/commands";
import {
  DEFAULT_RESTITUTION,
  materialRestitution,
  newFeeder,
  newParticle,
  nextParticleId,
  sceneFeeders,
  sceneParticles,
} from "../../../../src/core/scene/particles";
import { physicsUnchanged } from "../../../../src/core/scene/sensors";
import { parseScene, serializeScene } from "../../../../src/core/scene/serialize";
import type { Particle, ParticleFeeder, SceneDocument } from "../../../../src/core/scene/types";
import { decodeScene, SceneValidationError } from "../../../../src/core/scene/validate";
import { sampleScene } from "./fixtures";

const P: Particle = {
  id: "P1",
  name: "Kugel",
  x: 0.05,
  y: 0.08,
  vx: 0.1,
  vy: 0,
  diameter: 0.002,
  density: 7800,
  restitution: 0.6,
};
const K: Particle = {
  id: "P2",
  name: "Träger",
  x: 0.06,
  y: 0.05,
  diameter: 0.004,
  density: 1000,
  motion: { kind: "rotation", cx: 0.05, cy: 0.05, omega: 1 },
};
const F: ParticleFeeder = {
  id: "F1",
  name: "Quelle",
  x: 0.05,
  y: 0.09,
  width: 0.02,
  angle: -Math.PI / 2,
  rate: 20,
  speed: 0.1,
  diameter: 0.001,
  density: 2500,
  max: 100,
};

function withParticles(): SceneDocument {
  return {
    ...sampleScene(),
    particles: [P, K],
    particleFeeders: [F],
    particleCollisions: false,
    sensors: [{ id: "T9", name: "mitfahrend", kind: "thermometer", x: 0, y: 0, particle: "P2" }],
  };
}

describe("Format", () => {
  it("Rundreise über JSON bleibt gleich", () => {
    const d = withParticles();
    expect(parseScene(serializeScene(d))).toEqual(d);
  });

  it("Szene ohne Partikel unverändert (keine neuen Felder)", () => {
    const d = decodeScene(sampleScene());
    expect(d).not.toHaveProperty("particles");
    expect(d).not.toHaveProperty("particleFeeders");
    expect(sceneParticles(d)).toEqual([]);
    expect(sceneFeeders(d)).toEqual([]);
  });

  it.each([
    [{ particles: [{ ...P, diameter: 0 }] }, "scene.particles[0].diameter"],
    [{ particles: [{ ...P, restitution: 1.5 }] }, "scene.particles[0].restitution"],
    [{ particles: [{ ...P, motion: { kind: "spin" } }] }, "scene.particles[0].motion.kind"],
    [{ particles: [P, { ...K, id: "P1" }] }, "scene.particles[1].id"],
    [{ particleFeeders: [{ ...F, rate: -1 }] }, "scene.particleFeeders[0].rate"],
    [{ particleFeeders: [{ ...F, max: 2.5 }] }, "scene.particleFeeders[0].max"],
    [{ particleCollisions: "ja" }, "scene.particleCollisions"],
    [
      { sensors: [{ id: "T9", name: "x", kind: "thermometer", x: 0, y: 0, particle: "P7" }] },
      "scene.sensors[0].particle",
    ],
  ])("Fehler mit Pfad %#", (patch, path) => {
    const d = { ...withParticles(), ...patch };
    try {
      decodeScene(d);
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(SceneValidationError);
      expect((e as SceneValidationError).path).toBe(path);
    }
  });

  it("Stoßzahl am Material: Prüfung 0…1, Standard 0,8", () => {
    const d = sampleScene();
    const key = Object.keys(d.materials)[0] as string;
    const bad = { ...d, materials: { ...d.materials, [key]: { ...d.materials[key], restitution: 2 } } };
    expect(() => decodeScene(bad)).toThrow(SceneValidationError);
    expect(DEFAULT_RESTITUTION).toBe(0.8);
    expect(materialRestitution({ name: "x", k: 1, rho: 1, cp: 1, phase: "solid" })).toBe(0.8);
    expect(materialRestitution({ name: "x", k: 1, rho: 1, cp: 1, phase: "solid", restitution: 0.3 })).toBe(
      0.3,
    );
  });
});

describe("Kommandos", () => {
  it("Partikel und Quellen einfügen, ändern, löschen – Undo stellt her", () => {
    const d0 = sampleScene();
    const a = applyCommand(d0, { type: "addParticle", particle: P });
    expect(sceneParticles(a.doc)).toEqual([P]);
    const b = applyCommand(a.doc, {
      type: "updateParticle",
      id: "P1",
      changes: { x: 0.02, motion: K.motion },
    });
    expect(sceneParticles(b.doc)[0]).toMatchObject({ x: 0.02, motion: K.motion });
    expect(applyCommand(b.doc, b.inverse).doc).toEqual(a.doc);
    const c = applyCommand(b.doc, { type: "deleteParticle", id: "P1" });
    expect(sceneParticles(c.doc)).toEqual([]);
    expect(applyCommand(c.doc, c.inverse).doc).toEqual(b.doc);
    const f = applyCommand(d0, { type: "addFeeder", feeder: F });
    expect(sceneFeeders(f.doc)).toEqual([F]);
    const g = applyCommand(f.doc, { type: "updateFeeder", id: "F1", changes: { rate: 5 } });
    expect(sceneFeeders(g.doc)[0]?.rate).toBe(5);
    expect(applyCommand(g.doc, g.inverse).doc).toEqual(f.doc);
    const h = applyCommand(g.doc, { type: "deleteFeeder", id: "F1" });
    expect(applyCommand(h.doc, h.inverse).doc).toEqual(g.doc);
  });

  it("doppelte IDs und unbekannte Objekte werden abgelehnt", () => {
    const d = withParticles();
    expect(() => applyCommand(d, { type: "addParticle", particle: { ...P } })).toThrow(CommandError);
    expect(() => applyCommand(d, { type: "addFeeder", feeder: { ...F, id: "P2" } })).toThrow(CommandError);
    expect(() => applyCommand(d, { type: "deleteParticle", id: "nix" })).toThrow(CommandError);
    expect(() => applyCommand(d, { type: "updateFeeder", id: "nix", changes: {} })).toThrow(CommandError);
  });

  it("nächste freie IDs", () => {
    const d = withParticles();
    expect(nextParticleId(d, "particle")).toBe("P3");
    expect(nextParticleId(d, "feeder")).toBe("F2");
  });

  it("neue Objekte der Oberfläche sind gültig und sichtbar groß", () => {
    const d = sampleScene();
    const p = newParticle(d, 0.05, 0.05);
    const f = newFeeder(d, 0.05, 0.09);
    const m = Math.min(d.domain.width, d.domain.height);
    expect(p.diameter).toBeCloseTo(m / 40, 3);
    expect(f.angle).toBeCloseTo(-Math.PI / 2, 15);
    expect(() => decodeScene({ ...d, particles: [p], particleFeeders: [f] })).not.toThrow();
  });

  it("Partikel ändern die Wärmerechnung nicht (Task_38: Einweg-Kopplung)", () => {
    const d = sampleScene();
    expect(physicsUnchanged(d, withParticles())).toBe(true);
    const key = Object.keys(d.materials)[0] as string;
    const m = {
      ...d,
      materials: { ...d.materials, [key]: { ...(d.materials[key] as object), restitution: 0.2 } },
    };
    expect(physicsUnchanged(d, m as SceneDocument)).toBe(true);
  });
});

describe("Wärme und Kopplung (Task_39)", () => {
  const hot = { ...P, temperature: 400, specificHeat: 450, conductivity: 40 };
  const hotF = { ...F, temperature: 350, specificHeat: 800, conductivity: 1.4 };

  it("Rundreise mit Temperatur, Wärmekapazität, Leitfähigkeit und particleCoupling", () => {
    const d = { ...withParticles(), particles: [hot, K], particleFeeders: [hotF], particleCoupling: true };
    expect(parseScene(serializeScene(d))).toEqual(d);
  });

  it.each([
    [{ particles: [{ ...hot, temperature: 0 }] }, "scene.particles[0].temperature"],
    [{ particles: [{ ...hot, specificHeat: -1 }] }, "scene.particles[0].specificHeat"],
    [{ particles: [{ ...hot, conductivity: 0 }] }, "scene.particles[0].conductivity"],
    [{ particleFeeders: [{ ...hotF, temperature: -5 }] }, "scene.particleFeeders[0].temperature"],
    [{ particleCoupling: 1 }, "scene.particleCoupling"],
  ])("Fehler mit Pfad %#", (patch, path) => {
    try {
      decodeScene({ ...withParticles(), ...patch });
      expect.unreachable();
    } catch (e) {
      expect((e as SceneValidationError).path).toBe(path);
    }
  });

  it("mit Kopplung ändern Partikel die Wärmerechnung", () => {
    const d = { ...sampleScene(), particleCoupling: true };
    expect(physicsUnchanged(d, { ...d, particles: [hot] })).toBe(false);
    expect(physicsUnchanged(sampleScene(), d)).toBe(false);
    // ohne Kopplung weiter nur Anzeige
    expect(physicsUnchanged(sampleScene(), { ...sampleScene(), particles: [hot] })).toBe(true);
  });

  it("updateScene setzt und entfernt particleCoupling mit Undo", () => {
    const d0 = sampleScene();
    const a = applyCommand(d0, { type: "updateScene", changes: { particleCoupling: true } });
    expect(a.doc.particleCoupling).toBe(true);
    expect(applyCommand(a.doc, a.inverse).doc).toEqual(d0);
    const b = applyCommand(a.doc, { type: "updateScene", changes: { particleCoupling: null } });
    expect(b.doc).not.toHaveProperty("particleCoupling");
  });
});
