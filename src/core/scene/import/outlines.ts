// Übernahme-Pipeline (Task_44): quellenneutrale Umrisse (SVG, Task_45 Konturerkennung) → gewöhnliche Pfadformen
// mit Material, Rolle und Anfangstemperatur. Einpassen/Maßstab (y-Spiegelung), Füllregeln normalisieren,
// vereinfachen, Grenzen einhalten, Kennzahlen und Warnungen für die Vorschau, ein Batch-Kommando = ein
// Undo-Schritt. Rein, ohne DOM. Schnittstelle und Schranken: docs/research/Task_44-svg-import.md, Abschnitte 4–8.

import { type FillSet, type NormalizedPart, nodesOf, normalizeFill, strokeOutline } from "../boolean";
import type { Command } from "../commands";
import { nextShapeId, pathFromWorldContours } from "../create";
import { simplifyRdp } from "../fit";
import {
  type Box,
  type Cubic,
  cubicArea,
  cubicPoint,
  cubicVertices,
  isLineSegment,
  MAX_CONTOURS,
  MAX_PATH_NODES,
  type PathGeometry,
  segmentsOf,
  validatePath,
} from "../path";
import type { PathNode, Role, SceneDocument, Shape, Transform } from "../types";
import type { ImportContour, ImportOutline, ImportSource } from "./types";

export type * from "./types";

/** Abbildung Quelle → Gebiet: x′ = a·x + c·y + e, y′ = b·x + d·y + f */
export type Affine = readonly [number, number, number, number, number, number];

export type Placement =
  | { mode: "fit"; margin?: number }
  | { mode: "trueSize" }
  | { mode: "reference"; axis: "width" | "height"; length: number }
  | { mode: "matrix"; m: Affine };

export interface GroupOptions {
  material?: string;
  role?: Role;
  initialTemperature?: number;
  include?: boolean;
}

export interface ImportOptions {
  placement: Placement;
  /** Lage der Hülle: Mitte des Gebiets, auf dem unteren Rand oder Mittelpunkt (m) */
  anchor: "center" | "bottom" | { x: number; y: number };
  /** Vereinfachungstoleranz in m; null = ½ Zellweite, 0 = aus */
  simplify: number | null;
  /** je Gruppe eine mehrteilige Form (true) oder eine Form je Teil */
  merge: boolean;
  /** geschlossene Nur-Strich-Elemente */
  strokeMode: "fill" | "wall" | "skip";
  /** offene Nur-Strich-Elemente */
  openStrokes: "wall" | "skip";
  /** kleinste Teilfläche in m²; null = (¼ Zellweite)² */
  minArea: number | null;
  groups: Record<string, GroupOptions>;
}

export const DEFAULT_IMPORT_OPTIONS: ImportOptions = {
  placement: { mode: "fit", margin: 0.1 },
  anchor: "center",
  simplify: null,
  merge: true,
  strokeMode: "fill",
  openStrokes: "skip",
  minArea: null,
  groups: {},
};

export type ImportWarningCode =
  | "ignored"
  | "outside"
  | "thin"
  | "tooSmall"
  | "split"
  | "simplified"
  | "openStroke"
  | "strokeSkipped"
  | "strokeApprox"
  | "lines"
  | "invalid";

export interface ImportWarning {
  code: ImportWarningCode;
  count: number;
  /** z. B. Elementname bei „ignored“ */
  detail?: string;
}

export interface PlanGroup {
  key: string;
  /** Anzeigename (erster Name eines Elements der Gruppe, sonst der Schlüssel) */
  label: string;
  /** Zahl der Elemente */
  outlines: number;
  material: string;
  role: Role;
  initialTemperature?: number;
  include: boolean;
}

export interface PlannedShape {
  group: string;
  name: string;
  geometry: PathGeometry;
  transform: Transform;
  material: string;
  role: Role;
  initialTemperature?: number;
}

export interface ImportPlan {
  shapes: PlannedShape[];
  groups: PlanGroup[];
  stats: { shapes: number; parts: number; holes: number; nodes: number; minWidth: number | null };
  warnings: ImportWarning[];
  /** Meter je Quelleinheit (Matrix: √|det|) */
  scale: number;
  /** Abbildung Quelle → Gebiet (Task_53: festgehalten, damit ein neuer Schnitt dieselbe Lage bekommt) */
  matrix: Affine;
  /** Hülle der Formen im Gebiet */
  bounds: Box;
  /** Zellweite der Szene (m) */
  cell: number;
}

/**
 * Abbildung Quelle (y nach unten) → Welt, die den Viewport auf ein Bildrechteck (Mitte x, y; Breite × Höhe)
 * streckt, so wie das Feld Bilder zeichnet (preserveAspectRatio „none“, ggf. anisotrop) – für „In Körper
 * umwandeln“ (Task_44) und die Konturerkennung (Task_45, Pixel → Welt).
 */
export function imageMatrix(
  vp: { x: number; y: number; width: number; height: number },
  box: { x: number; y: number; width: number; height: number },
): Affine {
  const sx = box.width / vp.width;
  const sy = box.height / vp.height;
  const cx = vp.x + vp.width / 2;
  const cy = vp.y + vp.height / 2;
  return [sx, 0, 0, -sy, box.x - sx * cx, box.y + sy * cy];
}

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

/** Standardmaterial wie im Editor: das der zuletzt gezeichneten Form */
function defaultMaterial(d: SceneDocument): string {
  const last = d.shapes[d.shapes.length - 1];
  if (last) return last.material;
  return Object.keys(d.materials).find((m) => m !== d.background.material) ?? d.background.material;
}

// ---------- Geometrie-Hilfen ----------

/** exakte Hülle einer kubischen Kurve (Extrema der Ableitung) */
function cubicBox(c: Cubic, b: { x0: number; y0: number; x1: number; y1: number }): void {
  const add = (x: number, y: number) => {
    if (x < b.x0) b.x0 = x;
    if (x > b.x1) b.x1 = x;
    if (y < b.y0) b.y0 = y;
    if (y > b.y1) b.y1 = y;
  };
  add(c[0], c[1]);
  add(c[6], c[7]);
  for (const k of [0, 1]) {
    const p0 = c[k] as number;
    const p1 = c[2 + k] as number;
    const p2 = c[4 + k] as number;
    const p3 = c[6 + k] as number;
    // B′(t)/3 = a t² + b t + c
    const a = -p0 + 3 * p1 - 3 * p2 + p3;
    const bb = 2 * (p0 - 2 * p1 + p2);
    const cc = p1 - p0;
    const roots: number[] = [];
    if (Math.abs(a) < 1e-14 * (Math.abs(bb) + Math.abs(cc) + 1e-300)) {
      if (bb !== 0) roots.push(-cc / bb);
    } else {
      const disc = bb * bb - 4 * a * cc;
      if (disc >= 0) {
        const r = Math.sqrt(disc);
        roots.push((-bb + r) / (2 * a), (-bb - r) / (2 * a));
      }
    }
    for (const t of roots) if (t > 0 && t < 1) add(...cubicPoint(c, t));
  }
}

function mapAffine(m: Affine, c: Cubic): Cubic {
  const [a, b, cc, d, e, f] = m;
  const out = new Array<number>(8);
  for (let i = 0; i < 8; i += 2) {
    const x = c[i] as number;
    const y = c[i + 1] as number;
    out[i] = a * x + cc * y + e;
    out[i + 1] = b * x + d * y + f;
  }
  return out as unknown as Cubic;
}

/** offene Kontur schließen (Strecke zum Anfang bzw. Endpunkt auf den Anfang ziehen) */
function closeCubics(cs: readonly Cubic[], eps: number): Cubic[] {
  const out = cs.slice();
  const first = out[0] as Cubic;
  const last = out[out.length - 1] as Cubic;
  const gap = Math.hypot(last[6] - first[0], last[7] - first[1]);
  if (gap > eps) out.push([last[6], last[7], last[6], last[7], first[0], first[1], first[0], first[1]]);
  else if (gap > 0) {
    const l = last.slice() as number[];
    if (isLineSegment(last)) {
      l[4] = first[0];
      l[5] = first[1];
    }
    l[6] = first[0];
    l[7] = first[1];
    out[out.length - 1] = l as unknown as Cubic;
  }
  return out;
}

/** geschlossenes Polygon vereinfachen (RDP an zwei Ankern, Hausdorff ≤ eps) */
function simplifyClosed(pts: readonly (readonly [number, number])[], eps: number): [number, number][] {
  const n = pts.length;
  if (n <= 4 || eps <= 0) return pts.map((p) => [p[0], p[1]]);
  const p0 = pts[0] as readonly [number, number];
  let far = 0;
  let best = -1;
  for (let i = 1; i < n; i++) {
    const p = pts[i] as readonly [number, number];
    const d = Math.hypot(p[0] - p0[0], p[1] - p0[1]);
    if (d > best) {
      best = d;
      far = i;
    }
  }
  const a = pts.slice(0, far + 1);
  const b = [...pts.slice(far), p0];
  const ka = simplifyRdp(a, eps).map((i) => a[i] as readonly [number, number]);
  const kb = simplifyRdp(b, eps).map((i) => b[i] as readonly [number, number]);
  const out = [...ka, ...kb.slice(1, -1)].map((p): [number, number] => [p[0], p[1]]);
  return out.length >= 3 ? out : pts.map((p) => [p[0], p[1]]);
}

const linesOf = (pts: readonly (readonly [number, number])[]): PathNode[] =>
  pts.map((p): PathNode => [p[0], p[1]]);

/** geschlossene Kubikfolge → Knoten; reine Polygone optional vereinfacht */
function contourNodes(cs: readonly Cubic[], simplify: number): PathNode[] {
  if (simplify > 0 && cs.every(isLineSegment)) {
    const pts = cs.map((c) => [c[0], c[1]] as const);
    return linesOf(simplifyClosed(pts, simplify));
  }
  return nodesOf(cs);
}

function partArea(p: NormalizedPart): number {
  let a = 0;
  for (const c of p.contours) for (const s of segmentsOf(c)) a += cubicArea(s);
  return Math.abs(a);
}

function partPerimeter(p: NormalizedPart): number {
  let l = 0;
  for (const c of p.contours)
    for (const s of segmentsOf(c)) {
      const v = cubicVertices(s, 0, false);
      for (let i = 2; i + 1 < v.length; i += 2)
        l += Math.hypot((v[i] as number) - (v[i - 2] as number), (v[i + 1] as number) - (v[i - 1] as number));
    }
  return l;
}

const nodeCount = (cs: readonly (readonly PathNode[])[]) => cs.reduce((a, c) => a + c.length, 0);

/** Teil mit zu vielen Knoten: Sehnen → RDP, Toleranz verdoppeln, bis es passt */
function reducePart(p: NormalizedPart, tol: number): NormalizedPart | null {
  const path: PathGeometry = { kind: "path", contours: p.contours };
  let eps = tol;
  for (let k = 0; k < 12; k++) {
    const contours: PathNode[][] = [];
    for (const c of path.contours) {
      const pts: [number, number][] = [];
      for (const s of segmentsOf(c)) {
        const v = cubicVertices(s, eps / 4, false);
        for (let i = 0; i + 3 < v.length; i += 2) pts.push([v[i] as number, v[i + 1] as number]);
      }
      const simp = simplifyClosed(pts, eps);
      if (simp.length >= 3) contours.push(linesOf(simp));
    }
    if (nodeCount(contours) <= MAX_PATH_NODES && contours.length > 0) {
      const g: PathGeometry = { kind: "path", contours };
      if (validatePath(g) === null) return { contours, recovered: false };
    }
    eps *= 2;
  }
  return null;
}

// ---------- Plan ----------

function mergeOptions(o: Partial<ImportOptions>): ImportOptions {
  return { ...DEFAULT_IMPORT_OPTIONS, ...o, groups: { ...(o.groups ?? {}) } };
}

/**
 * Plan des Imports (Grundlage für Vorschau, `dryRun` und `importCommand`).
 * @throws ImportError bei leerer Quelle, unbekanntem Material oder wahrer Größe ohne Einheit
 */
export function planImport(
  doc: SceneDocument,
  src: ImportSource,
  options: Partial<ImportOptions> = {},
): ImportPlan {
  const o = mergeOptions(options);
  const W = doc.domain.width;
  const H = doc.domain.height;
  const cell = Math.min(W / doc.grid.nx, H / doc.grid.ny);
  const tol = o.simplify ?? cell / 2;
  const minArea = o.minArea ?? (cell / 4) ** 2;
  const warn = new Map<string, ImportWarning>();
  const addWarn = (code: ImportWarningCode, n = 1, detail?: string) => {
    if (n <= 0) return;
    const key = `${code}|${detail ?? ""}`;
    const w = warn.get(key);
    if (w) w.count += n;
    else warn.set(key, { code, count: n, ...(detail !== undefined ? { detail } : {}) });
  };
  for (const g of src.ignored) addWarn("ignored", g.count, g.what);
  if (src.strokeApprox) addWarn("strokeApprox", src.strokeApprox);

  // Gruppen in Reihenfolge des ersten Auftretens
  const def = defaultMaterial(doc);
  const groups: PlanGroup[] = [];
  const byKey = new Map<string, PlanGroup>();
  for (const ol of src.outlines) {
    let g = byKey.get(ol.group);
    if (!g) {
      const go = o.groups[ol.group] ?? {};
      const material = go.material ?? def;
      if (!(material in doc.materials)) throw new ImportError(`Unbekanntes Material „${material}“`);
      g = {
        key: ol.group,
        label: ol.name ?? ol.group,
        outlines: 0,
        material,
        role: go.role ?? { kind: "none" },
        include: go.include !== false,
        ...(go.initialTemperature !== undefined ? { initialTemperature: go.initialTemperature } : {}),
      };
      byKey.set(ol.group, g);
      groups.push(g);
    }
    g.outlines++;
  }

  // genutzte Umrisse und ihre Hülle in Quellkoordinaten
  const used = (ol: ImportOutline) => {
    if (!byKey.get(ol.group)?.include) return false;
    if (ol.fill) return true;
    if (!ol.stroke) return false;
    const closed = ol.contours.some((c) => c.closed);
    const open = ol.contours.some((c) => !c.closed);
    return (closed && o.strokeMode !== "skip") || (open && o.openStrokes === "wall");
  };
  const sb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const ol of src.outlines) {
    if (!used(ol)) continue;
    const half = !ol.fill && ol.stroke && o.strokeMode === "wall" ? ol.stroke.width / 2 : 0;
    for (const c of ol.contours) {
      const b = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
      for (const cu of c.cubics) cubicBox(cu, b);
      sb.x0 = Math.min(sb.x0, b.x0 - half);
      sb.y0 = Math.min(sb.y0, b.y0 - half);
      sb.x1 = Math.max(sb.x1, b.x1 + half);
      sb.y1 = Math.max(sb.y1, b.y1 + half);
    }
  }
  if (!Number.isFinite(sb.x0)) {
    // nichts zu übernehmen (z. B. nur übersprungene Striche): leerer Plan mit Hinweisen
    for (const ol of src.outlines) {
      if (ol.fill || !ol.stroke || !byKey.get(ol.group)?.include) continue;
      for (const c of ol.contours) {
        if (c.closed && o.strokeMode === "skip") addWarn("strokeSkipped");
        if (!c.closed && o.openStrokes === "skip") addWarn("openStroke");
      }
    }
    return {
      shapes: [],
      groups,
      stats: { shapes: 0, parts: 0, holes: 0, nodes: 0, minWidth: null },
      warnings: [...warn.values()],
      scale: 1,
      matrix: [1, 0, 0, 1, 0, 0],
      bounds: { x0: 0, y0: 0, x1: 0, y1: 0 },
      cell,
    };
  }
  // Bezugsrahmen: vorgegeben (Task_53, Modellhülle) oder Hülle der genutzten Umrisse
  const fr = src.frame
    ? {
        x0: src.frame.x,
        y0: src.frame.y,
        x1: src.frame.x + src.frame.width,
        y1: src.frame.y + src.frame.height,
      }
    : sb;
  const bw = fr.x1 - fr.x0;
  const bh = fr.y1 - fr.y0;

  // Abbildung Quelle → Gebiet
  let m: Affine;
  let scale: number;
  const pl = o.placement;
  if (pl.mode === "matrix") {
    m = pl.m;
    scale = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2]));
  } else {
    if (pl.mode === "trueSize") {
      if (src.unit === null)
        throw new ImportError("Die Datei hat keine absolute Größe – einpassen oder Bezugsmaß verwenden");
      scale = src.unit;
    } else if (pl.mode === "reference") {
      const ext = pl.axis === "width" ? bw : bh;
      if (!(ext > 0) || !(pl.length > 0)) throw new ImportError("Bezugsmaß: Länge > 0 erwartet");
      scale = pl.length / ext;
    } else {
      const margin = pl.margin ?? 0.1;
      const sx = bw > 0 ? (W * (1 - 2 * margin)) / bw : Infinity;
      const sy = bh > 0 ? (H * (1 - 2 * margin)) / bh : Infinity;
      scale = Math.min(sx, sy);
      if (!Number.isFinite(scale)) throw new ImportError("Die Quelle hat keine Ausdehnung");
    }
    const flip = src.yDown ? -1 : 1;
    const a = o.anchor;
    const cx = a === "center" || a === "bottom" ? W / 2 : a.x;
    const cy = a === "center" ? H / 2 : a === "bottom" ? (scale * bh) / 2 : a.y;
    const scx = (fr.x0 + fr.x1) / 2;
    const scy = (fr.y0 + fr.y1) / 2;
    m = [scale, 0, 0, flip * scale, cx - scale * scx, cy - flip * scale * scy];
  }

  const shapes: PlannedShape[] = [];
  let thin = 0;
  let small = 0;
  let minWidth: number | null = null;
  let parts = 0;
  let holes = 0;
  let lines = 0;
  for (const g of groups) {
    if (!g.include) continue;
    const sets: FillSet[] = [];
    let openSkipped = 0;
    let strokeSkipped = 0;
    const gap = 1e-9 * Math.max(W, H);
    for (const ol of src.outlines) {
      if (ol.group !== g.key) continue;
      const world = (c: ImportContour) => c.cubics.map((cu) => mapAffine(m, cu));
      if (ol.fill) {
        const cs = ol.contours
          .filter((c) => c.cubics.length > 0)
          .map((c) => contourNodes(closeCubics(world(c), gap), tol));
        if (cs.length > 0) sets.push({ contours: cs, fillRule: ol.fillRule });
        continue;
      }
      if (!ol.stroke) continue;
      const width = ol.stroke.width * scale;
      const wall: (readonly PathNode[])[] = [];
      const filled: (readonly PathNode[])[] = [];
      for (const c of ol.contours) {
        if (c.cubics.length === 0) continue;
        const mode = c.closed ? o.strokeMode : o.openStrokes;
        if (mode === "skip") {
          if (c.closed) strokeSkipped++;
          else openSkipped++;
          continue;
        }
        if (mode === "fill") {
          filled.push(contourNodes(closeCubics(world(c), gap), tol));
          continue;
        }
        // Wand: Mittellinie als Sehnenzug
        const line: number[] = [];
        for (const cu of world(c)) {
          const v = cubicVertices(cu, Math.max(width, cell) / 50, false);
          const from = line.length === 0 ? 0 : 2;
          for (let i = from; i < v.length; i++) line.push(v[i] as number);
        }
        for (const w of strokeOutline(line, c.closed, width, ol.stroke.join, ol.stroke.cap)) {
          const pts: [number, number][] = [];
          for (let i = 0; i + 1 < w.length; i += 2) pts.push([w[i] as number, w[i + 1] as number]);
          wall.push(linesOf(tol > 0 ? simplifyClosed(pts, Math.min(tol, width / 4)) : pts));
        }
      }
      if (filled.length > 0) sets.push({ contours: filled, fillRule: "nonzero" });
      if (wall.length > 0) sets.push({ contours: wall, fillRule: "nonzero" });
    }
    addWarn("openStroke", openSkipped);
    addWarn("strokeSkipped", strokeSkipped);
    let ps = normalizeFill(doc, sets);
    // zu kleine Teile weglassen, dünne melden
    ps = ps.filter((p) => {
      const a = partArea(p);
      if (a < minArea) {
        small++;
        return false;
      }
      const w = (2 * a) / partPerimeter(p);
      if (minWidth === null || w < minWidth) minWidth = w;
      if (w < cell) thin++;
      return true;
    });
    // Teile mit zu vielen Knoten vereinfachen
    const fitted: NormalizedPart[] = [];
    for (const p of ps) {
      if (nodeCount(p.contours) <= MAX_PATH_NODES && p.contours.length <= MAX_CONTOURS) {
        fitted.push(p);
        continue;
      }
      const r = reducePart(p, Math.max(tol, cell / 2));
      if (r) {
        addWarn("simplified");
        fitted.push(r);
      } else addWarn("invalid");
    }
    lines += fitted.filter((p) => !p.recovered).length;
    for (const p of fitted) {
      parts++;
      holes += p.contours.length - 1;
    }
    const allContours = fitted.flatMap((p) => p.contours);
    const units: PathNode[][][] =
      o.merge && allContours.length <= MAX_CONTOURS && nodeCount(allContours) <= MAX_PATH_NODES
        ? allContours.length > 0
          ? [allContours]
          : []
        : fitted.map((p) => p.contours);
    if (o.merge && units.length > 1) addWarn("split");
    units.forEach((cs, k) => {
      const placed = pathFromWorldContours(cs);
      if (validatePath(placed.geometry) !== null) {
        addWarn("invalid");
        return;
      }
      shapes.push({
        group: g.key,
        name: units.length > 1 ? `${g.label} ${k + 1}` : g.label,
        geometry: placed.geometry,
        transform: placed.transform,
        material: g.material,
        role: g.role,
        ...(g.initialTemperature !== undefined ? { initialTemperature: g.initialTemperature } : {}),
      });
    });
  }
  addWarn("thin", thin);
  addWarn("tooSmall", small);
  addWarn("lines", lines);

  // Hülle im Gebiet
  const wb = { x0: Infinity, y0: Infinity, x1: -Infinity, y1: -Infinity };
  for (const s of shapes)
    for (const c of s.geometry.contours)
      for (const cu of segmentsOf(c))
        cubicBox(
          [
            cu[0] + s.transform.x,
            cu[1] + s.transform.y,
            cu[2] + s.transform.x,
            cu[3] + s.transform.y,
            cu[4] + s.transform.x,
            cu[5] + s.transform.y,
            cu[6] + s.transform.x,
            cu[7] + s.transform.y,
          ],
          wb,
        );
  const bounds: Box = Number.isFinite(wb.x0) ? wb : { x0: 0, y0: 0, x1: 0, y1: 0 };
  const eps = 1e-9 * Math.max(W, H);
  if (bounds.x0 < -eps || bounds.y0 < -eps || bounds.x1 > W + eps || bounds.y1 > H + eps) addWarn("outside");

  const nodes = shapes.reduce((a, s) => a + nodeCount(s.geometry.contours), 0);
  return {
    shapes,
    groups,
    stats: { shapes: shapes.length, parts, holes, nodes, minWidth },
    warnings: [...warn.values()],
    scale,
    matrix: m,
    bounds,
    cell,
  };
}

/** Plan → ein Batch-Kommando (ein Undo-Schritt) und die neuen IDs. */
export function importCommand(doc: SceneDocument, plan: ImportPlan): { command: Command; ids: string[] } {
  let cur = doc;
  const ids: string[] = [];
  const commands: Command[] = [];
  for (const p of plan.shapes) {
    const id = nextShapeId(cur, "path");
    const shape: Shape = {
      id,
      name: p.name,
      geometry: p.geometry,
      transform: p.transform,
      material: p.material,
      role: p.role,
      ...(p.initialTemperature !== undefined ? { initialTemperature: p.initialTemperature } : {}),
    };
    cur = { ...cur, shapes: [...cur.shapes, shape] };
    ids.push(id);
    commands.push({ type: "addShape", shape });
  }
  return { command: { type: "batch", commands }, ids };
}
