// CPU-Referenz der Rasterung (f64): Teilzellen-Abdeckung per Abstandsfeld + exaktem Halbebenen-Schnitt,
// Zusammensetzen der Formen in Zeichenreihenfolge, Mischung der Stoffwerte. Verfahren und Mischungsregel:
// docs/research/Task_06-szenenmodell-rasterung.md. Der GPU-Kernel raster.wgsl setzt dasselbe um.

import type { SceneDocument } from "../../core/scene/types";
import type { Grid } from "../ref/problem";
import { halfPlaneCoverage, segmentCoverage } from "./coverage";
import { allocateFields, type CellRegion, F, FIELD_COUNT, fullRegion, type RasterFields } from "./fields";
import { type SdfOut, shapeSdf } from "./sdf";
import { compileShapes, type RasterScene, ROLE, S, SHAPE_STRIDE } from "./shapes";

/** Teilzellen je Richtung (gerade); 4 × 4 je Zelle. */
export const DEFAULT_SUBSAMPLES = 4;
/** Höchstzahl Ecken des Restpolygons einer Teilzelle (danach Näherung wie Alpha-Überblendung). */
export const MAX_CLIP_VERTICES = 16;

interface Acc {
  rc: number;
  rcT0: number;
  fix: number;
  fixT: number;
  heat: number;
  fluid: number;
  ka: number;
  ik: number;
  heatZ: number;
  heatSlot: number;
  /** Orientierung der Grenzfläche: Anteile n_x², n_y² (Summe 1) */
  mxx: number;
  myy: number;
}

function clip(
  ix: Float64Array,
  iy: Float64Array,
  n: number,
  a: number,
  b: number,
  s: number,
  ox: Float64Array,
  oy: Float64Array,
): number {
  let m = 0;
  for (let i = 0; i < n; i++) {
    const j = i + 1 === n ? 0 : i + 1;
    const xp = ix[i] as number;
    const yp = iy[i] as number;
    const xq = ix[j] as number;
    const yq = iy[j] as number;
    const fp = a * xp + b * yp - s;
    const fq = a * xq + b * yq - s;
    if (fp <= 0) {
      ox[m] = xp;
      oy[m] = yp;
      m++;
    }
    if ((fp < 0 && fq > 0) || (fp > 0 && fq < 0)) {
      const t = fp / (fp - fq);
      ox[m] = xp + t * (xq - xp);
      oy[m] = yp + t * (yq - yp);
      m++;
    }
  }
  return m;
}

function area(x: Float64Array, y: Float64Array, n: number): number {
  let A = 0;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    A += (x[j] as number) * (y[i] as number) - (x[i] as number) * (y[j] as number);
  }
  return Math.abs(A) / 2;
}

/** Rasterung mit wiederverwendbaren Arbeitspuffern. */
class CpuRaster {
  private readonly rx = new Float64Array(MAX_CLIP_VERTICES + 1);
  private readonly ry = new Float64Array(MAX_CLIP_VERTICES + 1);
  private readonly tx = new Float64Array(MAX_CLIP_VERTICES + 1);
  private readonly ty = new Float64Array(MAX_CLIP_VERTICES + 1);
  private readonly ux = new Float64Array(MAX_CLIP_VERTICES + 1);
  private readonly uy = new Float64Array(MAX_CLIP_VERTICES + 1);
  private readonly sdf: SdfOut = { d: 0, nx: 0, ny: 0 };
  private readonly acc: Acc = {
    rc: 0,
    rcT0: 0,
    fix: 0,
    fixT: 0,
    heat: 0,
    fluid: 0,
    ka: 0,
    ik: 0,
    heatZ: -1,
    heatSlot: -1,
    mxx: 1,
    myy: 0,
  };

  constructor(
    private readonly sc: RasterScene,
    private readonly pad: number,
  ) {}

  private culled(idx: number, x: number, y: number): boolean {
    const o = idx * SHAPE_STRIDE;
    const sh = this.sc.shapes;
    const p = this.pad;
    return (
      x < (sh[o + S.BX0] as number) - p ||
      x > (sh[o + S.BX1] as number) + p ||
      y < (sh[o + S.BY0] as number) - p ||
      y > (sh[o + S.BY1] as number) + p
    );
  }

  private add(idx: number, w: number): void {
    if (w <= 0) return;
    const a = this.acc;
    const sh = this.sc.shapes;
    const o = idx * SHAPE_STRIDE;
    const k = sh[o + S.K] as number;
    const rc = sh[o + S.RHOCP] as number;
    a.rc += w * rc;
    a.rcT0 += w * rc * (sh[o + S.T0] as number);
    a.fluid += w * (sh[o + S.FLUID] as number);
    a.ka += w * k;
    a.ik += w / k;
    const role = sh[o + S.ROLE];
    if (role === ROLE.fixed) {
      a.fix += w;
      a.fixT += w * (sh[o + S.FIXED_T] as number);
    } else if (role === ROLE.heater) {
      a.heat += w;
      if (idx > a.heatZ) {
        a.heatZ = idx;
        a.heatSlot = sh[o + S.HEAT_SLOT] as number;
      }
    }
  }

  private addBackground(w: number): void {
    if (w <= 0) return;
    const a = this.acc;
    const bg = this.sc.background;
    a.rc += w * bg.rhoCp;
    a.rcT0 += w * bg.rhoCp * bg.t0;
    a.fluid += w * bg.fluid;
    a.ka += w * bg.k;
    a.ik += w / bg.k;
  }

  /** Zusammensetzen in einer Teilzelle hx × hy um (px, py); Ergebnis in `acc` (Summe der Gewichte = 1). */
  sampleArea(px: number, py: number, hx: number, hy: number): void {
    const a = this.acc;
    a.rc = a.rcT0 = a.fix = a.fixT = a.heat = a.fluid = a.ka = a.ik = 0;
    let mxx = 0;
    let myy = 0;
    const A = hx * hy;
    let rx = this.rx;
    let ry = this.ry;
    let sx = this.ux;
    let sy = this.uy;
    rx[0] = -hx / 2;
    ry[0] = -hy / 2;
    rx[1] = hx / 2;
    ry[1] = -hy / 2;
    rx[2] = hx / 2;
    ry[2] = hy / 2;
    rx[3] = -hx / 2;
    ry[3] = hy / 2;
    let rn = 4;
    let areaR = A;
    let exact = true;
    const out = this.sdf;
    for (let idx = this.sc.count - 1; idx >= 0; idx--) {
      if (this.culled(idx, px, py)) continue;
      shapeSdf(this.sc.shapes, idx, this.sc.vertices, px, py, out);
      const c = halfPlaneCoverage(-out.d, Math.abs(out.nx) * hx, Math.abs(out.ny) * hy);
      if (c <= 0) continue;
      let w: number;
      if (c >= 1) {
        w = areaR / A;
        areaR = 0;
      } else {
        if (exact && rn < MAX_CLIP_VERTICES) {
          const m = clip(rx, ry, rn, out.nx, out.ny, -out.d, this.tx, this.ty);
          w = area(this.tx, this.ty, m) / A;
          rn = clip(rx, ry, rn, -out.nx, -out.ny, out.d, sx, sy);
          [rx, sx] = [sx, rx];
          [ry, sy] = [sy, ry];
          areaR = rn >= 3 ? area(rx, ry, rn) : 0;
        } else {
          exact = false;
          w = (c * areaR) / A;
          areaR *= 1 - c;
        }
      }
      // Laminat-Orientierung: gewichtetes Mittel n·nᵀ der Kanten in der Teilzelle, Gewicht w(1 − w)(1 − c)
      // (stetig in der Geometrie; streifende oder fast ganz deckende Kanten zählen kaum)
      if (c < 1) {
        const om = w * (1 - w) * (1 - c);
        mxx += om * out.nx * out.nx;
        myy += om * out.ny * out.ny;
      }
      this.add(idx, w);
      if (areaR <= 1e-14 * A) {
        areaR = 0;
        break;
      }
    }
    this.addBackground(areaR / A);
    const om = mxx + myy;
    a.mxx = om > 0 ? mxx / om : 1;
    a.myy = om > 0 ? myy / om : 0;
  }

  /**
   * Fluidanteil einer Strecke der Länge h um (px, py) in Richtung e = (ex, ey) (Zellfläche).
   */
  sampleSegmentFluid(px: number, py: number, ex: number, ey: number, h: number): number {
    let t0 = -h / 2;
    let t1 = h / 2;
    let fluid = 0;
    const out = this.sdf;
    const sh = this.sc.shapes;
    for (let idx = this.sc.count - 1; idx >= 0; idx--) {
      if (this.culled(idx, px, py)) continue;
      shapeSdf(sh, idx, this.sc.vertices, px, py, out);
      const g = out.nx * ex + out.ny * ey;
      if (segmentCoverage(-out.d, Math.abs(g) * h) <= 0) continue;
      let inside: number;
      if (Math.abs(g) <= 1e-12) {
        inside = t1 - t0;
        t1 = t0;
      } else {
        const tau = -out.d / g;
        if (g > 0) {
          inside = Math.max(0, Math.min(t1, tau) - t0);
          t0 = Math.max(t0, tau);
        } else {
          inside = Math.max(0, t1 - Math.max(t0, tau));
          t1 = Math.min(t1, tau);
        }
      }
      fluid += (inside / h) * (sh[idx * SHAPE_STRIDE + S.FLUID] as number);
      if (t1 - t0 <= 1e-14 * h) {
        t1 = t0;
        break;
      }
    }
    return fluid + ((t1 - t0) / h) * this.sc.background.fluid;
  }

  get state(): Acc {
    return this.acc;
  }
  resetHeat(): void {
    this.acc.heatZ = -1;
    this.acc.heatSlot = -1;
  }
}

/** Rastert `region` des Gitters in `out` (andere Zellen bleiben unverändert). */
export function rasterizeCpu(
  sc: RasterScene,
  grid: Grid,
  out: RasterFields,
  region: CellRegion = fullRegion(grid),
  subsamples = DEFAULT_SUBSAMPLES,
): void {
  const Sn = subsamples;
  if (!(Number.isInteger(Sn) && Sn >= 2 && Sn % 2 === 0 && Sn <= 8)) {
    throw new RangeError(`Teilzellen ${Sn}: gerade Zahl 2…8 erwartet`);
  }
  if (out.grid.nx !== grid.nx || out.grid.ny !== grid.ny)
    throw new RangeError("Feldgröße passt nicht zum Gitter");
  const { nx, dx, dy } = grid;
  const hx = dx / Sn;
  const hy = dy / Sn;
  const r = new CpuRaster(sc, 0.5 * (hx + hy) * (1 + 1e-9));
  const half = Sn / 2;
  const Rw = new Float64Array(Sn);
  const Re = new Float64Array(Sn);
  const Rs = new Float64Array(Sn);
  const Rn = new Float64Array(Sn);
  const inv = 1 / (Sn * Sn);
  const d = out.data;
  for (let j = region.j0; j < region.j1; j++) {
    for (let i = region.i0; i < region.i1; i++) {
      Rw.fill(0);
      Re.fill(0);
      Rs.fill(0);
      Rn.fill(0);
      let rc = 0;
      let rcT0 = 0;
      let fix = 0;
      let fixT = 0;
      let heat = 0;
      let fluid = 0;
      r.resetHeat();
      for (let b = 0; b < Sn; b++) {
        const py = (j + (b + 0.5) / Sn) * dy;
        for (let a = 0; a < Sn; a++) {
          const px = (i + (a + 0.5) / Sn) * dx;
          r.sampleArea(px, py, hx, hy);
          const s = r.state;
          rc += s.rc;
          rcT0 += s.rcT0;
          fix += s.fix;
          fixT += s.fixT;
          heat += s.heat;
          fluid += s.fluid;
          // Laminat-Regel je Teilzelle: normal zur Kante Reihe (harmonisch), tangential parallel (arithmetisch)
          const kh = 1 / s.ik;
          const kxx = s.mxx * kh + s.myy * s.ka;
          const kyy = s.myy * kh + s.mxx * s.ka;
          if (a < half) Rw[b] = (Rw[b] as number) + 1 / kxx;
          else Re[b] = (Re[b] as number) + 1 / kxx;
          if (b < half) Rs[a] = (Rs[a] as number) + 1 / kyy;
          else Rn[a] = (Rn[a] as number) + 1 / kyy;
        }
      }
      // Halbzelle: Reihenschaltung längs, Parallelschaltung quer
      let kW = 0;
      let kE = 0;
      let kS = 0;
      let kN = 0;
      let openW = 0;
      let openS = 0;
      for (let m = 0; m < Sn; m++) {
        kW += half / (Rw[m] as number);
        kE += half / (Re[m] as number);
        kS += half / (Rs[m] as number);
        kN += half / (Rn[m] as number);
        openW += r.sampleSegmentFluid(i * dx, (j + (m + 0.5) / Sn) * dy, 0, 1, hy);
        openS += r.sampleSegmentFluid((i + (m + 0.5) / Sn) * dx, j * dy, 1, 0, hx);
      }
      const o = (j * nx + i) * FIELD_COUNT;
      d[o + F.RHOCP] = rc * inv;
      d[o + F.K_W] = kW / Sn;
      d[o + F.K_E] = kE / Sn;
      d[o + F.K_S] = kS / Sn;
      d[o + F.K_N] = kN / Sn;
      d[o + F.FIXED] = fix * inv;
      d[o + F.FIXED_TW] = fixT * inv;
      d[o + F.HEAT] = heat * inv;
      d[o + F.HEAT_ID] = r.state.heatSlot;
      d[o + F.RC_T0] = rcT0 * inv;
      d[o + F.SOLID] = 1 - fluid * inv;
      d[o + F.OPEN_W] = openW / Sn;
      d[o + F.OPEN_S] = openS / Sn;
    }
  }
}

/** Vollständige CPU-Rasterung eines Dokuments. */
export function rasterizeScene(
  doc: SceneDocument,
  opts: { subsamples?: number; heaterSlots?: Map<string, number> } = {},
): RasterFields {
  const grid: Grid = {
    nx: doc.grid.nx,
    ny: doc.grid.ny,
    dx: doc.domain.width / doc.grid.nx,
    dy: doc.domain.height / doc.grid.ny,
  };
  const out = allocateFields(grid);
  rasterizeCpu(compileShapes(doc, opts.heaterSlots), grid, out, fullRegion(grid), opts.subsamples);
  return out;
}
