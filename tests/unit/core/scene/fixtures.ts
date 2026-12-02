// Testhilfen für das Dokumentmodell: Beispielszene und zufällige Kommandofolgen (deterministisch).
import type { Command } from "../../../../src/core/scene/commands";
import type { SceneDocument, Shape } from "../../../../src/core/scene/types";

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function sampleScene(): SceneDocument {
  return {
    name: "Probe",
    domain: { width: 0.2, height: 0.1 },
    grid: { nx: 40, ny: 20 },
    initialTemperature: 293.15,
    background: { material: "air" },
    boundary: {
      west: { type: "dirichlet", T: 300 },
      east: { type: "robin", h: 10, Tinf: 293.15 },
      south: { type: "adiabatic" },
      north: { type: "neumann", qIn: 50 },
    },
    materials: {
      air: { name: "Luft", k: 0.0263, rho: 1.177, cp: 1007, phase: "fluid" },
      copper: { name: "Kupfer", k: 401, rho: 8933, cp: 385, phase: "solid" },
      pvc: { name: "PVC", k: 0.17, rho: 1380, cp: 900, phase: "solid" },
    },
    shapes: [
      {
        id: "s1",
        name: "Platte",
        geometry: { kind: "rect", width: 0.08, height: 0.02 },
        transform: { x: 0.1, y: 0.05, rotation: 0.3 },
        material: "copper",
        role: { kind: "none" },
      },
      {
        id: "s2",
        name: "Heizung",
        geometry: { kind: "ellipse", width: 0.03, height: 0.02 },
        transform: { x: 0.05, y: 0.05, rotation: 0 },
        material: "pvc",
        role: { kind: "heater", power: 12.5 },
        initialTemperature: 310,
      },
      {
        id: "s3",
        name: "Dreieck",
        geometry: {
          kind: "polygon",
          points: [
            [-0.01, -0.01],
            [0.02, -0.01],
            [0, 0.015],
          ],
        },
        transform: { x: 0.15, y: 0.03, rotation: -1 },
        material: "copper",
        role: { kind: "fixed", temperature: 350 },
      },
    ],
  };
}

const deepCopy = <T>(x: T): T => structuredClone(x);

function randomShape(r: () => number, id: string, materials: string[]): Shape {
  const kinds = ["rect", "ellipse", "polygon"] as const;
  const kind = kinds[Math.floor(r() * 3)] ?? "rect";
  const geometry =
    kind === "polygon"
      ? ({
          kind,
          points: [
            [-0.01 - 0.01 * r(), -0.01],
            [0.01 + 0.01 * r(), -0.01],
            [0.005, 0.01 + 0.01 * r()],
          ],
        } as const)
      : { kind, width: 0.005 + 0.05 * r(), height: 0.005 + 0.05 * r() };
  const roles = [
    { kind: "none" as const },
    { kind: "heater" as const, power: 100 * r() - 20 },
    { kind: "fixed" as const, temperature: 250 + 100 * r() },
  ];
  return {
    id,
    name: `Form ${id}`,
    geometry,
    transform: { x: 0.2 * r(), y: 0.1 * r(), rotation: 6 * r() - 3 },
    material: materials[Math.floor(r() * materials.length)] ?? "air",
    role: roles[Math.floor(r() * 3)] ?? { kind: "none" },
    ...(r() < 0.3 ? { initialTemperature: 280 + 40 * r() } : {}),
  };
}

/** Zufälliges, auf `doc` anwendbares Kommando (alle Kommandoarten). */
export function randomCommand(r: () => number, doc: SceneDocument, counter: { n: number }): Command {
  const ids = doc.shapes.map((s) => s.id);
  const mats = Object.keys(doc.materials);
  const pickId = () => ids[Math.floor(r() * ids.length)] as string;
  const choice = Math.floor(r() * 9);
  if (ids.length === 0 || choice === 0) {
    counter.n++;
    return {
      type: "addShape",
      shape: randomShape(r, `r${counter.n}`, mats),
      ...(r() < 0.5 ? { index: Math.floor(r() * (ids.length + 1)) } : {}),
    };
  }
  switch (choice) {
    case 1:
      return { type: "deleteShape", id: pickId() };
    case 2:
      return { type: "transformShape", id: pickId(), transform: { x: 0.2 * r(), rotation: r() } };
    case 3: {
      const s = randomShape(r, "tmp", mats);
      return {
        type: "updateShape",
        id: pickId(),
        changes: {
          geometry: s.geometry,
          role: s.role,
          name: `neu ${r().toFixed(3)}`,
          initialTemperature: r() < 0.5 ? null : 300,
        },
      };
    }
    case 4:
      return { type: "reorderShape", id: pickId(), index: Math.floor(r() * ids.length) };
    case 5:
      return {
        type: "updateScene",
        changes: {
          initialTemperature: 280 + 20 * r(),
          boundary: { south: { type: "robin", h: 5 * r(), Tinf: 290 } },
          ...(r() < 0.3 ? { grid: { nx: 10 + Math.floor(50 * r()), ny: 10 } } : {}),
        },
      };
    case 6:
      return {
        type: "setMaterial",
        id: r() < 0.5 ? `m${counter.n++}` : "pvc",
        material: { name: "Neu", k: 1 + r(), rho: 1000, cp: 500, phase: "solid" },
      };
    case 7:
      return {
        type: "batch",
        commands: [
          { type: "transformShape", id: pickId(), transform: { y: 0.1 * r() } },
          { type: "updateShape", id: pickId(), changes: { material: mats[0] as string } },
        ],
      };
    default:
      return {
        type: "updateShape",
        id: pickId(),
        changes: { material: mats[Math.floor(r() * mats.length)] as string },
      };
  }
}

export { deepCopy };
