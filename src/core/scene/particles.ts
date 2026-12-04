// Hilfen zu Partikeln und Partikelquellen im Szenendokument (Task_38). Kern, ohne DOM.

import { sceneAnnotations } from "./annotations";
import { sceneSensors } from "./sensors";
import type { Material, Particle, ParticleFeeder, SceneDocument } from "./types";

/** Stoßzahl für Materialien und Partikel ohne Angabe */
export const DEFAULT_RESTITUTION = 0.8;
/** Höchstzahl je Quelle ohne Angabe */
export const DEFAULT_FEEDER_MAX = 500;
/** Standardpartikel: 2 mm, 1000 kg/m³ */
export const DEFAULT_PARTICLE = { diameter: 0.002, density: 1000 } as const;

const NO_PARTICLES: readonly Particle[] = Object.freeze([]);
const NO_FEEDERS: readonly ParticleFeeder[] = Object.freeze([]);

export function sceneParticles(doc: Pick<SceneDocument, "particles">): readonly Particle[] {
  return doc.particles ?? NO_PARTICLES;
}

export function sceneFeeders(doc: Pick<SceneDocument, "particleFeeders">): readonly ParticleFeeder[] {
  return doc.particleFeeders ?? NO_FEEDERS;
}

export function materialRestitution(m: Material | undefined): number {
  return m?.restitution ?? DEFAULT_RESTITUTION;
}

/** alle IDs des gemeinsamen ID-Raums (Formen, Sensoren, Feldobjekte, Partikel, Quellen) */
export function usedIds(doc: SceneDocument): Set<string> {
  return new Set([
    ...doc.shapes.map((s) => s.id),
    ...sceneSensors(doc).map((s) => s.id),
    ...sceneAnnotations(doc).map((a) => a.id),
    ...sceneParticles(doc).map((p) => p.id),
    ...sceneFeeders(doc).map((f) => f.id),
    ...(doc.sunShades ?? []).map((s) => s.id),
  ]);
}

/** Kleinste freie ID: P1, P2, … für Partikel, F1, F2, … für Quellen. */
export function nextParticleId(doc: SceneDocument, kind: "particle" | "feeder"): string {
  const used = usedIds(doc);
  const pre = kind === "particle" ? "P" : "F";
  let n = 1;
  while (used.has(`${pre}${n}`)) n++;
  return `${pre}${n}`;
}

/** Standarddurchmesser für neue Partikel: 1/40 der kürzeren Gebietsseite (sichtbar), auf 2 Stellen gerundet */
export function defaultDiameter(doc: SceneDocument): number {
  const d = Math.min(doc.domain.width, doc.domain.height) / 40;
  return Number(d.toPrecision(2));
}

/** neues Partikel an (x, y) mit Standardwerten (Bedienoberfläche) */
export function newParticle(doc: SceneDocument, x: number, y: number): Particle {
  const id = nextParticleId(doc, "particle");
  return { id, name: id, x, y, diameter: defaultDiameter(doc), density: DEFAULT_PARTICLE.density };
}

/** neue Quelle an (x, y): nach unten, ⅕ der kürzeren Gebietsseite breit, 10 Partikel je s */
export function newFeeder(doc: SceneDocument, x: number, y: number): ParticleFeeder {
  const id = nextParticleId(doc, "feeder");
  return {
    id,
    name: id,
    x,
    y,
    width: Math.min(doc.domain.width, doc.domain.height) / 5,
    angle: -Math.PI / 2,
    rate: 10,
    speed: 0,
    diameter: defaultDiameter(doc),
    density: DEFAULT_PARTICLE.density,
  };
}
