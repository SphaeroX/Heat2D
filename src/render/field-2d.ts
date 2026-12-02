// Feld und Overlays ohne WebGPU (CPU-Modus, Task_12): Temperaturfeld als RGBA mit derselben Farbformel
// wie `field.wgsl` (LUT-Index = round(clamp((T − min)/(max − min))·255)), Isothermen vereinfacht per
// Marching Squares auf den Zellmittelpunkten (bilinear wie die GPU, exakt für lineare Felder; der halbe
// Zellrand außerhalb der Mittelpunkte bleibt frei) und Wärmestrompfeile als Canvas-2D-Pfade mit
// denselben Maßen wie `overlay.wgsl` (Kern 1 CSS-px, Halo 1 CSS-px je Seite, Deckkraft 0,85/0,55).

import {
  ARROW_DECADES,
  type ArrowMode,
  arrowLength,
  type ColorRange,
  type FieldViewRect,
  lutIndex,
} from "./scale";

/**
 * Schreibt das Feld θ = T − T_ref (zeilenweise, j = 0 unten) als RGBA in `out` (Bildzeile 0 = oben).
 * `lut` ist eine 256er-RGBA-Tabelle (`buildLut`).
 */
export function fieldToRgba(
  theta: ArrayLike<number>,
  nx: number,
  ny: number,
  tRef: number,
  range: ColorRange,
  lut: Uint8Array,
  out: Uint8ClampedArray,
): void {
  for (let j = 0; j < ny; j++) {
    const row = (ny - 1 - j) * nx;
    for (let i = 0; i < nx; i++) {
      const k = lutIndex((theta[j * nx + i] as number) + tRef, range.min, range.max) * 4;
      const o = (row + i) * 4;
      out[o] = lut[k] as number;
      out[o + 1] = lut[k + 1] as number;
      out[o + 2] = lut[k + 2] as number;
      out[o + 3] = 255;
    }
  }
}

/** Isothermen-Niveaus (K) im Bereich [minK, maxK]: (T − offsetK)/stepK ganzzahlig, höchstens 500. */
export function overlayLevels(minK: number, maxK: number, stepK: number, offsetK: number): number[] {
  if (!(stepK > 0) || !(maxK >= minK)) return [];
  const k0 = Math.ceil((minK - offsetK) / stepK - 1e-9);
  const k1 = Math.floor((maxK - offsetK) / stepK + 1e-9);
  const out: number[] = [];
  for (let k = k0; k <= k1 && out.length < 500; k++) out.push(offsetK + k * stepK);
  return out;
}

/**
 * Marching Squares auf den Zellmittelpunkten (Ecke (i, j) bei (i + ½, j + ½) Zellen) für das Niveau
 * `level` (gleiche Größe wie `field`). Sattelfälle über den Mittelwert der Ecken. Rückgabe: Strecken als
 * (x0, y0, x1, y1) in Zellkoordinaten (y nach oben).
 */
export function isothermSegments(
  field: ArrayLike<number>,
  nx: number,
  ny: number,
  level: number,
): Float32Array {
  const segs: number[] = [];
  const f = (i: number, j: number) => field[j * nx + i] as number;
  for (let j = 0; j < ny - 1; j++) {
    for (let i = 0; i < nx - 1; i++) {
      const a = f(i, j);
      const b = f(i + 1, j);
      const c = f(i + 1, j + 1);
      const d = f(i, j + 1);
      const idx = (a >= level ? 1 : 0) | (b >= level ? 2 : 0) | (c >= level ? 4 : 0) | (d >= level ? 8 : 0);
      if (idx === 0 || idx === 15) continue;
      const x = i + 0.5;
      const y = j + 0.5;
      const t = (u: number, v: number) => (u === v ? 0.5 : (level - u) / (v - u));
      // Kanten: 0 unten (a–b), 1 rechts (b–c), 2 oben (d–c), 3 links (a–d)
      const e = (k: number): [number, number] => {
        switch (k) {
          case 0:
            return [x + t(a, b), y];
          case 1:
            return [x + 1, y + t(b, c)];
          case 2:
            return [x + t(d, c), y + 1];
          default:
            return [x, y + t(a, d)];
        }
      };
      const add = (p: number, q: number) => {
        const [x0, y0] = e(p);
        const [x1, y1] = e(q);
        segs.push(x0, y0, x1, y1);
      };
      const centerUp = (a + b + c + d) / 4 >= level;
      switch (idx) {
        case 1:
        case 14:
          add(3, 0);
          break;
        case 2:
        case 13:
          add(0, 1);
          break;
        case 3:
        case 12:
          add(3, 1);
          break;
        case 4:
        case 11:
          add(1, 2);
          break;
        case 6:
        case 9:
          add(0, 2);
          break;
        case 7:
        case 8:
          add(3, 2);
          break;
        case 5:
          if (centerUp) {
            add(0, 1);
            add(2, 3);
          } else {
            add(3, 0);
            add(1, 2);
          }
          break;
        case 10:
          if (centerUp) {
            add(3, 0);
            add(1, 2);
          } else {
            add(0, 1);
            add(2, 3);
          }
          break;
      }
    }
  }
  return Float32Array.from(segs);
}

/** Deckkraft von Kern und Halo der Feld-Overlays (wie `overlay.wgsl`). */
const INK_A = 0.85;
const HALO_A = 0.55;

export interface Overlay2dOptions {
  theta: ArrayLike<number>;
  nx: number;
  ny: number;
  tRef: number;
  view: FieldViewRect;
  /** Isothermen: Abstand und Versatz (273,15 K bei °C-Niveaus), Feldbereich für die Niveaus */
  isotherms: { stepK: number; offsetK: number; minK: number; maxK: number } | null;
  /** Pfeile (x, y, q_x, q_y je Pfeil, Zellkoordinaten), Referenzbetrag und größte Länge in CSS-px */
  arrows: { data: ArrayLike<number>; mode: ArrowMode; qRef: number; maxCssPx: number } | null;
  /** Farben aus den Design-Tokens `--overlay-ink` und `--overlay-halo` */
  ink: string;
  halo: string;
}

/** Zeichnet Isothermen und Pfeile über das Feld (Canvas in Gerätepixeln, vorher geleert). */
export function drawOverlay2d(ctx: CanvasRenderingContext2D, o: Overlay2dOptions): void {
  const v = o.view;
  const px = v.dpr;
  const fx = (x: number) => v.field.x + (x / o.nx) * v.field.w;
  const fy = (y: number) => v.field.y + (1 - y / o.ny) * v.field.h;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, v.width, v.height);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const iso = o.isotherms;
  if (iso && iso.stepK > 0) {
    const path = new Path2D();
    for (const L of overlayLevels(iso.minK, iso.maxK, iso.stepK, iso.offsetK)) {
      const seg = isothermSegments(o.theta, o.nx, o.ny, L - o.tRef);
      for (let k = 0; k < seg.length; k += 4) {
        path.moveTo(fx(seg[k] as number), fy(seg[k + 1] as number));
        path.lineTo(fx(seg[k + 2] as number), fy(seg[k + 3] as number));
      }
    }
    stroke(ctx, path, o, px);
  }
  const ar = o.arrows;
  if (ar && ar.qRef > 0) {
    const shafts = new Path2D();
    const heads = new Path2D();
    const lmax = ar.maxCssPx * px;
    for (let k = 0; k + 3 < ar.data.length; k += 4) {
      const qx = ar.data[k + 2] as number;
      const qy = ar.data[k + 3] as number;
      const m = Math.hypot(qx, qy);
      const len = arrowLength(m, ar.qRef, ar.mode, lmax);
      if (len < 2 * px) continue;
      const dx = qx / m;
      const dy = -qy / m;
      const cx = fx(ar.data[k] as number);
      const cy = fy(ar.data[k + 1] as number);
      const hl = Math.min(5 * px, 0.5 * len);
      const hw = 0.7 * hl;
      const tipX = cx + dx * 0.5 * len;
      const tipY = cy + dy * 0.5 * len;
      const baseX = tipX - dx * hl;
      const baseY = tipY - dy * hl;
      shafts.moveTo(cx - dx * 0.5 * len, cy - dy * 0.5 * len);
      shafts.lineTo(baseX, baseY);
      heads.moveTo(tipX, tipY);
      heads.lineTo(baseX - dy * hw, baseY + dx * hw);
      heads.lineTo(baseX + dy * hw, baseY - dx * hw);
      heads.closePath();
    }
    stroke(ctx, shafts, o, px, heads);
  }
}

/** Halo (schwarz, 3 CSS-px) und darüber Kern (weiß, 1 CSS-px); Spitzen zusätzlich gefüllt. */
function stroke(
  ctx: CanvasRenderingContext2D,
  path: Path2D,
  o: Overlay2dOptions,
  px: number,
  fill?: Path2D,
): void {
  ctx.globalAlpha = HALO_A;
  ctx.strokeStyle = o.halo;
  ctx.fillStyle = o.halo;
  ctx.lineWidth = 3 * px;
  ctx.stroke(path);
  if (fill) {
    ctx.lineWidth = 2 * px;
    ctx.stroke(fill);
    ctx.fill(fill);
  }
  ctx.globalAlpha = INK_A;
  ctx.strokeStyle = o.ink;
  ctx.fillStyle = o.ink;
  ctx.lineWidth = px;
  ctx.stroke(path);
  if (fill) ctx.fill(fill);
  ctx.globalAlpha = 1;
}

/** Zehnerlogarithmus-Dekaden der Pfeillänge (Legende, wie die GPU). */
export const OVERLAY_ARROW_DECADES = ARROW_DECADES;
