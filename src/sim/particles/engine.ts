// Partikelkern f64 (Task_38, Aufarbeitung docs/research/Task_38-partikel-bewegung.md): Kugeln unter
// Schwerkraft, Auftrieb und Widerstand (Schiller-Naumann), exponentieller Integrator je Teilschritt, Stöße gegen
// Gebietsränder, Körper (Abstandsfeld) und untereinander (harte Kugeln), vorgegebene Bewegung, Quellen. Kein DOM.
// Task_39 (docs/research/Task_39-partikel-kopplung.md): Partikeltemperatur (Ranz-Marshall), Thermophorese
// (Talbot et al. 1980), Rückwirkung über eine Senke (Wärme, Widerstandsimpuls, Stoßwärme).

import type { Gravity } from "../../core/scene/types";
import type { SdfOut } from "../raster/sdf";

export type ParticleMotion =
  | { kind: "linear"; vx: number; vy: number }
  | { kind: "rotation"; cx: number; cy: number; omega: number };

/** Zustand eines Partikels (SI): Ort m, Geschwindigkeit m/s, Durchmesser m, Dichte kg/m³, Stoßzahl. */
export interface ParticleBody {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  d: number;
  rho: number;
  e: number;
  /** vorgegebene Bewegung: unendliche Masse, keine Kräfte */
  motion?: ParticleMotion;
  /** Quelle, aus der das Partikel stammt */
  feeder?: string;
  /** Temperatur, K (Task_39); fehlt: thermisch stumm */
  T?: number;
  /** spezifische Wärmekapazität, J/(kg·K) (Task_39; fehlt: DEFAULT_PARTICLE_CP) */
  cp?: number;
  /** Wärmeleitfähigkeit, W/(m·K) (Task_39); fehlt: keine Thermophorese */
  k?: number;
}

/** Standard-Wärmekapazität eines Partikels ohne Angabe (Glas/Quarz), J/(kg·K) */
export const DEFAULT_PARTICLE_CP = 800;

/**
 * Rückwirkung der Partikel (Task_39). Mengen je Partikel (nicht je Tiefe); `d` = Schichtdicke (Durchmesser).
 */
export interface ParticleSink {
  /** Wärme Q (J) vom Partikel an das Fluid am Ort (x, y) */
  heat(x: number, y: number, q: number, d: number): void;
  /** Impuls (N·s) vom Partikel an das Fluid am Ort (x, y) */
  momentum(x: number, y: number, jx: number, jy: number, d: number): void;
  /** Stoßwärme Q (J) am Berührpunkt (x, y); (nx, ny) zeigt in den getroffenen Körper (0, 0: Paarstoß) */
  impact(x: number, y: number, nx: number, ny: number, q: number, d: number): void;
}

/** Quelle: Strecke der Breite `width` um (x, y), Ausströmrichtung `angle` (0 = +x), Rate in 1/s. */
export interface FeederSpec {
  id: string;
  x: number;
  y: number;
  width: number;
  angle: number;
  rate: number;
  speed: number;
  d: number;
  rho: number;
  e: number;
  max: number;
  /** Temperatur, Wärmekapazität, Leitfähigkeit der erzeugten Partikel (Task_39) */
  T?: number;
  cp?: number;
  k?: number;
}

export interface ParticleEnv {
  width: number;
  height: number;
  gravity: Gravity;
  /** strömendes bzw. umgebendes Fluid; null = ballistisch. k, cp für den Wärmeübergang (Task_39) */
  fluid: { rho: number; mu: number; k?: number; cp?: number } | null;
  /** Temperatur des Felds am Ort, K; füllt `grad` (K/m), wenn übergeben (Task_39) */
  temperature?: (x: number, y: number, grad?: [number, number]) => number;
  /** Rückwirkung ins Feld (Task_39); fehlt: Einwegkopplung */
  sink?: ParticleSink;
  /**
   * Zellgröße des Felds (Task_39, mit `sink`): Austausch je Aufruf mit dem Fluidpaket der eigenen Zelle
   * (Masse ρ_f Δx Δy d, Wärmekapazität ρ_f c_f Δx Δy d, geteilt durch die Zahl der Partikel der Zelle) als
   * exaktes Zwei-Körper-Problem – stabil bei beliebigem Kapazitätsverhältnis. Fehlt: Fluid als Reservoir.
   */
  cell?: { dx: number; dy: number };
  /** Fluidgeschwindigkeit am Ort (fehlt: Fluid ruht) */
  velocity?: (x: number, y: number, out: [number, number]) => void;
  /** Abstand zum nächsten festen Körper (out.d, negativ innen; Infinity = keiner), Rückgabe: dessen Stoßzahl */
  obstacle?: (x: number, y: number, out: SdfOut) => number;
  /** Stöße der Partikel untereinander */
  collisions: boolean;
  /** Seiten, über die Partikel das Gebiet verlassen (Strömungsränder) */
  open?: Partial<Record<"west" | "east" | "south" | "north", boolean>>;
}

/** Gesamthöchstzahl der Partikel */
export const MAX_PARTICLES = 5000;
/** Höchstzahl der Teilschritte je Aufruf */
export const MAX_SUBSTEPS = 256;
/** höchstens so viele Zellen hat das dichte Nachbargitter der Stöße (Task_67), sonst Hash */
const PAIR_GRID_MAX = 1 << 22;
const PHI = (1 + Math.sqrt(5)) / 2;
/** Stoßzahl der Gebietsränder */
const WALL_E = 1;

/** Widerstandsfaktor f(Re) = C_D·Re/24: Schiller-Naumann bis Re = 1000, darüber Newton-Bereich (C_D = 0,44). */
export function schillerNaumann(re: number): number {
  if (re <= 1000) return 1 + 0.15 * re ** 0.687;
  return (0.44 * re) / 24;
}

/** Talbot et al. (1980): Thermophorese-Koeffizient K_th(Kn, k_f/k_p) */
export function talbotCoefficient(kn: number, kRatio: number): number {
  const Cs = 1.17;
  const Ct = 2.18;
  const Cm = 1.14;
  const A = 1.2;
  const B = 0.41;
  const C = 0.88;
  return (
    (2 * Cs * (kRatio + Ct * kn) * (1 + kn * (A + B * Math.exp(-C / kn)))) /
    ((1 + 3 * Cm * kn) * (1 + 2 * kRatio + 2 * Ct * kn))
  );
}

/** mittlere Molekülgeschwindigkeit der Luft bei 296 K, m/s (freie Weglänge, Aufarbeitung Task_39, 5) */
const MEAN_SPEED = 467;

/** freie Weglänge λ = μ/(0,499 ρ c̄), m */
export function freePath(f: { rho: number; mu: number }): number {
  return f.mu / (0.499 * f.rho * MEAN_SPEED);
}

/** Ranz-Marshall: Nu = 2 + 0,6 Re^½ Pr^⅓ */
export function ranzMarshall(re: number, pr: number): number {
  return 2 + 0.6 * Math.sqrt(re) * Math.cbrt(pr);
}

const mass = (p: ParticleBody) => (p.rho * Math.PI * p.d ** 3) / 6;
const invMass = (p: ParticleBody) => (p.motion ? 0 : 1 / mass(p));

/** Geburtsort und Geschwindigkeit des k-ten Partikels (k ≥ 1) einer Quelle. */
export function feederBirth(
  f: FeederSpec,
  k: number,
): { x: number; y: number; vx: number; vy: number; t: number } {
  const s = (((k * PHI) % 1) - 0.5) * f.width;
  const c = Math.cos(f.angle);
  const sn = Math.sin(f.angle);
  // quer zur Richtung (c, sn): (−sn, c)
  return { x: f.x - sn * s, y: f.y + c * s, vx: f.speed * c, vy: f.speed * sn, t: k / f.rate };
}

interface Kinematic {
  x0: number;
  y0: number;
}

/** Fluidpaket eines Partikels innerhalb eines Aufrufs: Masse, Kapazität, aufgenommene Δu, Δv, ΔT */
interface Parcel {
  m: number;
  C: number;
  du: number;
  dv: number;
  dT: number;
}

export class ParticleSystem {
  bodies: ParticleBody[];
  time = 0;
  /** Teilschritte wurden gekürzt (Zeit fehlt) */
  truncated = false;
  private readonly initial: ParticleBody[];
  private readonly feeders: FeederSpec[];
  private readonly born = new Map<string, number>();
  private readonly kin = new WeakMap<ParticleBody, Kinematic>();
  private readonly vel: [number, number] = [0, 0];
  private readonly grad: [number, number] = [0, 0];
  private parcels = new Map<ParticleBody, Parcel>();
  /** Arbeitsfelder des Nachbargitters (Task_67): Zelle je Partikel, Listenkopf je Zelle (Index + 1), Nachfolger */
  private pairCi = new Int32Array(0);
  private pairCj = new Int32Array(0);
  private pairNext = new Int32Array(0);
  private pairHead = new Int32Array(0);
  private readonly sdf: SdfOut = { d: 0, nx: 0, ny: 0 };

  constructor(bodies: ParticleBody[], feeders: FeederSpec[] = []) {
    this.initial = bodies.map((b) => ({ ...b }));
    this.feeders = feeders;
    this.bodies = [];
    this.reset();
  }

  reset(): void {
    this.time = 0;
    this.truncated = false;
    this.born.clear();
    this.bodies = this.initial.map((b) => ({ ...b }));
    for (const b of this.bodies) if (b.motion) this.kin.set(b, { x0: b.x, y0: b.y });
  }

  /** um dt (s) weiterrechnen */
  step(dt: number, env: ParticleEnv): void {
    if (!(dt > 0)) return;
    const n = this.substeps(dt, env);
    const h = dt / n;
    this.makeParcels(env);
    for (let i = 0; i < n; i++) {
      const t1 = this.time + h;
      for (const p of this.bodies) this.advance(p, h, t1, env);
      if (env.collisions) this.pairs(env);
      for (const p of this.bodies) if (!p.motion) this.walls(p, env);
      this.time = t1;
      this.spawn(env);
      this.cull(env);
    }
  }

  /** Fluidpakete je Partikel (Task_39): Zellmasse/-kapazität geteilt durch die Partikel der Zelle */
  private makeParcels(env: ParticleEnv): void {
    this.parcels.clear();
    const c = env.cell;
    const fl = env.fluid;
    if (!c || !env.sink || !fl) return;
    const key = (p: ParticleBody) => `${Math.floor(p.x / c.dx)},${Math.floor(p.y / c.dy)}`;
    const count = new Map<string, number>();
    for (const p of this.bodies) count.set(key(p), (count.get(key(p)) ?? 0) + 1);
    for (const p of this.bodies) {
      const share = (c.dx * c.dy * p.d) / (count.get(key(p)) ?? 1);
      this.parcels.set(p, { m: fl.rho * share, C: fl.rho * (fl.cp ?? 0) * share, du: 0, dv: 0, dT: 0 });
    }
  }

  /** Teilschritte: je Teilschritt höchstens min(d/2) Weg (geschätzt mit |v| + |g|·dt) */
  private substeps(dt: number, env: ParticleEnv): number {
    let vmax = 0;
    let dmin = Number.POSITIVE_INFINITY;
    for (const p of this.bodies) {
      vmax = Math.max(vmax, Math.hypot(p.vx, p.vy), motionSpeed(p));
      dmin = Math.min(dmin, p.d);
    }
    for (const f of this.feeders) {
      vmax = Math.max(vmax, f.speed);
      dmin = Math.min(dmin, f.d);
    }
    if (!Number.isFinite(dmin)) return 1;
    vmax += env.gravity.magnitude * dt;
    const want = Math.ceil((vmax * dt) / (dmin / 2));
    this.truncated = want > MAX_SUBSTEPS;
    return Math.max(1, Math.min(MAX_SUBSTEPS, want));
  }

  private gravity(x: number, y: number, env: ParticleEnv): [number, number] {
    const g = env.gravity;
    if (g.kind === "uniform") {
      if (g.angle === 0) return [0, -g.magnitude];
      return [g.magnitude * Math.sin(g.angle), -g.magnitude * Math.cos(g.angle)];
    }
    const dx = g.x - x;
    const dy = g.y - y;
    const L = Math.hypot(dx, dy);
    return L > 0 ? [(g.magnitude * dx) / L, (g.magnitude * dy) / L] : [0, 0];
  }

  private advance(p: ParticleBody, h: number, t1: number, env: ParticleEnv): void {
    if (p.motion) {
      const k = this.kin.get(p) as Kinematic;
      const m = p.motion;
      if (m.kind === "linear") {
        p.x = k.x0 + m.vx * t1;
        p.y = k.y0 + m.vy * t1;
        p.vx = m.vx;
        p.vy = m.vy;
      } else {
        const R = Math.hypot(k.x0 - m.cx, k.y0 - m.cy);
        const a = Math.atan2(k.y0 - m.cy, k.x0 - m.cx) + m.omega * t1;
        p.x = m.cx + R * Math.cos(a);
        p.y = m.cy + R * Math.sin(a);
        p.vx = -m.omega * R * Math.sin(a);
        p.vy = m.omega * R * Math.cos(a);
      }
      if (p.T !== undefined && env.fluid && env.fluid.mu > 0 && env.temperature) {
        const u = this.vel;
        u[0] = 0;
        u[1] = 0;
        env.velocity?.(p.x, p.y, u);
        const re = (env.fluid.rho * Math.hypot(u[0] - p.vx, u[1] - p.vy) * p.d) / env.fluid.mu;
        this.exchange(p, h, re, env);
      }
      return;
    }
    const [gx0, gy0] = this.gravity(p.x, p.y, env);
    const fl = env.fluid;
    const buoy = fl ? 1 - fl.rho / p.rho : 1;
    const gx = gx0 * buoy;
    const gy = gy0 * buoy;
    if (!fl || !(fl.mu > 0)) {
      p.x += p.vx * h + 0.5 * gx * h * h;
      p.y += p.vy * h + 0.5 * gy * h * h;
      p.vx += gx * h;
      p.vy += gy * h;
      return;
    }
    const u = this.vel;
    u[0] = 0;
    u[1] = 0;
    env.velocity?.(p.x, p.y, u);
    const par = this.parcels.get(p);
    if (par) {
      u[0] += par.du;
      u[1] += par.dv;
    }
    // Thermophorese (Talbot 1980): Driftgeschwindigkeit zur Fluidgeschwindigkeit
    let ux = u[0];
    let uy = u[1];
    if (p.k !== undefined && p.k > 0 && env.temperature && fl.k !== undefined && fl.k > 0) {
      const g = this.grad;
      g[0] = 0;
      g[1] = 0;
      const T = env.temperature(p.x, p.y, g);
      if (T > 0) {
        const K = talbotCoefficient((2 * freePath(fl)) / p.d, fl.k / p.k);
        const c = (-K * (fl.mu / fl.rho)) / T;
        ux += c * g[0];
        uy += c * g[1];
      }
    }
    const re = (fl.rho * Math.hypot(ux - p.vx, uy - p.vy) * p.d) / fl.mu;
    const te = (p.rho * p.d * p.d) / (18 * fl.mu) / schillerNaumann(re);
    const vx0 = p.vx;
    const vy0 = p.vy;
    if (!par) {
      const wx = ux + te * gx;
      const wy = uy + te * gy;
      const E = Math.exp(-h / te);
      const F = te * -Math.expm1(-h / te);
      p.x += wx * h + (p.vx - wx) * F;
      p.y += wy * h + (p.vy - wy) * F;
      p.vx = wx + (p.vx - wx) * E;
      p.vy = wy + (p.vy - wy) * E;
    } else {
      // Zwei Körper (Aufarbeitung Task_39, 3): w = u − v fällt mit (1+μ)/τ auf −gτ/(1+μ), Schwerpunkt mit a·g
      const mu = mass(p) / par.m;
      const a = mu / (1 + mu);
      const b = 1 / (1 + mu);
      const k = (1 + mu) / te;
      const E = Math.exp(-k * h);
      const F = -Math.expm1(-k * h) / k;
      const axis = (uu: number, v: number, g: number): [number, number, number] => {
        const w0 = uu - v;
        const wi = -g * te * b;
        const w1 = wi + (w0 - wi) * E;
        const Iw = wi * h + (w0 - wi) * F;
        const V0 = v + b * w0;
        return [V0 * h + 0.5 * a * g * h * h - b * Iw, V0 + a * g * h - b * w1, w1];
      };
      const [sx, vx1, wx1] = axis(ux, p.vx, gx);
      const [sy, vy1, wy1] = axis(uy, p.vy, gy);
      p.x += sx;
      p.y += sy;
      p.vx = vx1;
      p.vy = vy1;
      // Paket: u₁ = v₁ + w₁ (Drift der Thermophorese ist keine Fluidbewegung)
      par.du += vx1 + wx1 - ux;
      par.dv += vy1 + wy1 - uy;
    }
    if (env.sink) {
      // Widerstandsimpuls: Δv − g'h; das Fluid erhält das Gegenteil
      const m = mass(p);
      env.sink.momentum(p.x, p.y, -m * (p.vx - vx0 - gx * h), -m * (p.vy - vy0 - gy * h), p.d);
    }
    if (p.T !== undefined && env.temperature) this.exchange(p, h, re, env);
  }

  /** Wärmeübergang Kugel – Fluid über h (s) bei Re (Ranz-Marshall, exakt für konstantes T_f) */
  private exchange(p: ParticleBody, h: number, re: number, env: ParticleEnv): void {
    const fl = env.fluid;
    if (!fl || !(fl.k !== undefined && fl.k > 0) || !env.temperature) return;
    const Tp = p.T as number;
    const par = this.parcels.get(p);
    const Tf = env.temperature(p.x, p.y) + (par?.dT ?? 0);
    const pr = fl.cp !== undefined && fl.cp > 0 ? (fl.cp * fl.mu) / fl.k : 0;
    const hA = ((ranzMarshall(re, pr) * fl.k) / p.d) * Math.PI * p.d * p.d;
    const C = mass(p) * (p.cp ?? DEFAULT_PARTICLE_CP);
    // Zwei Körper mit dem Fluidpaket: θ fällt mit hA(1/C + 1/C_f); ohne Paket: Reservoir
    const inv = par && par.C > 0 ? 1 / C + 1 / par.C : 1 / C;
    const th0 = Tf - Tp;
    const th1 = th0 * Math.exp(-hA * inv * h);
    const T1 = Tp + (th0 - th1) / (C * inv);
    p.T = T1;
    const q = C * (Tp - T1);
    if (par && par.C > 0) par.dT += q / par.C;
    env.sink?.heat(p.x, p.y, q, p.d);
  }

  /** Stoßwärme eines Partikels an einem ruhenden Körper bzw. Rand */
  private impactHeat(
    p: ParticleBody,
    vn: number,
    e: number,
    cx: number,
    cy: number,
    nx: number,
    ny: number,
    env: ParticleEnv,
  ): void {
    if (!env.sink) return;
    const q = 0.5 * mass(p) * (1 - e * e) * vn * vn;
    if (q > 0) env.sink.impact(cx, cy, nx, ny, q, p.d);
  }

  /** Ränder und Körper: auf Abstand r schieben, Normalkomponente mit e umkehren */
  private walls(p: ParticleBody, env: ParticleEnv): void {
    const r = p.d / 2;
    const o = env.open ?? {};
    const eW = (p.e + WALL_E) / 2;
    if (!o.west && p.x < r) {
      p.x = r;
      if (p.vx < 0) {
        this.impactHeat(p, p.vx, eW, 0, p.y, -1, 0, env);
        p.vx = -eW * p.vx;
      }
    }
    if (!o.east && p.x > env.width - r) {
      p.x = env.width - r;
      if (p.vx > 0) {
        this.impactHeat(p, p.vx, eW, env.width, p.y, 1, 0, env);
        p.vx = -eW * p.vx;
      }
    }
    if (!o.south && p.y < r) {
      p.y = r;
      if (p.vy < 0) {
        this.impactHeat(p, p.vy, eW, p.x, 0, 0, -1, env);
        p.vy = -eW * p.vy;
      }
    }
    if (!o.north && p.y > env.height - r) {
      p.y = env.height - r;
      if (p.vy > 0) {
        this.impactHeat(p, p.vy, eW, p.x, env.height, 0, 1, env);
        p.vy = -eW * p.vy;
      }
    }
    if (!env.obstacle) return;
    const s = this.sdf;
    // wenige Iterationen für Ecken (zwei Körper)
    for (let it = 0; it < 4; it++) {
      s.d = Number.POSITIVE_INFINITY;
      const eb = env.obstacle(p.x, p.y, s);
      if (!(s.d < r)) return;
      p.x += (r - s.d) * s.nx;
      p.y += (r - s.d) * s.ny;
      const vn = p.vx * s.nx + p.vy * s.ny;
      if (vn < 0) {
        const e = (p.e + eb) / 2;
        this.impactHeat(p, vn, e, p.x - r * s.nx, p.y - r * s.ny, -s.nx, -s.ny, env);
        p.vx -= (1 + e) * vn * s.nx;
        p.vy -= (1 + e) * vn * s.ny;
      }
    }
  }

  /** harte Kugeln über ein Nachbargitter mit Zellgröße d_max */
  private pairs(env: ParticleEnv): void {
    const bs = this.bodies;
    if (bs.length < 2) return;
    let dmax = 0;
    for (const p of bs) dmax = Math.max(dmax, p.d);
    if (!this.densePairs(env, dmax)) this.mapPairs(env, dmax);
  }

  /**
   * Nachbargitter als dichtes Feld mit verketteten Listen (Task_67, Hauptthread: der Textschlüssel-Hash kostete bei
   * 5000 Partikeln über die Hälfte der Skriptzeit). Gleiche Zellen (Lage zu Beginn), gleiche Reihenfolge (Zellen
   * di, dj aufsteigend, darin Partikel aufsteigend, Zelle des Partikels aus seiner aktuellen Lage) wie `mapPairs` →
   * bitgleiche Stöße. @returns false, wenn das Gitter zu groß wäre (dann `mapPairs`)
   */
  private densePairs(env: ParticleEnv, dmax: number): boolean {
    const bs = this.bodies;
    const n = bs.length;
    if (this.pairCi.length < n) {
      this.pairCi = new Int32Array(2 * n);
      this.pairCj = new Int32Array(2 * n);
      this.pairNext = new Int32Array(2 * n);
    }
    const ci = this.pairCi;
    const cj = this.pairCj;
    let i0 = Number.POSITIVE_INFINITY;
    let j0 = Number.POSITIVE_INFINITY;
    let i1 = Number.NEGATIVE_INFINITY;
    let j1 = Number.NEGATIVE_INFINITY;
    for (let a = 0; a < n; a++) {
      const p = bs[a] as ParticleBody;
      const i = Math.floor(p.x / dmax);
      const j = Math.floor(p.y / dmax);
      if (!(Math.abs(i) < 2 ** 30 && Math.abs(j) < 2 ** 30)) return false;
      i0 = Math.min(i0, i);
      j0 = Math.min(j0, j);
      i1 = Math.max(i1, i);
      j1 = Math.max(j1, j);
      ci[a] = i;
      cj[a] = j;
    }
    const w = i1 - i0 + 1;
    const h = j1 - j0 + 1;
    if (w * h > PAIR_GRID_MAX) return false;
    if (this.pairHead.length < w * h)
      this.pairHead = new Int32Array(Math.max(w * h, 2 * this.pairHead.length));
    const head = this.pairHead;
    const next = this.pairNext;
    // Listen aufsteigend: rückwärts vorn einhängen; danach nur die belegten Zellen wieder leeren
    for (let a = n - 1; a >= 0; a--) {
      const c = ((ci[a] as number) - i0) * h + ((cj[a] as number) - j0);
      next[a] = (head[c] as number) - 1;
      head[c] = a + 1;
    }
    for (let a = 0; a < n; a++) {
      const p = bs[a] as ParticleBody;
      const pi = Math.floor(p.x / dmax) - i0;
      const pj = Math.floor(p.y / dmax) - j0;
      for (let di = -1; di <= 1; di++) {
        const i = pi + di;
        if (i < 0 || i >= w) continue;
        for (let dj = -1; dj <= 1; dj++) {
          const j = pj + dj;
          if (j < 0 || j >= h) continue;
          for (let b = (head[i * h + j] as number) - 1; b >= 0; b = next[b] as number)
            if (b > a) this.collide(p, bs[b] as ParticleBody, env);
        }
      }
    }
    for (let a = 0; a < n; a++) head[((ci[a] as number) - i0) * h + ((cj[a] as number) - j0)] = 0;
    return true;
  }

  /** Nachbargitter als Hash mit Textschlüsseln (Rückfall für sehr große Gitter) */
  private mapPairs(env: ParticleEnv, dmax: number): void {
    const bs = this.bodies;
    const cell = new Map<string, number[]>();
    const key = (i: number, j: number) => `${i},${j}`;
    bs.forEach((p, idx) => {
      const k = key(Math.floor(p.x / dmax), Math.floor(p.y / dmax));
      const l = cell.get(k);
      if (l) l.push(idx);
      else cell.set(k, [idx]);
    });
    for (let a = 0; a < bs.length; a++) {
      const p = bs[a] as ParticleBody;
      const ci = Math.floor(p.x / dmax);
      const cj = Math.floor(p.y / dmax);
      for (let di = -1; di <= 1; di++)
        for (let dj = -1; dj <= 1; dj++) {
          const l = cell.get(key(ci + di, cj + dj));
          if (l) for (const b of l) if (b > a) this.collide(p, bs[b] as ParticleBody, env);
        }
    }
  }

  private collide(p: ParticleBody, q: ParticleBody, env: ParticleEnv): void {
    const wp = invMass(p);
    const wq = invMass(q);
    if (wp + wq === 0) return;
    const dx = q.x - p.x;
    const dy = q.y - p.y;
    const dist = Math.hypot(dx, dy);
    const R = (p.d + q.d) / 2;
    if (!(dist < R) || dist === 0) return;
    const nx = dx / dist;
    const ny = dy / dist;
    const vn = (q.vx - p.vx) * nx + (q.vy - p.vy) * ny;
    if (vn < 0) {
      const e = (p.e + q.e) / 2;
      const j = (-(1 + e) * vn) / (wp + wq);
      // Stoßwärme ½ μ (1 − e²) v_n², μ = 1/(w_p + w_q)
      const qh = (0.5 * (1 - e * e) * vn * vn) / (wp + wq);
      if (qh > 0) {
        if (p.T !== undefined && q.T !== undefined) {
          p.T += qh / 2 / (mass(p) * (p.cp ?? DEFAULT_PARTICLE_CP));
          q.T += qh / 2 / (mass(q) * (q.cp ?? DEFAULT_PARTICLE_CP));
        } else env.sink?.impact(p.x + nx * (p.d / 2), p.y + ny * (p.d / 2), 0, 0, qh, Math.min(p.d, q.d));
      }
      p.vx -= j * wp * nx;
      p.vy -= j * wp * ny;
      q.vx += j * wq * nx;
      q.vy += j * wq * ny;
    }
    const over = R - dist;
    p.x -= (over * wp * nx) / (wp + wq);
    p.y -= (over * wp * ny) / (wp + wq);
    q.x += (over * wq * nx) / (wp + wq);
    q.y += (over * wq * ny) / (wp + wq);
  }

  private spawn(env: ParticleEnv): void {
    for (const f of this.feeders) {
      if (!(f.rate > 0)) continue;
      const due = Math.min(Math.floor(f.rate * this.time + 1e-12), f.max);
      let k = this.born.get(f.id) ?? 0;
      while (k < due && this.bodies.length < MAX_PARTICLES) {
        k++;
        const b = feederBirth(f, k);
        const age = Math.max(0, this.time - b.t);
        const p: ParticleBody = {
          id: `${f.id}#${k}`,
          feeder: f.id,
          x: b.x + b.vx * age,
          y: b.y + b.vy * age,
          vx: b.vx,
          vy: b.vy,
          d: f.d,
          rho: f.rho,
          e: f.e,
          ...(f.T !== undefined ? { T: f.T } : {}),
          ...(f.cp !== undefined ? { cp: f.cp } : {}),
          ...(f.k !== undefined ? { k: f.k } : {}),
        };
        this.bodies.push(p);
        this.walls(p, env);
      }
      this.born.set(f.id, k);
    }
  }

  private cull(env: ParticleEnv): void {
    const o = env.open;
    if (!o) return;
    this.bodies = this.bodies.filter(
      (p) =>
        !(
          (o.west && p.x < 0) ||
          (o.east && p.x > env.width) ||
          (o.south && p.y < 0) ||
          (o.north && p.y > env.height)
        ),
    );
  }
}

function motionSpeed(p: ParticleBody): number {
  if (!p.motion) return 0;
  return Math.hypot(p.vx, p.vy);
}
