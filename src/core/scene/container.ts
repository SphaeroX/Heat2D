// Behälter = Hülle mit Füllung (Task_31, Aufarbeitung docs/research/Task_31-behaelter-fuellung.md). Eine Form
// mit `container` wird vor der Rasterung in gestapelte gewöhnliche Teilformen zerlegt (Stapel statt Loch, 3.1):
// Wand = Außenkontur, darüber Leerraum und Füllung. Kein Eingriff in den Rasterkern: Teilfüllungen nicht
// rechteckiger Hohlräume sind Polygone bzw. Pfade aus derselben Kontur wie der Leerraum (gleiche Ecken,
// deshalb kein Film zwischen Füllung und Wand). Rein, ohne DOM.

import {
  Clipper64,
  ClipType,
  FillRule,
  type Path64,
  type Paths64,
  type PolyPath64,
  PolyTree64,
} from "clipper2-ts";
import { offsetContours } from "./boolean";
import type { Command } from "./commands";
import { nextShapeId } from "./create";
import { localToWorld, type Point, polygonSignedArea, shapeArea } from "./geometry";
import type { Container, Geometry, PathNode, SceneDocument, Shape, Transform } from "./types";

/** Wanddicken je Seite im lokalen System (einheitlich: alle gleich) */
export interface WallSides {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

export function wallSides(c: Container): WallSides {
  const w = c.wallThickness;
  return typeof w === "number" ? { left: w, right: w, bottom: w, top: w } : w;
}

/** kleinste Wanddicke (Ampel, Prüfung); offene Oberseite zählt nicht */
export function minWallThickness(c: Container): number {
  const s = wallSides(c);
  return Math.min(s.left, s.right, s.bottom, ...(c.open ? [] : [s.top]));
}

/** Füllstand (0…1), 0 ohne Füllung */
export const fillLevel = (c: Container): number => (c.fill ? (c.fill.level ?? 1) : 0);

// ---- Flächenformeln (Aufarbeitung 3.4, 3.5) ----

/** Kreisabschnitt der Höhe h (0 ≤ h ≤ 2r) */
export function circleSegmentArea(r: number, h: number): number {
  const x = Math.min(2 * r, Math.max(0, h));
  return r * r * Math.acos((r - x) / r) - (r - x) * Math.sqrt(Math.max(0, 2 * r * x - x * x));
}

/** Ellipsenabschnitt (Halbachsen a längs u, b längs v), Sehne parallel u in der Höhe h vom tiefsten Punkt */
export function ellipseSegmentArea(a: number, b: number, h: number): number {
  return (a / b) * circleSegmentArea(b, h);
}

/** Ellipsenumfang (Trapezregel über die volle Periode: exponentiell konvergent für glatte periodische Integranden) */
export function ellipsePerimeter(a: number, b: number): number {
  const N = 4096;
  let s = 0;
  for (let k = 0; k < N; k++) {
    const th = (2 * Math.PI * k) / N;
    s += Math.hypot(a * Math.sin(th), b * Math.cos(th));
  }
  return (2 * Math.PI * s) / N;
}

/**
 * Innere Parallelkurve der Ellipse (Halbachsen a, b) im Abstand t als flächentreues Polygon (Aufarbeitung 3.5):
 * Ecken bei gleichmäßigem Normalenwinkel, Pfeilhöhe ≤ ¼ % von t (Teilfüllungen: Abschnittsfläche ≈ 10⁻⁴), danach auf die exakte Fläche A − tL + πt²
 * gestreckt. Gegen den Uhrzeigersinn.
 */
export function ellipseParallelPolygon(a: number, b: number, t: number): Point[] {
  const big = Math.max(a, b);
  const small = Math.min(a, b);
  const rho = (big * big) / small;
  const N = Math.min(
    512,
    Math.max(64, Math.ceil(2 * Math.PI * Math.sqrt(Math.max(0, rho - t) / (0.02 * t)))),
  );
  const pts: Point[] = [];
  for (let k = 0; k < N; k++) {
    const phi = (2 * Math.PI * k) / N;
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const H = Math.sqrt(a * a * c * c + b * b * s * s);
    pts.push([(a * a * c) / H - t * c, (b * b * s) / H - t * s]);
  }
  const target = Math.PI * a * b - t * ellipsePerimeter(a, b) + Math.PI * t * t;
  const f = Math.sqrt(target / Math.abs(polygonSignedArea(pts)));
  return pts.map(([x, y]) => [x * f, y * f]);
}

// ---- Beschnitt ----

/** Konvexes Polygon mit v ≤ vF beschneiden (Sutherland–Hodgman; behaltene Ecken bleiben bitgleich) */
function clipConvexBelow(pts: readonly Point[], vF: number): Point[] {
  const out: Point[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i] as Point;
    const q = pts[(i + 1) % pts.length] as Point;
    const pin = p[1] <= vF;
    const qin = q[1] <= vF;
    if (pin) out.push(p);
    if (pin !== qin) {
      const s = (vF - p[1]) / (q[1] - p[1]);
      out.push([p[0] + s * (q[0] - p[0]), vF]);
    }
  }
  return out;
}

function treePaths(tree: PolyPath64, out: Paths64 = []): Paths64 {
  for (let i = 0; i < tree.count; i++) {
    const c = tree.child(i);
    if (c.polygon && c.polygon.length >= 3) out.push(c.polygon);
    treePaths(c, out);
  }
  return out;
}

/** Konturen (lokal, gerade-ungerade) mit v ≤ vF schneiden (Clipper2, Ganzzahlraster ≈ 2⁻³⁰ der Ausdehnung) */
function clipContoursBelow(contours: readonly (readonly Point[])[], vF: number): Point[][] {
  let m = 0;
  for (const c of contours) for (const [x, y] of c) m = Math.max(m, Math.abs(x), Math.abs(y));
  const q = Math.max(m, 1e-9) * 2 ** -30;
  const toInt = (c: readonly Point[]): Path64 =>
    c.map(([x, y]) => ({ x: Math.round(x / q), y: Math.round(y / q) }));
  const R = Math.ceil((2 * m) / q);
  const top = Math.round(vF / q);
  const clip: Paths64 = [
    [
      { x: -R, y: -R },
      { x: R, y: -R },
      { x: R, y: top },
      { x: -R, y: top },
    ],
  ];
  const c = new Clipper64();
  c.addSubject(contours.map(toInt));
  c.addClip(clip);
  const tree = new PolyTree64();
  c.execute(ClipType.Intersection, FillRule.EvenOdd, tree);
  return treePaths(tree).map((p) => p.map((pt) => [pt.x * q, pt.y * q] as Point));
}

// ---- Zerlegung ----

interface Built {
  /** Teile in Stapelreihenfolge (unten zuerst) */
  parts: Shape[];
  /** Fläche des Hohlraums (offen: Kerbe bis zur Oberkante) */
  cavity: number;
  /** sichtbare Füllfläche */
  fill: number;
}

const pathOf = (contours: readonly (readonly Point[])[]): Geometry => ({
  kind: "path",
  contours: contours.map((c) => c.map(([x, y]): PathNode => [x, y])),
});

const contourArea = (contours: readonly (readonly Point[])[]): number => {
  // gerade-ungerade: Löcher (innerhalb einer anderen Kontur) zählen negativ – Orientierung aus Clipper normiert
  let a = 0;
  for (const c of contours) a += polygonSignedArea(c);
  return Math.abs(a);
};

function worldToLocal(t: Transform, [x, y]: Point): Point {
  const c = Math.cos(t.rotation);
  const s = Math.sin(t.rotation);
  const dx = x - t.x;
  const dy = y - t.y;
  return [c * dx + s * dy, -s * dx + c * dy];
}

function build(shape: Shape, background: string): Built {
  const c = shape.container;
  const { container: _c, ...wall } = shape;
  if (!c) return { parts: [shape], cavity: 0, fill: 0 };
  const g = shape.geometry;
  const t = shape.transform;
  const level = fillLevel(c);
  const fill = c.fill;
  const part = (suffix: string, geometry: Geometry, transform: Transform, which: "fill" | "empty"): Shape => {
    const p: Shape = {
      id: `${shape.id}#${suffix}`,
      name: shape.name,
      geometry,
      transform,
      material: which === "fill" ? (fill?.material ?? background) : (c.emptyMaterial ?? background),
      role: which === "fill" && fill?.role ? fill.role : { kind: "none" },
    };
    if (which === "fill" && fill?.initialTemperature !== undefined)
      p.initialTemperature = fill.initialTemperature;
    return p;
  };
  const at = (u: number, v: number): Transform => {
    const [x, y] = localToWorld(t, [u, v]);
    return { x, y, rotation: t.rotation };
  };

  if (g.kind === "rect") {
    const w = wallSides(c);
    const a = g.width / 2;
    const b = g.height / 2;
    const wi = g.width - w.left - w.right;
    const cu = (w.left - w.right) / 2;
    const v0 = -b + w.bottom;
    if (c.open) {
      const hi = g.height - w.bottom;
      const vF = v0 + level * hi;
      const U: Geometry = {
        kind: "polygon",
        points: [
          [-a, -b],
          [a, -b],
          [a, b],
          [a - w.right, b],
          [a - w.right, v0],
          [-a + w.left, v0],
          [-a + w.left, b],
          [-a, b],
        ],
      };
      const parts: Shape[] = [];
      if (fill && level > 0) {
        // Unterlage bis zur Wandmitte, von der U-Wand verdeckt (Aufarbeitung 3.3)
        const u0 = -a + w.left / 2;
        const u1 = a - w.right / 2;
        const l0 = -b + w.bottom / 2;
        parts.push(
          part(
            "fill",
            { kind: "rect", width: u1 - u0, height: vF - l0 },
            at((u0 + u1) / 2, (l0 + vF) / 2),
            "fill",
          ),
        );
      }
      parts.push({ ...wall, geometry: U });
      return { parts, cavity: wi * hi, fill: fill ? level * wi * hi : 0 };
    }
    const hi = g.height - w.bottom - w.top;
    const cv = (w.bottom - w.top) / 2;
    const parts: Shape[] = [wall];
    if (!fill || level < 1)
      parts.push(part("empty", { kind: "rect", width: wi, height: hi }, at(cu, cv), "empty"));
    if (fill && level > 0)
      parts.push(
        level === 1
          ? part("fill", { kind: "rect", width: wi, height: hi }, at(cu, cv), "fill")
          : part(
              "fill",
              { kind: "rect", width: wi, height: level * hi },
              at(cu, v0 + (level * hi) / 2),
              "fill",
            ),
      );
    return { parts, cavity: wi * hi, fill: fill ? level * wi * hi : 0 };
  }

  const th = minWallThickness(c);
  let cavity: Point[][];
  let cavityGeo: Geometry;
  let convex = false;
  if (g.kind === "ellipse") {
    const a = g.width / 2;
    const b = g.height / 2;
    const partial = fill && level > 0 && level < 1;
    if (a === b && !partial) {
      const r = a - th;
      const parts: Shape[] = [wall];
      const geo: Geometry = { kind: "ellipse", width: 2 * r, height: 2 * r };
      if (!fill || level < 1) parts.push(part("empty", geo, t, "empty"));
      if (fill && level > 0) parts.push(part("fill", geo, t, "fill"));
      return { parts, cavity: Math.PI * r * r, fill: fill && level > 0 ? Math.PI * r * r : 0 };
    }
    cavity = [ellipseParallelPolygon(a, b, th)];
    cavityGeo = { kind: "polygon", points: cavity[0] as Point[] };
    convex = true;
  } else {
    const world = offsetContours(shape, -th);
    cavity = world.map((flat) => {
      const pts: Point[] = [];
      for (let i = 0; i < flat.length; i += 2)
        pts.push(worldToLocal(t, [flat[i] as number, flat[i + 1] as number]));
      return pts;
    });
    cavityGeo = pathOf(cavity);
  }
  const cavityArea = contourArea(cavity);
  const parts: Shape[] = [wall];
  if (cavity.length === 0) return { parts, cavity: 0, fill: 0 };
  if (!fill || level < 1) parts.push(part("empty", cavityGeo, t, "empty"));
  let fillArea = 0;
  if (fill && level > 0) {
    if (level === 1) {
      parts.push(part("fill", cavityGeo, t, "fill"));
      fillArea = cavityArea;
    } else {
      let v0 = Number.POSITIVE_INFINITY;
      let v1 = Number.NEGATIVE_INFINITY;
      for (const cc of cavity)
        for (const [, v] of cc) {
          v0 = Math.min(v0, v);
          v1 = Math.max(v1, v);
        }
      const vF = v0 + level * (v1 - v0);
      const clipped = convex ? [clipConvexBelow(cavity[0] as Point[], vF)] : clipContoursBelow(cavity, vF);
      const ok = clipped.filter((cc) => cc.length >= 3);
      if (ok.length > 0) {
        parts.push(
          part("fill", convex ? { kind: "polygon", points: ok[0] as Point[] } : pathOf(ok), t, "fill"),
        );
        fillArea = contourArea(ok);
      }
    }
  }
  return { parts, cavity: cavityArea, fill: fillArea };
}

/** Teilformen einer Form in Stapelreihenfolge (ohne `container` die Form selbst); IDs `id`, `id#empty`, `id#fill` */
export function expandShape(shape: Shape, doc: SceneDocument): Shape[] {
  return build(shape, doc.background.material).parts;
}

/** sichtbare Flächen von Wand, Füllung und Leerraum (offen: freie Kerbe als `empty`), m² */
export function containerAreas(shape: Shape): { wall: number; fill: number; empty: number } {
  const b = build(shape, "");
  return {
    wall: shapeArea({ ...shape, container: undefined }) - b.cavity,
    fill: b.fill,
    empty: b.cavity - b.fill,
  };
}

const expanded = new WeakMap<SceneDocument, SceneDocument>();

/**
 * Dokument mit zerlegten Behältern (für Rasterung, Strahlung, Bilanz, Strömung); ohne Behälter dasselbe Objekt.
 * Zwischengespeichert je Dokument.
 */
export function expandScene(doc: SceneDocument): SceneDocument {
  if (!doc.shapes.some((s) => s.container)) return doc;
  let e = expanded.get(doc);
  if (!e) {
    e = { ...doc, shapes: doc.shapes.flatMap((s) => expandShape(s, doc)) };
    expanded.set(doc, e);
  }
  return e;
}

/** Hohlraum ist nicht leer (Prüfung für Polygone und Pfade, deren Innenkontur verschwinden kann) */
export function hasCavity(shape: Shape): boolean {
  return build(shape, "").cavity > 0;
}

/**
 * „Auflösen“: Behälter durch seine Teile als eigene Formen ersetzen (ein Batch, eine Undo-Stufe). Rechteck-
 * Füllungen bleiben Rechtecke; Namen „… (Wand)“ usw. übergibt der Aufrufer über `names`.
 */
export function dissolveContainer(
  doc: SceneDocument,
  id: string,
  names: { wall: string; fill: string; empty: string } = { wall: "Wand", fill: "Füllung", empty: "Leerraum" },
): Command | null {
  const i = doc.shapes.findIndex((s) => s.id === id);
  const s = doc.shapes[i];
  if (!s?.container) return null;
  const parts = expandShape(s, doc);
  let d: SceneDocument = doc;
  const cmds: Command[] = [{ type: "deleteShape", id }];
  parts.forEach((p, k) => {
    const kind = p.id.endsWith("#fill") ? "fill" : p.id.endsWith("#empty") ? "empty" : "wall";
    const nid = kind === "wall" ? id : nextShapeId(d, `${id}-${kind}`);
    const shape: Shape = { ...p, id: nid, name: `${s.name} (${names[kind]})` };
    if (kind !== "wall" && s.locked) shape.locked = s.locked;
    d = { ...d, shapes: [...d.shapes, shape] };
    cmds.push({ type: "addShape", shape, index: i + k });
  });
  return { type: "batch", commands: cmds };
}
