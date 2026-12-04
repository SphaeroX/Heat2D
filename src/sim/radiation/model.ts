// Flächenstrahlung (Task_16): Szene → Flächenstücke (analytische Konturen, Randstücke, Außenflächen) mit
// Zellgewichten, Sichtfaktoren und je Bild die linearisierten Zellquellen Q_c(T) = A_c (T_c,lin − T) + B_c
// für die Wärmeleitung. Aufarbeitung: docs/research/Task_16-flaechenstrahlung.md, 3.4 und 5. Kein DOM.

import { materialEmissivity } from "../../core/materials/library";
import { expandScene } from "../../core/scene/container";
import { localToWorld, polygonSignedArea } from "../../core/scene/geometry";
import { flattenPath } from "../../core/scene/path";
import {
  type Material,
  type RadiationBoundary,
  type SceneDocument,
  type Shape,
  SIDES,
  type Side,
} from "../../core/scene/types";
import { pathTolerance } from "../raster/shapes";
import {
  castRays,
  type Domain,
  irradiation,
  type PatchGeom,
  SIGMA,
  solveRadiosity,
  type ViewFactorMatrix,
  viewFactors,
} from "./view-factors";

export type PatchKind = "surface" | "environment" | "reflective";

export interface RadPatch extends PatchGeom {
  kind: PatchKind;
  /** Materialschlüssel der undurchsichtigen (festen) Seite; "" bei Randstücken (Task_17: solare Werte) */
  material: string;
  /** Emissionsgrad (Umgebung 1, reflektierend 0) */
  eps: number;
  /** feste Temperatur der Umgebungsstücke, K (sonst NaN) */
  tFixed: number;
  /** Zellen der undurchsichtigen Seite und Gewichte (Summe 1); leer bei Randstücken */
  cells: Int32Array;
  weights: Float64Array;
  /** Form der undurchsichtigen Seite (Index in der expandierten Szene, −1 Hintergrund; Task_40); fehlt bei Randstücken */
  owner?: number;
}

/** Randfläche einer undurchsichtigen Randzelle an einer Seite „Umgebung“: q = ε σ (T⁴ − T_sur⁴). */
export interface RadExterior {
  side: Side;
  cell: number;
  length: number;
  eps: number;
  tSur: number;
}

export interface RadiationOptions {
  /** größte Länge eines Flächenstücks, m */
  patchLength: number;
}

interface Outline {
  /** geschlossene Schleifen (Pfad: mehrere, gerade-ungerade), Gebietskoordinaten; Umlaufsinn ohne Bedeutung */
  loops: [number, number][][];
  shape: Shape;
}

/** Strahlungsparameter je Genauigkeitsmodus (Aufarbeitung 3.4, 7). */
export const RADIATION_MODES = {
  interactive: { patchCells: 4, rays: 128, sweeps: 8 },
  accurate: { patchCells: 2, rays: 512, sweeps: 32 },
} as const;

function ellipsePerimeter(a: number, b: number): number {
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

/**
 * Kontur als Polygon; Ellipsen mit Kanten ≤ ¼ Stücklänge, mindestens 64; Pfade mit derselben flächentreuen
 * Zerlegung wie die Rasterung (`pathDelta`), eine Schleife je Kontur.
 */
function outline(s: Shape, patchLength: number, pathDelta: number): Outline {
  const g = s.geometry;
  if (g.kind === "path") {
    const loops = flattenPath(g, pathDelta).map((l) =>
      Array.from({ length: l.length / 2 }, (_, i) =>
        localToWorld(s.transform, [l[2 * i] as number, l[2 * i + 1] as number]),
      ),
    );
    return { loops, shape: s };
  }
  let local: [number, number][];
  if (g.kind === "rect") {
    const w = g.width / 2;
    const h = g.height / 2;
    local = [
      [-w, -h],
      [w, -h],
      [w, h],
      [-w, h],
    ];
  } else if (g.kind === "ellipse") {
    const a = g.width / 2;
    const b = g.height / 2;
    const n = Math.max(64, Math.ceil(ellipsePerimeter(a, b) / (patchLength / 4)));
    local = Array.from({ length: n }, (_, k) => {
      const t = (2 * Math.PI * k) / n;
      return [a * Math.cos(t), b * Math.sin(t)] as [number, number];
    });
  } else {
    local = g.points.map((p) => [p[0], p[1]] as [number, number]);
    if (polygonSignedArea(local) < 0) local.reverse();
  }
  return { loops: [local.map((p) => localToWorld(s.transform, p))], shape: s };
}

/** Parität über alle Schleifen (gerade-ungerade) */
function inOutline(o: Outline, x: number, y: number): boolean {
  let inside = false;
  for (const pts of o.loops) {
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i] as [number, number];
      const [xj, yj] = pts[j] as [number, number];
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}

/** Liang-Barsky: Strecke auf [0, W] × [0, H] beschneiden (null = ganz außerhalb). */
function clip(
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  W: number,
  H: number,
): [number, number, number, number] | null {
  let t0 = 0;
  let t1 = 1;
  const dx = x1 - x0;
  const dy = y1 - y0;
  const tests: [number, number][] = [
    [-dx, x0],
    [dx, W - x0],
    [-dy, y0],
    [dy, H - y0],
  ];
  for (const [p, q] of tests) {
    if (p === 0) {
      if (q < 0) return null;
    } else {
      const r = q / p;
      if (p < 0) t0 = Math.max(t0, r);
      else t1 = Math.min(t1, r);
    }
  }
  if (t1 - t0 <= 1e-12) return null;
  return [x0 + t0 * dx, y0 + t0 * dy, x0 + t1 * dx, y0 + t1 * dy];
}

function envTemperature(doc: SceneDocument, b: RadiationBoundary): number {
  return b.type === "environment" ? (b.temperature ?? doc.initialTemperature) : Number.NaN;
}

export interface MaterialSample {
  /** Material (null außerhalb des Gebiets: undurchsichtig, ohne Besitzer) */
  m: Material | null;
  key: string;
  /** Index der obersten Form, −1 Hintergrund, −2 außerhalb */
  owner: number;
}

/**
 * Material und oberste Form an (x, y) aus den analytischen Konturen (Ellipsen als dasselbe Polygon wie die
 * Flächenstücke, Stücklänge `patchLength`).
 */
export function sceneSampler(
  doc: SceneDocument,
  patchLength: number,
): (x: number, y: number) => MaterialSample {
  doc = expandScene(doc);
  const W = doc.domain.width;
  const H = doc.domain.height;
  const pd = pathTolerance(doc);
  const outlines = doc.shapes.map((s) => outline(s, patchLength, pd));
  const bg = doc.materials[doc.background.material] as Material;
  return (x, y) => {
    if (x < 0 || y < 0 || x > W || y > H) return { m: null, key: "", owner: -2 };
    for (let s = outlines.length - 1; s >= 0; s--) {
      const o = outlines[s] as Outline;
      if (inOutline(o, x, y))
        return { m: doc.materials[o.shape.material] ?? null, key: o.shape.material, owner: s };
    }
    return { m: bg, key: doc.background.material, owner: -1 };
  };
}

/** Flächenstücke und Außenflächen der Szene (ohne Sichtfaktoren). */
export function buildPatches(
  doc: SceneDocument,
  opts: RadiationOptions,
): { patches: RadPatch[]; exterior: RadExterior[] } {
  doc = expandScene(doc);
  const settings = doc.radiation;
  if (!settings) return { patches: [], exterior: [] };
  const W = doc.domain.width;
  const H = doc.domain.height;
  const { nx, ny } = doc.grid;
  const dx = W / nx;
  const dy = H / ny;
  const hmin = Math.min(dx, dy);
  const delta = 0.25 * hmin;
  const lp = opts.patchLength;
  const outlines = doc.shapes.map((s) => outline(s, lp, pathTolerance(doc)));
  const at = sceneSampler(doc, lp);
  const emissivity = (r: { m: Material | null; key: string }) => materialEmissivity(r.key, r.m as Material);
  const clear = (m: Material | null) => m !== null && m.phase === "fluid";
  const cellOf = (x: number, y: number) => {
    const i = Math.min(nx - 1, Math.max(0, Math.floor(x / dx)));
    const j = Math.min(ny - 1, Math.max(0, Math.floor(y / dy)));
    return j * nx + i;
  };
  const weightsAlong = (x0: number, y0: number, x1: number, y1: number, ox: number, oy: number) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const m = Math.max(2, Math.ceil(len / (0.5 * hmin)));
    const acc = new Map<number, number>();
    for (let k = 0; k < m; k++) {
      const t = (k + 0.5) / m;
      const c = cellOf(x0 + t * (x1 - x0) + ox, y0 + t * (y1 - y0) + oy);
      acc.set(c, (acc.get(c) ?? 0) + 1 / m);
    }
    const cells = Int32Array.from(acc.keys());
    cells.sort();
    return { cells, weights: Float64Array.from(cells, (c) => acc.get(c) as number) };
  };

  const patches: RadPatch[] = [];
  outlines.forEach((o, s) => {
    for (const pts of o.loops) {
      const n = pts.length;
      for (let e = 0; e < n; e++) {
        const a = pts[e] as [number, number];
        const b = pts[(e + 1) % n] as [number, number];
        const c = clip(a[0], a[1], b[0], b[1], W, H);
        if (!c) continue;
        const [x0, y0, x1, y1] = c;
        const elen = Math.hypot(x1 - x0, y1 - y0);
        // äußere Normale der Kante (Umlauf gegen den Uhrzeigersinn)
        const nxo = (b[1] - a[1]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
        const nyo = -(b[0] - a[0]) / Math.hypot(b[0] - a[0], b[1] - a[1]);
        const pieces = Math.max(1, Math.ceil(elen / lp - 1e-9));
        for (let k = 0; k < pieces; k++) {
          const px0 = x0 + ((x1 - x0) * k) / pieces;
          const py0 = y0 + ((y1 - y0) * k) / pieces;
          const px1 = x0 + ((x1 - x0) * (k + 1)) / pieces;
          const py1 = y0 + ((y1 - y0) * (k + 1)) / pieces;
          const mx = (px0 + px1) / 2;
          const my = (py0 + py1) / 2;
          const inner = at(mx - nxo * delta, my - nyo * delta);
          const outer = at(mx + nxo * delta, my + nyo * delta);
          if (clear(inner.m) === clear(outer.m)) continue;
          if (inner.owner !== s && outer.owner !== s) continue;
          const outward = clear(outer.m);
          const nX = outward ? nxo : -nxo;
          const nY = outward ? nyo : -nyo;
          const solid = outward ? inner : outer;
          const w = weightsAlong(px0, py0, px1, py1, -nX * 0.5 * hmin, -nY * 0.5 * hmin);
          patches.push({
            x0: px0,
            y0: py0,
            x1: px1,
            y1: py1,
            nx: nX,
            ny: nY,
            length: Math.hypot(px1 - px0, py1 - py0),
            side: null,
            kind: "surface",
            material: solid.key,
            eps: emissivity(solid),
            tFixed: Number.NaN,
            cells: w.cells,
            weights: w.weights,
            owner: solid.owner,
          });
        }
      }
    }
  });

  // Randstücke und Außenflächen je Seite
  const exterior: RadExterior[] = [];
  const empty = new Int32Array(0);
  const none = new Float64Array(0);
  for (const side of SIDES) {
    const b = settings.boundary[side];
    const vertical = side === "west" || side === "east";
    const count = vertical ? ny : nx;
    const h = vertical ? dy : dx;
    const tSur = envTemperature(doc, b);
    const centre = (k: number): [number, number] => {
      if (side === "west") return [0.5 * dx, (k + 0.5) * dy];
      if (side === "east") return [W - 0.5 * dx, (k + 0.5) * dy];
      if (side === "south") return [(k + 0.5) * dx, 0.5 * dy];
      return [(k + 0.5) * dx, H - 0.5 * dy];
    };
    const cellIndex = (k: number) =>
      side === "west" ? k * nx : side === "east" ? k * nx + nx - 1 : side === "south" ? k : (ny - 1) * nx + k;
    const per = Math.max(1, Math.round(lp / h));
    const [inx, iny] =
      side === "west" ? [1, 0] : side === "east" ? [-1, 0] : side === "south" ? [0, 1] : [0, -1];
    const point = (s: number): [number, number] =>
      side === "west" ? [0, s] : side === "east" ? [W, s] : side === "south" ? [s, 0] : [s, H];
    let k = 0;
    while (k < count) {
      const [cx, cy] = centre(k);
      const here = at(cx, cy);
      const m = here.m;
      if (!clear(m)) {
        if (b.type === "environment" && m) {
          exterior.push({ side, cell: cellIndex(k), length: h, eps: emissivity(here), tSur });
        }
        k++;
        continue;
      }
      let end = k;
      while (end < count && clear(at(...centre(end)).m)) end++;
      for (let s0 = k; s0 < end; s0 += per) {
        const s1 = Math.min(end, s0 + per);
        const [x0, y0] = point(s0 * h);
        const [x1, y1] = point(s1 * h);
        patches.push({
          x0,
          y0,
          x1,
          y1,
          nx: inx,
          ny: iny,
          length: (s1 - s0) * h,
          side,
          kind: b.type === "environment" ? "environment" : "reflective",
          eps: b.type === "environment" ? 1 : 0,
          tFixed: tSur,
          material: "",
          cells: empty,
          weights: none,
        });
      }
      k = end;
    }
  }
  return { patches, exterior };
}

/** Vollständiges Strahlungsmodell einer Szene: Stücke, Außenflächen, Sichtfaktoren. */
export interface RadiationModel {
  nx: number;
  ny: number;
  dx: number;
  dy: number;
  domain: Domain;
  patches: RadPatch[];
  exterior: RadExterior[];
  vf: ViewFactorMatrix;
  rays: number;
}

export function buildRadiationModel(
  doc: SceneDocument,
  opts: { patchCells: number; rays: number; hits?: Int32Array },
): RadiationModel | null {
  if (!doc.radiation) return null;
  const { nx, ny } = doc.grid;
  const dx = doc.domain.width / nx;
  const dy = doc.domain.height / ny;
  const { patches, exterior } = buildPatches(doc, { patchLength: opts.patchCells * Math.max(dx, dy) });
  const domain = { width: doc.domain.width, height: doc.domain.height };
  const hits = opts.hits ?? castRays(patches, domain, opts.rays);
  return {
    nx,
    ny,
    dx,
    dy,
    domain,
    patches,
    exterior,
    vf: viewFactors(patches, hits, opts.rays),
    rays: opts.rays,
  };
}

/** Temperaturen der Stücke (Zellmittel bzw. feste Umgebungstemperatur; reflektierend: 0). */
export function patchTemperatures(model: RadiationModel, T: ArrayLike<number>): Float64Array {
  return Float64Array.from(model.patches, (p) => {
    if (p.kind !== "surface") return Number.isNaN(p.tFixed) ? 0 : p.tFixed;
    let t = 0;
    p.cells.forEach((c, k) => {
      t += (p.weights[k] as number) * (T[c] as number);
    });
    return t;
  });
}

/** Linearisierte Zellquellen (dicht, nx·ny): Q_c(T) = A (Tlin − T) + B in W/m. */
export interface RadiationSources {
  A: Float64Array;
  Tlin: Float64Array;
  B: Float64Array;
  /** Radiosität (Startwert des nächsten Bilds) */
  J: Float64Array;
}

/**
 * Zellquellen aus dem Temperaturfeld T (K): Radiosität (warm gestartet mit `J0`), B aus q = J − H
 * (konservativ), A aus der Linearisierung der Eigenemission (Aufarbeitung 5).
 */
export function radiationSources(
  model: RadiationModel,
  T: ArrayLike<number>,
  opts: { J0?: Float64Array; sweeps?: number; tol?: number } = {},
): RadiationSources {
  const n = model.nx * model.ny;
  const Tp = patchTemperatures(model, T);
  const eps = Float64Array.from(model.patches, (p) => p.eps);
  const J = solveRadiosity(model.vf, eps, Tp, {
    ...(opts.J0 ? { J0: opts.J0 } : {}),
    maxIterations: opts.sweeps ?? 5000,
    tol: opts.tol ?? (opts.sweeps ? 0 : 1e-10),
  });
  const H = irradiation(model.vf, J);
  const A = new Float64Array(n);
  const B = new Float64Array(n);
  const Tlin = Float64Array.from({ length: n }, (_, c) => T[c] as number);
  model.patches.forEach((p, i) => {
    if (p.kind !== "surface") return;
    const t = Tp[i] as number;
    const a = p.eps * 4 * SIGMA * t * t * t * p.length;
    const b = -((J[i] as number) - (H[i] as number)) * p.length;
    p.cells.forEach((c, k) => {
      const w = p.weights[k] as number;
      A[c] = (A[c] as number) + w * a;
      B[c] = (B[c] as number) + w * b;
    });
  });
  for (const e of model.exterior) {
    const t = T[e.cell] as number;
    A[e.cell] = (A[e.cell] as number) + e.eps * 4 * SIGMA * t * t * t * e.length;
    B[e.cell] = (B[e.cell] as number) - e.eps * SIGMA * (t ** 4 - e.tSur ** 4) * e.length;
  }
  return { A, Tlin, B, J };
}

/**
 * Größte simulierte Zeit je Bild, bei der die um ein Bild verzögerte Einstrahlung stabil bleibt:
 * ½ · min C_c / A_c mit C_c = ρc_p Δx Δy (Aufarbeitung 5). ∞ ohne Strahlungszellen.
 */
export function radiationFrameDtLimit(
  model: RadiationModel,
  A: ArrayLike<number>,
  rhoCp: ArrayLike<number>,
): number {
  let lim = Number.POSITIVE_INFINITY;
  for (let c = 0; c < A.length; c++) {
    const a = A[c] as number;
    if (a > 0) lim = Math.min(lim, (0.5 * (rhoCp[c] as number) * model.dx * model.dy) / a);
  }
  return lim;
}

/**
 * Bildgrenze für eine Abschätzung bei gleichförmiger Temperatur `T` (K): wie `radiationFrameDtLimit`, mit
 * A_c(T) aus allen Stücken und Außenflächen (die Laufzeit kennt das GPU-Feld nicht; `T` = höchste zu
 * erwartende Temperatur ist konservativ, weil A ∝ T³).
 */
export function radiationDtLimitAt(model: RadiationModel, rhoCp: ArrayLike<number>, T: number): number {
  const A = new Float64Array(model.nx * model.ny);
  const a4 = 4 * SIGMA * T * T * T;
  for (const p of model.patches) {
    if (p.kind !== "surface") continue;
    p.cells.forEach((c, k) => {
      A[c] = (A[c] as number) + (p.weights[k] as number) * p.eps * a4 * p.length;
    });
  }
  for (const e of model.exterior) A[e.cell] = (A[e.cell] as number) + e.eps * a4 * e.length;
  return radiationFrameDtLimit(model, A, rhoCp);
}

/** Höchste Temperatur, die die Szene vorgibt (Anfang, feste Körper, Strahlungsumgebung, Ränder), K. */
export function sceneMaxTemperature(doc: SceneDocument): number {
  doc = expandScene(doc);
  let t = doc.initialTemperature;
  for (const s of doc.shapes) {
    if (s.initialTemperature !== undefined) t = Math.max(t, s.initialTemperature);
    if (s.role.kind === "fixed") t = Math.max(t, s.role.temperature);
  }
  for (const side of SIDES) {
    const b = doc.boundary[side];
    if (b.type === "dirichlet") t = Math.max(t, b.T);
    if (b.type === "robin") t = Math.max(t, b.Tinf);
    const r = doc.radiation?.boundary[side];
    if (r?.type === "environment" && r.temperature !== undefined) t = Math.max(t, r.temperature);
  }
  return t;
}
