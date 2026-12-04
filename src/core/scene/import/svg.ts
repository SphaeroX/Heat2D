// SVG → quellenneutrale Umrisse (Task_44): Grundformen, Pfade, Transformationen, viewBox/Einheiten, Stile mit
// Vererbung und einfachen <style>-Regeln, defs/use. Rein, ohne DOM; nichts wird geladen oder ausgeführt.
// Aufarbeitung: docs/research/Task_44-svg-import.md (Abschnitte 2, 3, 7).

import { type Cubic, K_CIRCLE } from "../path";
import { lineCubic, parsePathData, type SubPath, SvgError } from "./svg-path";
import type { IgnoredInfo, ImportContour, ImportOutline, ImportSource, StrokeCap, StrokeJoin } from "./types";
import { parseXml, XML_LIMITS, type XmlElement, type XmlLimits } from "./xml";

export { SvgError };

/** Meter je CSS-Pixel (1 in = 96 px = 0,0254 m) */
export const METERS_PER_PX = 0.0254 / 96;

type Matrix = readonly [number, number, number, number, number, number];
const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0];

/** M1·M2 (erst M2, dann M1) */
function mul(m1: Matrix, m2: Matrix): Matrix {
  const [a, b, c, d, e, f] = m1;
  const [A, B, C, D, E, F] = m2;
  return [a * A + c * B, b * A + d * B, a * C + c * D, b * C + d * D, a * E + c * F + e, b * E + d * F + f];
}

const deg = (v: number) => (v * Math.PI) / 180;

function parseTransform(s: string | undefined): Matrix {
  if (!s) return IDENTITY;
  let m: Matrix = IDENTITY;
  const re = /(matrix|translate|scale|rotate|skewX|skewY)\s*\(([^)]*)\)/g;
  for (const hit of s.matchAll(re)) {
    const v = (hit[2] as string)
      .trim()
      .split(/[\s,]+/)
      .filter((t) => t !== "")
      .map(Number);
    if (v.some((x) => !Number.isFinite(x))) throw new SvgError("transform: ungültige Zahl");
    let t: Matrix = IDENTITY;
    switch (hit[1]) {
      case "matrix":
        if (v.length !== 6) throw new SvgError("transform: matrix braucht 6 Zahlen");
        t = v as unknown as Matrix;
        break;
      case "translate":
        t = [1, 0, 0, 1, v[0] ?? 0, v[1] ?? 0];
        break;
      case "scale":
        t = [v[0] ?? 1, 0, 0, v[1] ?? v[0] ?? 1, 0, 0];
        break;
      case "rotate": {
        const a = deg(v[0] ?? 0);
        const r: Matrix = [Math.cos(a), Math.sin(a), -Math.sin(a), Math.cos(a), 0, 0];
        const cx = v[1] ?? 0;
        const cy = v[2] ?? 0;
        t = mul(mul([1, 0, 0, 1, cx, cy], r), [1, 0, 0, 1, -cx, -cy]);
        break;
      }
      case "skewX":
        t = [1, 0, Math.tan(deg(v[0] ?? 0)), 1, 0, 0];
        break;
      case "skewY":
        t = [1, Math.tan(deg(v[0] ?? 0)), 0, 1, 0, 0];
        break;
    }
    m = mul(m, t);
  }
  return m;
}

function mapCubic(m: Matrix, c: Cubic): Cubic {
  const [a, b, cc, d, e, f] = m;
  const p = (x: number, y: number) => [a * x + cc * y + e, b * x + d * y + f] as const;
  const p0 = p(c[0], c[1]);
  const p1 = p(c[2], c[3]);
  const p2 = p(c[4], c[5]);
  const p3 = p(c[6], c[7]);
  return [p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], p3[0], p3[1]];
}

// ---------- Längen und Einheiten ----------

const UNIT_PX: Record<string, number> = {
  "": 1,
  px: 1,
  in: 96,
  cm: 96 / 2.54,
  mm: 96 / 25.4,
  pt: 96 / 72,
  pc: 16,
  em: 16,
  ex: 8,
};

/** Länge → px; `%` und Ungültiges → null */
function lengthPx(s: string | undefined): number | null {
  if (s === undefined) return null;
  const m = /^\s*([+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*([a-zA-Z%]*)\s*$/.exec(s);
  if (!m) return null;
  const f = UNIT_PX[(m[2] as string).toLowerCase()];
  if (f === undefined) return null;
  return Number(m[1]) * f;
}

const num = (s: string | undefined, def = 0) => lengthPx(s) ?? def;

/** absolute Länge (mit Einheit außer %) → px, sonst null */
function absolutePx(s: string | undefined): number | null {
  if (s === undefined || s.trim().endsWith("%")) return null;
  return lengthPx(s);
}

// ---------- Farben ----------

const NAMED_COLORS: Record<string, string> = {
  black: "#000000",
  white: "#ffffff",
  red: "#ff0000",
  green: "#008000",
  lime: "#00ff00",
  blue: "#0000ff",
  yellow: "#ffff00",
  cyan: "#00ffff",
  aqua: "#00ffff",
  magenta: "#ff00ff",
  fuchsia: "#ff00ff",
  gray: "#808080",
  grey: "#808080",
  silver: "#c0c0c0",
  maroon: "#800000",
  navy: "#000080",
  olive: "#808000",
  purple: "#800080",
  teal: "#008080",
  orange: "#ffa500",
  brown: "#a52a2a",
  darkgray: "#a9a9a9",
  darkgrey: "#a9a9a9",
  lightgray: "#d3d3d3",
  lightgrey: "#d3d3d3",
};

const hex2 = (v: number) =>
  Math.max(0, Math.min(255, Math.round(v)))
    .toString(16)
    .padStart(2, "0");

/** Farbwert → Gruppenschlüssel („#rrggbb“, „gradient“ oder Name); „none“ → null */
export function colorKey(v: string | undefined): string | null {
  if (v === undefined) return null;
  const s = v.trim().toLowerCase();
  if (s === "none" || s === "transparent" || s === "") return null;
  if (s.startsWith("url(")) return "gradient";
  if (/^#[0-9a-f]{3}$/.test(s)) return `#${[...s.slice(1)].map((c) => c + c).join("")}`;
  if (/^#[0-9a-f]{6}$/.test(s)) return s;
  if (/^#[0-9a-f]{8}$/.test(s)) return s.slice(0, 7);
  const rgb = /^rgba?\(\s*([^)]*)\)$/.exec(s);
  if (rgb) {
    const parts = (rgb[1] as string).split(/[\s,/]+/).filter((t) => t !== "");
    const ch = parts
      .slice(0, 3)
      .map((p) => (p.endsWith("%") ? (Number(p.slice(0, -1)) * 255) / 100 : Number(p)));
    if (ch.length === 3 && ch.every(Number.isFinite)) return `#${ch.map(hex2).join("")}`;
  }
  return NAMED_COLORS[s] ?? s;
}

// ---------- Stile ----------

const PROPS = [
  "fill",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-linejoin",
  "stroke-linecap",
  "visibility",
  "display",
  "opacity",
] as const;
type Prop = (typeof PROPS)[number];
const INHERITED: readonly Prop[] = [
  "fill",
  "fill-rule",
  "stroke",
  "stroke-width",
  "stroke-linejoin",
  "stroke-linecap",
  "visibility",
];
type Style = Partial<Record<Prop, string>>;

interface Rule {
  tag: string | null;
  id: string | null;
  classes: string[];
  spec: number;
  order: number;
  decls: Style;
}

function parseDecls(s: string): Style {
  const out: Style = {};
  for (const part of s.split(";")) {
    const k = part.indexOf(":");
    if (k < 0) continue;
    const name = part.slice(0, k).trim().toLowerCase() as Prop;
    const value = part
      .slice(k + 1)
      .replace(/!important/i, "")
      .trim();
    if ((PROPS as readonly string[]).includes(name)) out[name] = value;
  }
  return out;
}

function parseStyleSheet(text: string, rules: Rule[], ignored: Map<string, number>): void {
  const src = text.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const block of src.split("}")) {
    const k = block.indexOf("{");
    if (k < 0) continue;
    const sels = block.slice(0, k).trim();
    if (sels.startsWith("@")) {
      bump(ignored, "style-selector");
      continue;
    }
    const decls = parseDecls(block.slice(k + 1));
    for (const raw of sels.split(",")) {
      const sel = raw.trim();
      const m = /^(\*|[A-Za-z][\w-]*)?(#[\w-]+)?((?:\.[\w-]+)*)$/.exec(sel);
      if (!m || sel === "") {
        bump(ignored, "style-selector");
        continue;
      }
      const tag = m[1] && m[1] !== "*" ? m[1] : null;
      const id = m[2] ? m[2].slice(1) : null;
      const classes = m[3] ? (m[3] as string).split(".").filter((c) => c !== "") : [];
      rules.push({
        tag,
        id,
        classes,
        spec: (id ? 100 : 0) + 10 * classes.length + (tag ? 1 : 0),
        order: rules.length,
        decls,
      });
    }
  }
}

function bump(m: Map<string, number>, what: string, n = 1): void {
  m.set(what, (m.get(what) ?? 0) + n);
}

// ---------- Geometrie der Grundformen ----------

function ellipseCubics(cx: number, cy: number, rx: number, ry: number): Cubic[] {
  const k = K_CIRCLE;
  const p0 = [cx + rx, cy] as const;
  const p1 = [cx, cy + ry] as const;
  const p2 = [cx - rx, cy] as const;
  const p3 = [cx, cy - ry] as const;
  return [
    [p0[0], p0[1], p0[0], p0[1] + k * ry, p1[0] + k * rx, p1[1], p1[0], p1[1]],
    [p1[0], p1[1], p1[0] - k * rx, p1[1], p2[0], p2[1] + k * ry, p2[0], p2[1]],
    [p2[0], p2[1], p2[0], p2[1] - k * ry, p3[0] - k * rx, p3[1], p3[0], p3[1]],
    [p3[0], p3[1], p3[0] + k * rx, p3[1], p0[0], p0[1] - k * ry, p0[0], p0[1]],
  ];
}

function rectCubics(x: number, y: number, w: number, h: number, rxIn: number, ryIn: number): Cubic[] {
  if (rxIn <= 0 || ryIn <= 0)
    return [
      lineCubic(x, y, x + w, y),
      lineCubic(x + w, y, x + w, y + h),
      lineCubic(x + w, y + h, x, y + h),
      lineCubic(x, y + h, x, y),
    ];
  const rx = Math.min(rxIn, w / 2);
  const ry = Math.min(ryIn, h / 2);
  const k = K_CIRCLE;
  const out: Cubic[] = [];
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    if (x0 !== x1 || y0 !== y1) out.push(lineCubic(x0, y0, x1, y1));
  };
  line(x + rx, y, x + w - rx, y);
  out.push([x + w - rx, y, x + w - rx + k * rx, y, x + w, y + ry - k * ry, x + w, y + ry]);
  line(x + w, y + ry, x + w, y + h - ry);
  out.push([x + w, y + h - ry, x + w, y + h - ry + k * ry, x + w - rx + k * rx, y + h, x + w - rx, y + h]);
  line(x + w - rx, y + h, x + rx, y + h);
  out.push([x + rx, y + h, x + rx - k * rx, y + h, x, y + h - ry + k * ry, x, y + h - ry]);
  line(x, y + h - ry, x, y + ry);
  out.push([x, y + ry, x, y + ry - k * ry, x + rx - k * rx, y, x + rx, y]);
  return out;
}

function pointsOf(s: string | undefined): [number, number][] {
  const v = (s ?? "")
    .trim()
    .split(/[\s,]+/)
    .filter((t) => t !== "")
    .map(Number);
  if (v.some((x) => !Number.isFinite(x))) throw new SvgError("points: ungültige Zahl");
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < v.length; i += 2) out.push([v[i] as number, v[i + 1] as number]);
  return out;
}

function polyCubics(pts: [number, number][], close: boolean): Cubic[] {
  const out: Cubic[] = [];
  for (let i = 0; i + 1 < pts.length; i++) {
    const a = pts[i] as [number, number];
    const b = pts[i + 1] as [number, number];
    if (a[0] !== b[0] || a[1] !== b[1]) out.push(lineCubic(a[0], a[1], b[0], b[1]));
  }
  if (close && pts.length > 2) {
    const a = pts[pts.length - 1] as [number, number];
    const b = pts[0] as [number, number];
    if (a[0] !== b[0] || a[1] !== b[1]) out.push(lineCubic(a[0], a[1], b[0], b[1]));
  }
  return out;
}

// ---------- Darstellungsrahmen ----------

/** viewBox → Rahmen (x, y, w, h) nach preserveAspectRatio */
function viewBoxMatrix(
  vb: number[],
  vx: number,
  vy: number,
  vw: number,
  vh: number,
  par: string | undefined,
): Matrix {
  const [bx, by, bw, bh] = vb as [number, number, number, number];
  let sx = vw / bw;
  let sy = vh / bh;
  const p = (par ?? "xMidYMid meet").trim().split(/\s+/);
  const align = p[0] === "defer" ? (p[1] ?? "xMidYMid") : (p[0] ?? "xMidYMid");
  const slice = p.includes("slice");
  let tx = vx - bx * sx;
  let ty = vy - by * sy;
  if (align !== "none") {
    const s = slice ? Math.max(sx, sy) : Math.min(sx, sy);
    sx = sy = s;
    const fx = align.includes("xMid") ? 0.5 : align.includes("xMax") ? 1 : 0;
    const fy = align.includes("YMid") ? 0.5 : align.includes("YMax") ? 1 : 0;
    tx = vx - bx * s + fx * (vw - bw * s);
    ty = vy - by * s + fy * (vh - bh * s);
  }
  return [sx, 0, 0, sy, tx, ty];
}

function parseViewBox(s: string | undefined): number[] | null {
  if (!s) return null;
  const v = s
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (v.length !== 4 || v.some((x) => !Number.isFinite(x)) || (v[2] as number) <= 0 || (v[3] as number) <= 0)
    return null;
  return v;
}

// ---------- Leser ----------

/** Elemente, die nie gezeichnet werden und nicht als „ignoriert“ zählen */
const SILENT = new Set([
  "defs",
  "symbol",
  "metadata",
  "title",
  "desc",
  "namedview",
  "style",
  "linearGradient",
  "radialGradient",
  "pattern",
  "clipPath",
  "mask",
  "marker",
  "filter",
  "RDF",
  "Work",
]);
const CONTAINERS = new Set(["g", "a", "switch", "svg"]);
const MAX_USE_DEPTH = 16;

export interface SvgReadOptions extends Partial<XmlLimits> {
  /** Pfadbefehle insgesamt */
  maxCommands?: number;
}

/** SVG-Text → Umrisse in px (bzw. Nutzereinheiten ohne absolute Größe), y nach unten. */
export function readSvg(text: string, opts: SvgReadOptions = {}): ImportSource {
  const limits: XmlLimits = { ...XML_LIMITS, ...opts };
  const root = parseXml(text, limits);
  if (root.name !== "svg") throw new SvgError("Keine SVG-Datei (Wurzelelement ist nicht <svg>)");
  const ignored = new Map<string, number>();
  const rules: Rule[] = [];
  const ids = new Map<string, XmlElement>();
  const index = (el: XmlElement) => {
    if (el.name === "style") parseStyleSheet(el.text, rules, ignored);
    const id = el.attrs.id;
    if (id !== undefined && !ids.has(id)) ids.set(id, el);
    for (const c of el.children) index(c);
  };
  index(root);
  rules.sort((a, b) => a.spec - b.spec || a.order - b.order);

  // äußerer Rahmen
  let unit: number | null = null;
  let base: Matrix = IDENTITY;
  const vb = parseViewBox(root.attrs.viewBox);
  let wpx = absolutePx(root.attrs.width);
  let hpx = absolutePx(root.attrs.height);
  if (vb) {
    if (wpx !== null && hpx === null) hpx = (wpx * (vb[3] as number)) / (vb[2] as number);
    if (hpx !== null && wpx === null) wpx = (hpx * (vb[2] as number)) / (vb[3] as number);
    if (wpx !== null && hpx !== null) {
      base = viewBoxMatrix(vb, 0, 0, wpx, hpx, root.attrs.preserveAspectRatio);
      unit = METERS_PER_PX;
    }
  } else if (wpx !== null || hpx !== null) unit = METERS_PER_PX;

  const outlines: ImportOutline[] = [];
  const budget = { commands: opts.maxCommands ?? 200_000 };
  let strokeApprox = 0;

  const computed = (el: XmlElement, parent: Style): Style => {
    const st: Style = {};
    for (const p of INHERITED) if (parent[p] !== undefined) st[p] = parent[p];
    for (const p of PROPS) {
      const v = el.attrs[p];
      if (v !== undefined) st[p] = v.trim();
    }
    const cls = (el.attrs.class ?? "").split(/\s+/).filter((c) => c !== "");
    for (const r of rules) {
      if (r.tag && r.tag !== el.name) continue;
      if (r.id && r.id !== el.attrs.id) continue;
      if (!r.classes.every((c) => cls.includes(c))) continue;
      Object.assign(st, r.decls);
    }
    if (el.attrs.style) Object.assign(st, parseDecls(el.attrs.style));
    for (const p of PROPS) if (st[p] === "inherit") st[p] = parent[p];
    return st;
  };

  const emit = (el: XmlElement, st: Style, m: Matrix, subs: SubPath[]) => {
    if (st.visibility === "hidden" || st.visibility === "collapse") return;
    const fillKey = el.name === "line" ? null : colorKey(st.fill ?? "#000000");
    const strokeKey = colorKey(st.stroke);
    if (subs.length === 0 || (fillKey === null && strokeKey === null)) return;
    for (const a of ["clip-path", "mask", "filter"]) if (el.attrs[a] !== undefined) bump(ignored, a);
    const contours: ImportContour[] = subs.map((s) => ({
      cubics: s.cubics.map((c) => mapCubic(m, c)),
      closed: s.closed,
    }));
    const o: ImportOutline = {
      contours,
      fillRule: st["fill-rule"] === "evenodd" ? "evenodd" : "nonzero",
      fill: fillKey !== null,
      group: (fillKey ?? strokeKey) as string,
    };
    if (strokeKey !== null) {
      const det = Math.abs(m[0] * m[3] - m[1] * m[2]);
      // Singulärwerte der linearen Abbildung
      const p = m[0] * m[0] + m[1] * m[1] + m[2] * m[2] + m[3] * m[3];
      const disc = Math.sqrt(Math.max(0, p * p - 4 * det * det));
      const s1 = Math.sqrt((p + disc) / 2);
      const s2 = Math.sqrt(Math.max(0, (p - disc) / 2));
      if (s2 > 0 && s1 / s2 > 1.5) strokeApprox++;
      const join = st["stroke-linejoin"];
      const cap = st["stroke-linecap"];
      o.stroke = {
        width: num(st["stroke-width"], 1) * Math.sqrt(det),
        join: (join === "round" || join === "bevel" ? join : "miter") as StrokeJoin,
        cap: (cap === "round" || cap === "square" ? cap : "butt") as StrokeCap,
      };
    }
    const name = el.attrs.id ?? el.attrs["inkscape:label"];
    if (name !== undefined) o.name = name;
    outlines.push(o);
  };

  const shapeOf = (el: XmlElement): SubPath[] | null => {
    const a = el.attrs;
    switch (el.name) {
      case "path":
        return a.d ? parsePathData(a.d, budget) : [];
      case "rect": {
        const w = num(a.width);
        const h = num(a.height);
        if (!(w > 0 && h > 0)) return [];
        let rx = lengthPx(a.rx);
        let ry = lengthPx(a.ry);
        if (rx === null) rx = ry;
        if (ry === null) ry = rx;
        return [{ cubics: rectCubics(num(a.x), num(a.y), w, h, rx ?? 0, ry ?? 0), closed: true }];
      }
      case "circle": {
        const r = num(a.r);
        return r > 0 ? [{ cubics: ellipseCubics(num(a.cx), num(a.cy), r, r), closed: true }] : [];
      }
      case "ellipse": {
        const rx = num(a.rx);
        const ry = num(a.ry);
        return rx > 0 && ry > 0
          ? [{ cubics: ellipseCubics(num(a.cx), num(a.cy), rx, ry), closed: true }]
          : [];
      }
      case "line": {
        const c = polyCubics(
          [
            [num(a.x1), num(a.y1)],
            [num(a.x2), num(a.y2)],
          ],
          false,
        );
        return c.length > 0 ? [{ cubics: c, closed: false }] : [];
      }
      case "polyline":
      case "polygon": {
        const c = polyCubics(pointsOf(a.points), el.name === "polygon");
        return c.length > 0 ? [{ cubics: c, closed: el.name === "polygon" }] : [];
      }
      default:
        return null;
    }
  };

  const visit = (el: XmlElement, parentStyle: Style, parentM: Matrix, useStack: string[]) => {
    const st = computed(el, parentStyle);
    if (st.display === "none") return;
    const op = st.opacity !== undefined ? Number(st.opacity) : 1;
    if (op === 0) return;
    let m = mul(parentM, parseTransform(el.attrs.transform));
    if (el.name === "svg" && el !== root) {
      const x = num(el.attrs.x);
      const y = num(el.attrs.y);
      m = mul(m, [1, 0, 0, 1, x, y]);
      const vbn = parseViewBox(el.attrs.viewBox);
      const w = absolutePx(el.attrs.width);
      const h = absolutePx(el.attrs.height);
      if (vbn && w !== null && h !== null)
        m = mul(m, viewBoxMatrix(vbn, 0, 0, w, h, el.attrs.preserveAspectRatio));
    }
    if (CONTAINERS.has(el.name)) {
      for (const c of el.children) visit(c, st, m, useStack);
      return;
    }
    if (el.name === "use") {
      const href = el.attrs.href ?? el.attrs["xlink:href"] ?? "";
      if (!href.startsWith("#")) {
        bump(ignored, "use-external");
        return;
      }
      const id = href.slice(1);
      const ref = ids.get(id);
      if (!ref) {
        bump(ignored, "use-missing");
        return;
      }
      if (useStack.includes(id) || useStack.length >= MAX_USE_DEPTH) {
        bump(ignored, "use-cycle");
        return;
      }
      const mu = mul(m, [1, 0, 0, 1, num(el.attrs.x), num(el.attrs.y)]);
      const stack = [...useStack, id];
      if (ref.name === "symbol") for (const c of ref.children) visit(c, st, mu, stack);
      else visit(ref, st, mu, stack);
      return;
    }
    if (SILENT.has(el.name)) return;
    const subs = shapeOf(el);
    if (subs === null) {
      bump(ignored, el.name);
      return;
    }
    emit(el, st, m, subs);
  };

  // Wurzel: Stil und Transformation des äußeren svg, Kinder im Rahmen
  const rootStyle = computed(root, {});
  if (rootStyle.display !== "none")
    for (const c of root.children) visit(c, rootStyle, mul(base, parseTransform(root.attrs.transform)), []);

  const ign: IgnoredInfo[] = [...ignored].map(([what, count]) => ({ what, count }));
  const out: ImportSource = { outlines, yDown: true, unit, ignored: ign };
  if (wpx !== null && hpx !== null) out.viewport = { x: 0, y: 0, width: wpx, height: hpx };
  else if (vb)
    out.viewport = {
      x: vb[0] as number,
      y: vb[1] as number,
      width: vb[2] as number,
      height: vb[3] as number,
    };
  if (strokeApprox > 0) out.strokeApprox = strokeApprox;
  return out;
}
