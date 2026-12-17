// Partikel einer Szene in einer Laufzeit (Task_38): baut aus dem Dokument das Partikelsystem und die Umgebung
// (Gebiet, Schwerkraft, Fluid, feste Körper als Abstandsfeld, offene Strömungsränder) und führt es mit der
// simulierten Zeit der Wärmerechnung mit. Gemeinsam für GPU-, CPU- und kopflosen Betrieb. Kein DOM.

import { expandScene } from "../../core/scene/container";
import { sceneGravity } from "../../core/scene/gravity";
import {
  DEFAULT_FEEDER_MAX,
  materialRestitution,
  sceneFeeders,
  sceneParticles,
} from "../../core/scene/particles";
import type { SceneDocument, SensorGeometry } from "../../core/scene/types";
import { sceneFluid } from "../flow-scene";
import { type SdfOut, shapeSdf } from "../raster/sdf";
import { compileShapes, S, SHAPE_STRIDE } from "../raster/shapes";
import { velocityAt } from "../sensors/program";
import { type CouplingGrid, cellSampler, ParticleCoupling } from "./coupling";
import {
  DEFAULT_PARTICLE_CP,
  type FeederSpec,
  type ParticleBody,
  type ParticleEnv,
  ParticleSystem,
} from "./engine";

/** Energiestand der Partikelkopplung (Task_39), alles J/m */
export interface ParticleEnergy {
  /** Σ m c_p T / d der Partikel mit Temperatur */
  internal: number;
  /** Austauschwärme ans Feld seit dem Zurücksetzen */
  heat: number;
  /** Stoßwärme ans Feld seit dem Zurücksetzen */
  mech: number;
  /** gesammelt, noch nicht eingespeist */
  pending: number;
}

/** Temperatur, Wärmekapazität, Leitfähigkeit aus dem Dokument (Task_39) */
function thermalOf(p: { temperature?: number; specificHeat?: number; conductivity?: number }) {
  return {
    ...(p.temperature !== undefined ? { T: p.temperature } : {}),
    ...(p.specificHeat !== undefined ? { cp: p.specificHeat } : {}),
    ...(p.conductivity !== undefined ? { k: p.conductivity } : {}),
  };
}

/** Geschwindigkeitsfeld auf dem MAC-Gitter (u: (nx+1)·ny, v: nx·(ny+1)) */
export interface FlowField {
  nx: number;
  ny: number;
  u: ArrayLike<number>;
  v: ArrayLike<number>;
}

/** Werte je Partikel: x, y (m), vx, vy (m/s), d (m), Art (0 frei, 1 vorgegeben) */
export const PARTICLE_STRIDE = 6;

/** Momentaufnahme der Partikel für Darstellung und API */
export interface ParticleView {
  ids: string[];
  /** PARTICLE_STRIDE Werte je Partikel */
  data: Float32Array<ArrayBuffer>;
  /** Temperatur je Partikel, K (NaN = ohne; Task_39); fehlt, wenn kein Partikel eine hat */
  T?: Float64Array<ArrayBuffer>;
  /** Energiestand der Kopplung (Task_39) */
  energy?: ParticleEnergy;
}

/** Hat die Szene Partikel oder Quellen? */
export function hasParticles(doc: SceneDocument): boolean {
  return sceneParticles(doc).length > 0 || sceneFeeders(doc).length > 0;
}

function bodiesOf(doc: SceneDocument): ParticleBody[] {
  return sceneParticles(doc).map((p) => ({
    id: p.id,
    x: p.x,
    y: p.y,
    vx: p.vx ?? 0,
    vy: p.vy ?? 0,
    d: p.diameter,
    rho: p.density,
    e: p.restitution ?? materialRestitution(undefined),
    ...(p.motion ? { motion: { ...p.motion } } : {}),
    ...thermalOf(p),
  }));
}

function feedersOf(doc: SceneDocument): FeederSpec[] {
  return sceneFeeders(doc).map((f) => ({
    id: f.id,
    x: f.x,
    y: f.y,
    width: f.width,
    angle: f.angle,
    rate: f.rate,
    speed: f.speed,
    d: f.diameter,
    rho: f.density,
    e: f.restitution ?? materialRestitution(undefined),
    max: f.max ?? DEFAULT_FEEDER_MAX,
    ...thermalOf(f),
  }));
}

/**
 * Umgebung der Partikel aus der Szene. Feste Körper sind die Formen aus festem Material (bzw. ruhendem Fluid
 * mit Strömung nicht); ein fester Hintergrund ist kein Hindernis. Fluid: das Fluid der Szene (ohne Viskosität
 * bzw. ohne Fluid: ballistisch).
 */
export function particleEnv(doc: SceneDocument, flow?: FlowField | null): ParticleEnv {
  const ex = expandScene(doc);
  let fluid: ParticleEnv["fluid"] = null;
  try {
    const f = sceneFluid(ex);
    fluid = { rho: f.rho, mu: f.mu, k: f.k, cp: f.cp };
  } catch {
    fluid = null;
  }
  const rs = compileShapes(ex);
  const solid: number[] = [];
  const eOf: number[] = [];
  ex.shapes.forEach((sh, i) => {
    const m = ex.materials[sh.material];
    if (m?.phase === "fluid") return;
    solid.push(i);
    eOf.push(materialRestitution(m));
  });
  const tmp: SdfOut = { d: 0, nx: 0, ny: 0 };
  const shapes = rs.shapes;
  const env: ParticleEnv = {
    width: doc.domain.width,
    height: doc.domain.height,
    gravity: sceneGravity(doc),
    fluid,
    collisions: doc.particleCollisions !== false,
  };
  if (solid.length > 0) {
    env.obstacle = (x, y, out) => {
      out.d = Number.POSITIVE_INFINITY;
      let e = 1;
      for (let k = 0; k < solid.length; k++) {
        const i = solid[k] as number;
        const o = i * SHAPE_STRIDE;
        // Umgebungsbox mit Rand: weit entfernte Körper überspringen
        const m = 0.05 * Math.max(doc.domain.width, doc.domain.height);
        if (
          x < (shapes[o + S.BX0] as number) - m ||
          x > (shapes[o + S.BX1] as number) + m ||
          y < (shapes[o + S.BY0] as number) - m ||
          y > (shapes[o + S.BY1] as number) + m
        )
          continue;
        shapeSdf(shapes, i, rs.vertices, x, y, tmp);
        if (tmp.d < out.d) {
          out.d = tmp.d;
          out.nx = tmp.nx;
          out.ny = tmp.ny;
          e = eOf[k] as number;
        }
      }
      return e;
    };
  }
  const fb = doc.flow?.boundary;
  if (fb) {
    const open = (s: "west" | "east" | "south" | "north") =>
      fb[s].type === "inlet" || fb[s].type === "outlet";
    env.open = { west: open("west"), east: open("east"), south: open("south"), north: open("north") };
  }
  if (flow && flow.nx > 0 && flow.ny > 0) {
    const { nx, ny, u, v } = flow;
    const sx = nx / doc.domain.width;
    const sy = ny / doc.domain.height;
    env.velocity = (x, y, out) => {
      const [a, b] = velocityAt(nx, ny, u, v, x * sx, y * sy);
      out[0] = a;
      out[1] = b;
    };
  }
  return env;
}

/** Schlüssel der Teile der Szene, die das Partikelsystem neu aufbauen (Partikel, Quellen) */
function systemKey(doc: SceneDocument): string {
  return JSON.stringify([doc.particles ?? null, doc.particleFeeders ?? null]);
}

const massOf = (p: ParticleBody) => (p.rho * Math.PI * p.d ** 3) / 6;

export class ParticleRunner {
  private system: ParticleSystem | null = null;
  private key = "";
  private env: ParticleEnv | null = null;
  private doc: SceneDocument | null = null;
  private flow: FlowField | null = null;
  private sampler: ((x: number, y: number, grad?: [number, number]) => number) | null = null;
  private coupling: ParticleCoupling | null = null;

  /** Szene übernehmen: neue Partikel/Quellen bauen das System neu auf (t = 0), sonst nur die Umgebung. */
  setScene(doc: SceneDocument): void {
    this.doc = doc;
    const key = systemKey(doc);
    if (!hasParticles(doc)) {
      this.system = null;
      this.key = key;
      this.env = null;
      return;
    }
    if (key !== this.key || !this.system) {
      this.system = new ParticleSystem(bodiesOf(doc), feedersOf(doc));
      this.key = key;
    }
    this.env = null;
  }

  /** Geschwindigkeitsfeld der Strömung (letzter gelesener Stand; null = Fluid ruht) */
  setFlow(f: FlowField | null): void {
    this.flow = f;
    this.env = null;
  }

  get active(): boolean {
    return !!this.system;
  }

  /** Rückwirkung ins Feld eingeschaltet (Task_39: `particleCoupling`) */
  get coupled(): boolean {
    return !!this.system && this.doc?.particleCoupling === true;
  }

  /**
   * Temperaturfeld (Zellwerte + offset = K) für Wärmeübergang und Thermophorese (Task_39); legt bei neuem
   * Gitter die Kopplung neu an.
   */
  setField(grid: CouplingGrid, T: ArrayLike<number>, offset = 0): void {
    this.sampler = cellSampler(grid, T, offset);
    const c = this.coupling?.grid;
    if (!c || c.nx !== grid.nx || c.ny !== grid.ny || c.dx !== grid.dx || c.dy !== grid.dy)
      this.coupling = new ParticleCoupling({ ...grid });
  }

  /** Kopplung (gesammelte Wärme und Impulse); null ohne Rückwirkung */
  get sink(): ParticleCoupling | null {
    return this.coupled ? this.coupling : null;
  }

  /** Energiestand (Task_39); null ohne Partikel */
  energy(): ParticleEnergy | null {
    const s = this.system;
    if (!s) return null;
    let internal = 0;
    for (const p of s.bodies)
      if (p.T !== undefined) internal += (massOf(p) * (p.cp ?? DEFAULT_PARTICLE_CP) * p.T) / p.d;
    const c = this.coupled ? this.coupling : null;
    return {
      internal,
      heat: c?.heatTotal ?? 0,
      mech: c?.mechTotal ?? 0,
      pending: c?.pending() ?? 0,
    };
  }

  get time(): number {
    return this.system?.time ?? 0;
  }

  reset(): void {
    this.system?.reset();
    this.coupling?.clear();
  }

  /** bis zur simulierten Zeit t rechnen; t = 0 setzt auf den Anfangszustand zurück */
  advanceTo(t: number): void {
    const s = this.system;
    const doc = this.doc;
    if (!s || !doc) return;
    if (t < s.time - 1e-12) {
      // Zurücksetzen: Anfangszustand; Spulen im Verlauf (Task_26): Partikel bleiben, wo sie sind
      if (t <= 1e-12) {
        s.reset();
        this.coupling?.clear();
        return;
      }
      s.time = t;
      return;
    }
    const dt = t - s.time;
    if (!(dt > 0)) return;
    this.env ??= particleEnv(doc, this.flow);
    const e = this.env;
    if (this.sampler) e.temperature = this.sampler;
    else delete e.temperature;
    const sink = this.sink;
    if (sink) {
      e.sink = sink;
      e.cell = { dx: sink.grid.dx, dy: sink.grid.dy };
    } else {
      delete e.sink;
      delete e.cell;
    }
    s.step(dt, e);
  }

  /** Momentaufnahme (IDs und je Partikel x, y, vx, vy, d, Art); null ohne Partikel */
  view(): ParticleView | null {
    const s = this.system;
    if (!s) return null;
    const data = new Float32Array(PARTICLE_STRIDE * s.bodies.length);
    // je Bild aufgerufen (Task_67): ohne Zwischenfelder je Partikel
    for (let k = 0, o = 0; k < s.bodies.length; k++, o += PARTICLE_STRIDE) {
      const p = s.bodies[k] as ParticleBody;
      data[o] = p.x;
      data[o + 1] = p.y;
      data[o + 2] = p.vx;
      data[o + 3] = p.vy;
      data[o + 4] = p.d;
      data[o + 5] = p.motion ? 1 : 0;
    }
    const view: ParticleView = { ids: s.bodies.map((p) => p.id), data };
    if (s.bodies.some((p) => p.T !== undefined)) {
      view.T = Float64Array.from(s.bodies, (p) => p.T ?? Number.NaN);
      const e = this.energy();
      if (e) view.energy = e;
    }
    return view;
  }

  /** Zustand eines Partikels (für API und Sensoren) */
  body(id: string): ParticleBody | undefined {
    return this.system?.bodies.find((p) => p.id === id);
  }

  bodies(): readonly ParticleBody[] {
    return this.system?.bodies ?? [];
  }

  /** Sensoren an Partikeln (Task_38): Ort des Partikels statt x/y (fehlt es, bleibt x/y). */
  attachSensors<T extends SensorGeometry>(specs: readonly T[]): T[] {
    return specs.map((s) => {
      if ((s.kind !== "thermometer" && s.kind !== "anemometer") || !s.particle) return s;
      const p = this.body(s.particle);
      return p ? { ...s, x: p.x, y: p.y } : s;
    });
  }
}
