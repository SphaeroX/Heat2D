// Zusatzansichten (Task_33) als Bildschirm-Primitive: Linien (Wärmestromlinien, Sichtfaktorlinien,
// Sonnenstrahlen, Raster, Linealstriche), Pfeilspitzen (Geschwindigkeitspfeile) und Texte (Linealbeschriftung).
// Dieselben Primitive zeichnet `FieldView.svelte` als SVG und der Bildexport (PNG, Video) mit Canvas 2D –
// Geometrie nur hier. Rein bis auf `drawPrimitives` (Canvas 2D). Achromatisch wie alle Feld-Overlays.

import type { Pt, RulerTick, SunRay, ViewFactorLine } from "./view-models";
import { rulerTicks } from "./view-models";

export interface ViewOverlayModel {
  domain: { width: number; height: number };
  /** Wärmestromlinien in m */
  fluxLines: Pt[][] | null;
  /** Geschwindigkeitspfeile: Ort in m, Geschwindigkeit in m/s; `ref` = Bezugsbetrag (volle Länge) */
  velocity: { arrows: { x: number; y: number; u: number; v: number }[]; spacing: number; ref: number } | null;
  viewFactors: ViewFactorLine[] | null;
  sunRays: SunRay[] | null;
  /** Rasterweite in m (= Fangraster), null = aus */
  grid: number | null;
  rulers: boolean;
}

export type LineKind = "flux" | "vf" | "sun" | "shadow" | "grid" | "ruler" | "velocity";

export interface Primitive {
  kind: LineKind;
  /** Punkte in Pixeln */
  pts: Pt[];
  /** Strichbreite des Kerns in px */
  width: number;
  /** Deckkraft 0…1 */
  alpha: number;
  /** gestrichelt (px) */
  dash?: [number, number];
  /** Pfeilspitze am Ende (Dreieck) */
  head?: Pt[];
}

export interface TextPrimitive {
  x: number;
  y: number;
  text: string;
  anchor: "start" | "middle" | "end";
}

const len = (a: Pt, b: Pt) => Math.hypot(b[0] - a[0], b[1] - a[1]);

/**
 * Primitive aus dem Modell. `toPx` bildet Weltkoordinaten (m) auf Pixel ab, `pxPerM` ist der Maßstab.
 * Lineale liegen innen an der unteren und linken Feldkante (Hauptmarken ≥ 64 px, Beschriftung in der Einheit
 * der Schrittweite), das Raster über dem ganzen Gebiet nur, wenn die Linien ≥ 8 px auseinander liegen.
 */
export function overlayPrimitives(
  m: ViewOverlayModel,
  toPx: (p: Pt) => Pt,
  pxPerM: number,
  decimal = ".",
): { lines: Primitive[]; texts: TextPrimitive[]; rulerUnit: string | null } {
  const lines: Primitive[] = [];
  const texts: TextPrimitive[] = [];
  const { width: W, height: H } = m.domain;
  if (m.grid && m.grid * pxPerM >= 8) {
    for (let k = 1; k * m.grid < W - 1e-12; k++)
      lines.push({
        kind: "grid",
        pts: [toPx([k * m.grid, 0]), toPx([k * m.grid, H])],
        width: 1,
        alpha: 0.25,
      });
    for (let k = 1; k * m.grid < H - 1e-12; k++)
      lines.push({
        kind: "grid",
        pts: [toPx([0, k * m.grid]), toPx([W, k * m.grid])],
        width: 1,
        alpha: 0.25,
      });
  }
  for (const l of m.fluxLines ?? []) {
    if (l.length < 2) continue;
    lines.push({ kind: "flux", pts: l.map(toPx), width: 1, alpha: 0.85 });
  }
  if (m.viewFactors && m.viewFactors.length > 0) {
    const fMax = Math.max(...m.viewFactors.map((v) => v.f));
    for (const v of m.viewFactors)
      lines.push({
        kind: "vf",
        pts: [toPx(v.a), toPx(v.b)],
        width: 0.5 + 2 * (v.f / fMax),
        alpha: 0.3 + 0.6 * (v.f / fMax),
      });
  }
  for (const r of m.sunRays ?? [])
    lines.push({
      kind: r.shadow ? "shadow" : "sun",
      pts: [toPx(r.a), toPx(r.b)],
      width: 1,
      alpha: 0.7,
      dash: [6, 4],
    });
  if (m.velocity && m.velocity.ref > 0) {
    const lMax = 0.85 * m.velocity.spacing * pxPerM;
    for (const a of m.velocity.arrows) {
      const s = Math.hypot(a.u, a.v);
      const l = Math.min(1, s / m.velocity.ref) * lMax;
      if (!(l >= 3)) continue;
      const c = toPx([a.x, a.y]);
      // Bildschirm: y nach unten
      const ux = a.u / s;
      const uy = -a.v / s;
      const tail: Pt = [c[0] - (ux * l) / 2, c[1] - (uy * l) / 2];
      const tip: Pt = [c[0] + (ux * l) / 2, c[1] + (uy * l) / 2];
      const b: Pt = [tip[0] - ux * 5, tip[1] - uy * 5];
      lines.push({
        kind: "velocity",
        pts: [tail, b],
        width: 1.25,
        alpha: 0.9,
        head: [tip, [b[0] - uy * 3, b[1] + ux * 3], [b[0] + uy * 3, b[1] - ux * 3]],
      });
    }
  }
  let rulerUnit: string | null = null;
  if (m.rulers) {
    const o = toPx([0, 0]);
    const ex = toPx([W, 0]);
    const ey = toPx([0, H]);
    const tx = rulerTicks(0, W, len(o, ex), 64, decimal);
    const ty = rulerTicks(0, H, len(o, ey), 64, decimal);
    rulerUnit = tx.unit;
    const tick = (t: RulerTick, axis: "x" | "y", unit: string) => {
      const p = axis === "x" ? toPx([t.value, 0]) : toPx([0, t.value]);
      const q: Pt = axis === "x" ? [p[0], p[1] - 8] : [p[0] + 8, p[1]];
      lines.push({ kind: "ruler", pts: [p, q], width: 1, alpha: 1 });
      texts.push(
        axis === "x"
          ? {
              x: p[0],
              y: p[1] - 11,
              text: t.value === 0 ? `0 ${unit}` : t.label,
              anchor: t.value === 0 ? "start" : "middle",
            }
          : { x: p[0] + 11, y: p[1] + 4, text: t.value === 0 ? "" : t.label, anchor: "start" },
      );
    };
    for (const t of tx.ticks) tick(t, "x", tx.unit);
    for (const t of ty.ticks) tick(t, "y", ty.unit);
  }
  return { lines, texts, rulerUnit };
}

/** Primitive mit Canvas 2D zeichnen (Bildexport): Halo dunkel, Kern hell (Tokens `--overlay-*`). */
export function drawPrimitives(
  ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
  p: { lines: Primitive[]; texts: TextPrimitive[] },
  style: { ink: string; halo: string; font: string },
): void {
  ctx.save();
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  for (const l of p.lines) {
    ctx.globalAlpha = l.alpha;
    ctx.setLineDash(l.dash ?? []);
    for (const [color, w] of [
      [style.halo, l.width + 2],
      [style.ink, l.width],
    ] as const) {
      ctx.strokeStyle = color;
      ctx.lineWidth = w;
      ctx.beginPath();
      for (const [k, [x, y]] of l.pts.entries()) k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      ctx.stroke();
    }
    if (l.head) {
      ctx.setLineDash([]);
      ctx.fillStyle = style.ink;
      ctx.strokeStyle = style.halo;
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (const [k, [x, y]] of l.head.entries()) k === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
  ctx.font = style.font;
  ctx.textBaseline = "alphabetic";
  for (const t of p.texts) {
    if (!t.text) continue;
    ctx.textAlign = t.anchor === "middle" ? "center" : t.anchor === "end" ? "right" : "left";
    ctx.lineWidth = 3;
    ctx.strokeStyle = style.halo;
    ctx.strokeText(t.text, t.x, t.y);
    ctx.fillStyle = style.ink;
    ctx.fillText(t.text, t.x, t.y);
  }
  ctx.restore();
}
