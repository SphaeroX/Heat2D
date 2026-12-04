// Direktstrahlung der Sonne (Task_17): Parallelbündel aus Richtung (cos β, sin β), energieerhaltend in
// Ereignis-Streifen zerlegt (Streifengrenzen = Projektionen aller Stück-Endpunkte, höchstens eine Zelle breit;
// je Streifen ein Strahl mit Leistung = Bestrahlungsstärke × Streifenbreite), Absorption am Fußabdruck des
// Streifens exakt auf die Zellen verteilt, Glas je Körperdurchquerung (α_s, τ_s, ρ_s = 1 − α_s − τ_s),
// diffuse Reflexion als kurzwellige Stoßfolge über die Sichtfaktoren aus Task_16. Ergebnis je Einheits-
// Bestrahlungsstärke (G₂D = 1 W/m²): Zellquellen S (W/m je Zelle) und Konten. Aufarbeitung:
// docs/research/Task_17-sonne-thermostat.md, 3–4 und 8. Task_40 (docs/research/Task_40-spiegel-heliostat.md):
// spiegelnder Anteil der Reflexion mit Mehrfachreflexion, Heliostaten (Normale = Winkelhalbierende von Sonne
// und Ziel), Photovoltaik (η des Absorbierten als elektrische Leistung). Kein DOM.

import { materialSolar } from "../../core/materials/library";
import { expandScene } from "../../core/scene/container";
import { sceneShades, shadeOutline } from "../../core/scene/shades";
import type { Material, SceneDocument } from "../../core/scene/types";
import { type RadiationModel, sceneSampler } from "../radiation/model";
import { buildBuckets, type PatchGeom, RAY_OFFSET, traceRay } from "../radiation/view-factors";

export interface SunDeposit {
  /** Profilwinkel, für den gerechnet wurde, rad */
  beta: number;
  /** absorbierte Leistung je Zelle bei G₂D = 1 W/m², W/m (auch in festen Zellen) */
  S: Float64Array;
  /** eintretende Leistung G₂D·(W|d_y| + H|d_x|) bei G₂D = 1, W/m */
  inflow: number;
  /** Direktstrahlung, die das Gebiet verlässt, W/m */
  transmittedOut: number;
  /** reflektierte (bzw. durch Glas diffus austretende) Leistung, die das Gebiet verlässt, W/m */
  reflectedOut: number;
  /** Stöße der diffusen Reflexion */
  bounces: number;
  /** elektrisch entnommene Leistung der Photovoltaik bei G₂D = 1, W/m (Task_40; 0 ohne) */
  electric: number;
  /** elektrische Leistung je Form (ID) bei G₂D = 1, W/m (Task_40) */
  electricByShape: Record<string, number>;
  /** von Verschattern abgefangene Leistung bei G₂D = 1, W/m (Task_41; 0 ohne) */
  shaded: number;
}

/** Höchstzahl gerichteter Reflexionen je Streifen (Task_40) */
const MAX_SPECULAR = 64;

/**
 * Normale eines Heliostaten (Task_40): Winkelhalbierende der Richtungen zur Sonne (cos β, sin β) und vom
 * Spiegel (cx, cy) zum Ziel (tx, ty). Spiegelung von −ŝ an n ergibt die Richtung zum Ziel.
 */
export function heliostatNormal(
  beta: number,
  cx: number,
  cy: number,
  tx: number,
  ty: number,
): [number, number] {
  const sx = Math.cos(beta);
  const sy = Math.sin(beta);
  const L = Math.hypot(tx - cx, ty - cy);
  if (!(L > 0)) return [sx, sy];
  const nx = sx + (tx - cx) / L;
  const ny = sy + (ty - cy) / L;
  const n = Math.hypot(nx, ny);
  return n > 0 ? [nx / n, ny / n] : [sx, sy];
}

const BOUNCE_TOL = 1e-9;
const MAX_BOUNCES = 200;

/**
 * Schnitt der Geraden o + t·d mit einem konvexen Polygon (gegen den Uhrzeigersinn), Cyrus-Beck: [t_ein, t_aus]
 * oder null (Task_41).
 */
function clipConvex(
  pts: readonly [number, number][],
  ox: number,
  oy: number,
  dx: number,
  dy: number,
): [number, number] | null {
  let t0 = Number.NEGATIVE_INFINITY;
  let t1 = Number.POSITIVE_INFINITY;
  const n = pts.length;
  for (let k = 0; k < n; k++) {
    const p = pts[k] as [number, number];
    const q = pts[(k + 1) % n] as [number, number];
    // äußere Normale der Kante p→q
    const nx = q[1] - p[1];
    const ny = -(q[0] - p[0]);
    const num = nx * (ox - p[0]) + ny * (oy - p[1]);
    const den = nx * dx + ny * dy;
    if (den === 0) {
      if (num > 0) return null;
      continue;
    }
    const t = -num / den;
    if (den < 0) t0 = Math.max(t0, t);
    else t1 = Math.min(t1, t);
    if (t0 >= t1) return null;
  }
  return [t0, t1];
}

/** Schnittparameter des Strahls o + t·d mit der Geraden durch das Stück (∞ bei Parallelität). */
function lineHit(p: PatchGeom, ox: number, oy: number, dx: number, dy: number): number {
  const ex = p.x1 - p.x0;
  const ey = p.y1 - p.y0;
  const den = dx * ey - dy * ex;
  if (den === 0) return Number.POSITIVE_INFINITY;
  return ((p.x0 - ox) * ey - (p.y0 - oy) * ex) / den;
}

export function sunDeposit(doc: SceneDocument, model: RadiationModel, beta: number): SunDeposit {
  const W = model.domain.width;
  const H = model.domain.height;
  const { nx, ny, dx: cw, dy: ch } = model;
  const hmin = Math.min(cw, ch);
  const n = nx * ny;
  const S = new Float64Array(n);
  const patches = model.patches;
  const lp = Math.max(1e-12, ...patches.map((p) => p.length));
  const at = sceneSampler(doc, lp);
  const solarOf = (key: string, m: Material | null) =>
    m ? materialSolar(key, m) : { absorptance: 1, transmittance: 0 };
  const dom = model.domain;
  const bk = buildBuckets(patches, dom);
  const diag = Math.hypot(W, H);
  const off = RAY_OFFSET * diag;
  // Laufrichtung d (zur Szene hin) und Querachse p
  const dX0 = -Math.cos(beta);
  const dY0 = -Math.sin(beta);
  const pX = -dY0;
  const pY = dX0;
  const cellOf = (x: number, y: number) => {
    const i = Math.min(nx - 1, Math.max(0, Math.floor(x / cw)));
    const j = Math.min(ny - 1, Math.max(0, Math.floor(y / ch)));
    return j * nx + i;
  };
  /** Leistung P gleichmäßig je Länge auf die Strecke a→b verteilen (exakt nach Zellen geschnitten). */
  const depositSegment = (ax: number, ay: number, bx: number, by: number, P: number) => {
    const ts = [0, 1];
    const ddx = bx - ax;
    const ddy = by - ay;
    if (ddx !== 0) {
      const lo = Math.ceil(Math.min(ax, bx) / cw);
      const hi = Math.floor(Math.max(ax, bx) / cw);
      for (let k = lo; k <= hi; k++) ts.push((k * cw - ax) / ddx);
    }
    if (ddy !== 0) {
      const lo = Math.ceil(Math.min(ay, by) / ch);
      const hi = Math.floor(Math.max(ay, by) / ch);
      for (let k = lo; k <= hi; k++) ts.push((k * ch - ay) / ddy);
    }
    const t = ts.filter((v) => v >= 0 && v <= 1).sort((a, b) => a - b);
    for (let k = 0; k + 1 < t.length; k++) {
      const t0 = t[k] as number;
      const t1 = t[k + 1] as number;
      if (t1 - t0 <= 0) continue;
      const tm = 0.5 * (t0 + t1);
      const c = cellOf(ax + tm * ddx, ay + tm * ddy);
      S[c] = (S[c] as number) + P * (t1 - t0);
    }
  };
  /** Punktdeposition (Randeintritt, hinter Glas) */
  const depositAt = (x: number, y: number, P: number) => {
    const c = cellOf(x, y);
    S[c] = (S[c] as number) + P;
  };
  // Konten
  let transmittedOut = 0;
  let reflectedOut = 0;
  let electric = 0;
  const electricByShape: Record<string, number> = {};
  // Task_41: Verschatter (nur Direktstrahl), konvexe Umrisse
  let shaded = 0;
  const shades = sceneShades(doc).map((s) => ({ tau: s.transmittance, pts: shadeOutline(s) }));
  /**
   * Abschwächung längs o + t·d für t ∈ (ta, tb): jeder noch nicht gekreuzte Verschatter mit Schnittlänge > 0
   * lässt τ durch; `crossed` hält die Verschatter dieser Geraden (jeder zählt je Gerade einmal).
   */
  const attenuate = (
    crossed: Set<number>,
    ox: number,
    oy: number,
    dx: number,
    dy: number,
    ta: number,
    tb: number,
    P: number,
  ) => {
    for (let k = 0; k < shades.length && P > 0; k++) {
      if (crossed.has(k)) continue;
      const sh = shades[k] as (typeof shades)[number];
      const c = clipConvex(sh.pts, ox, oy, dx, dy);
      if (!c || !(Math.min(c[1], tb) - Math.max(c[0], ta) > 1e-12 * diag)) continue;
      crossed.add(k);
      const lost = P * (1 - sh.tau);
      shaded += lost;
      P -= lost;
    }
    return P;
  };
  const bounce = new Float64Array(patches.length);
  // Task_40: je Stück spiegelnder Anteil, Heliostat-Normale, Photovoltaik
  const ex = expandScene(doc);
  const spec = new Float64Array(patches.length);
  const helio: ([number, number] | null)[] = patches.map(() => null);
  const pvEta = new Float64Array(patches.length);
  const pvId: string[] = patches.map(() => "");
  patches.forEach((q, j) => {
    if (q.kind !== "surface") return;
    const m = doc.materials[q.material];
    const { transmittance: tr } = solarOf(q.material, m ?? null);
    if (m?.solarSpecular && tr <= 0) spec[j] = m.solarSpecular;
    const sh = q.owner !== undefined && q.owner >= 0 ? ex.shapes[q.owner] : undefined;
    if (!sh) return;
    if (sh.heliostat)
      helio[j] = heliostatNormal(beta, sh.transform.x, sh.transform.y, sh.heliostat.x, sh.heliostat.y);
    if (sh.photovoltaic && sh.photovoltaic.efficiency > 0) {
      pvEta[j] = sh.photovoltaic.efficiency;
      pvId[j] = sh.id;
    }
  });
  /** Anteil η·absorbiert als Strom buchen; Rückgabe: als Wärme abzulegen */
  const heatPart = (j: number, absb: number): number => {
    const eta = pvEta[j] as number;
    if (eta === 0) return absb;
    const e = eta * absb;
    electric += e;
    const id = pvId[j] as string;
    electricByShape[id] = (electricByShape[id] ?? 0) + e;
    return absb - e;
  };

  /**
   * Weg durch einen (oder mehrere aneinanderliegende) halbdurchlässige Festkörper ab Punkt (x, y) im Körper:
   * je Körper ρ zurück (an das Stück `entry`, sonst aus dem Gebiet), α entlang der Sehne, τ weiter. Gibt den
   * Austrittspunkt (im Fluid) und die verbleibende Leistung zurück, oder null, wenn alles verbraucht ist.
   */
  const throughSolids = (
    x0: number,
    y0: number,
    P0: number,
    entry: number,
    dX: number,
    dY: number,
  ): [number, number, number] | null => {
    let x = x0;
    let y = y0;
    let P = P0;
    const step = 0.5 * hmin;
    for (let guard = 0; guard < 64; guard++) {
      const s = at(x, y);
      if (s.owner === -2) {
        transmittedOut += P;
        return null;
      }
      if (!s.m || s.m.phase === "fluid") return [x, y, P];
      const { absorptance: a, transmittance: tr } = solarOf(s.key, s.m);
      const rho = Math.max(0, 1 - a - tr);
      if (tr <= 0) {
        // undurchsichtig (z. B. hinter Glas oder am Gebietsrand): α hier, Rest diffus zurück
        depositAt(x, y, a * P);
        const r = P - a * P;
        if (entry >= 0) bounce[entry] = (bounce[entry] as number) + r;
        else reflectedOut += r;
        return null;
      }
      // Sehne durch diesen Körper abtasten
      const cells: number[] = [];
      let k = 0;
      let cx = x;
      let cy = y;
      for (; k < 100_000; k++) {
        const q = at(cx, cy);
        if (q.key !== s.key || q.owner !== s.owner) break;
        cells.push(cellOf(cx, cy));
        cx += step * dX;
        cy += step * dY;
      }
      const refl = rho * P;
      const absb = a * P;
      const rest = P - refl - absb;
      if (entry >= 0) bounce[entry] = (bounce[entry] as number) + refl;
      else reflectedOut += refl;
      for (const c of cells) S[c] = (S[c] as number) + absb / cells.length;
      x = cx;
      y = cy;
      P = rest;
    }
    // Abbruch (sehr viele Körper): Rest an Ort und Stelle absorbieren
    depositAt(x, y, P);
    return null;
  };

  /** Strahl ab Eintrittspunkt mit Leistung P; `w0`, `w1` = Querlage der Streifengrenzen relativ zur Mitte. */
  const traceStrip = (ex0: number, ey0: number, P0: number, w0: number, w1: number) => {
    let x = ex0;
    let y = ey0;
    let P = P0;
    // Laufrichtung: nach gerichteter Reflexion neu (Task_40); Fußabdruck nur bis zur ersten Reflexion
    let dX = dX0;
    let dY = dY0;
    let straight = true;
    let self = -1;
    // Task_41: Verschatter vor dem Gebiet (Gerade bis zur Sonne verlängert)
    let crossed = new Set<number>();
    if (shades.length > 0) {
      P = attenuate(crossed, x, y, dX, dY, Number.NEGATIVE_INFINITY, 0, P);
      if (!(P > 0)) return;
    }
    // Eintritt in einen Festkörper am Gebietsrand
    const first = at(x, y);
    if (first.m && first.m.phase !== "fluid") {
      const r = throughSolids(x, y, P, -1, dX, dY);
      if (!r) return;
      [x, y, P] = r;
    }
    for (let guard = 0; guard < 64 + MAX_SPECULAR && P > 0; guard++) {
      const j = traceRay(patches, bk, dom, self, x, y, dX, dY);
      self = -1;
      const pj = j >= 0 ? (patches[j] as (typeof patches)[number]) : null;
      if (!pj || pj.kind !== "surface") {
        if (shades.length > 0) P = attenuate(crossed, x, y, dX, dY, 0, Number.POSITIVE_INFINITY, P);
        transmittedOut += P;
        return;
      }
      const t = lineHit(pj, x, y, dX, dY);
      if (shades.length > 0) {
        P = attenuate(crossed, x, y, dX, dY, 0, t, P);
        if (!(P > 0)) return;
      }
      const hx = x + t * dX;
      const hy = y + t * dY;
      const key = pj.material;
      const m = doc.materials[key] ?? null;
      const { absorptance: a, transmittance: tr } = solarOf(key, m);
      if (tr <= 0) {
        // Fußabdruck des Streifens auf dem Stück, um ½ Zelle in den Körper versetzt
        const t0 = lineHit(pj, x + w0 * pX, y + w0 * pY, dX, dY);
        const t1 = lineHit(pj, x + w1 * pX, y + w1 * pY, dX, dY);
        const ox = -pj.nx * 0.5 * hmin;
        const oy = -pj.ny * 0.5 * hmin;
        const absb = a * P;
        const heat = heatPart(j, absb);
        if (straight && Number.isFinite(t0) && Number.isFinite(t1)) {
          depositSegment(
            x + w0 * pX + t0 * dX + ox,
            y + w0 * pY + t0 * dY + oy,
            x + w1 * pX + t1 * dX + ox,
            y + w1 * pY + t1 * dY + oy,
            heat,
          );
        } else depositAt(hx + ox, hy + oy, heat);
        // Task_40: gerichteter Anteil läuft weiter (Heliostat: nachgeführte Normale, nur Vorderseite)
        const refl = P - absb;
        const sj = spec[j] as number;
        const [nX, nY] = helio[j] ?? [pj.nx, pj.ny];
        const dn = dX * nX + dY * nY;
        const sP = sj > 0 && dn < 0 && guard < 64 + MAX_SPECULAR - 1 ? sj * refl : 0;
        bounce[j] = (bounce[j] as number) + (refl - sP);
        if (!(sP > 0)) return;
        let rx = dX - 2 * dn * nX;
        let ry = dY - 2 * dn * nY;
        const rl = Math.hypot(rx, ry);
        rx /= rl;
        ry /= rl;
        // Reflexion in die Fläche hinein (nachgeführte Normale gegen die Geometrie): diffus statt gerichtet
        if (rx * pj.nx + ry * pj.ny <= 0) {
          bounce[j] = (bounce[j] as number) + sP;
          return;
        }
        dX = rx;
        dY = ry;
        x = hx + pj.nx * off;
        y = hy + pj.ny * off;
        P = sP;
        straight = false;
        self = j;
        crossed = new Set<number>();
        continue;
      }
      // halbdurchlässig: in den Körper hinein
      const r = throughSolids(hx + dX * off, hy + dY * off, P, j, dX, dY);
      if (!r) return;
      [x, y, P] = r;
    }
    // Wächter erschöpft: Rest verlässt das Gebiet (Bilanz exakt)
    if (P > 0) reflectedOut += P;
  };

  // Querschnitt des Gebiets und Ereignisse
  const corners: [number, number][] = [
    [0, 0],
    [W, 0],
    [0, H],
    [W, H],
  ];
  const us = corners.map(([x, y]) => x * pX + y * pY);
  const umin = Math.min(...us);
  const umax = Math.max(...us);
  const inflow = umax - umin;
  const ev: number[] = [umin, umax];
  for (const p of patches) {
    if (p.kind !== "surface") continue;
    for (const u of [p.x0 * pX + p.y0 * pY, p.x1 * pX + p.y1 * pY]) if (u > umin && u < umax) ev.push(u);
  }
  // Task_41: Schattenkanten der Verschatter als Streifengrenzen
  for (const sh of shades)
    for (const [x, y] of sh.pts) {
      const u = x * pX + y * pY;
      if (u > umin && u < umax) ev.push(u);
    }
  ev.sort((a, b) => a - b);
  const wmax = Math.max(cw, ch);
  const eps = 1e-12 * inflow;
  // Zusammenfallende Ereignisse zusammenlegen (Breite geht an den Nachbarn, Σ w = B⟂ exakt)
  const bounds: number[] = [umin];
  for (const u of ev) if (u - (bounds[bounds.length - 1] as number) > eps) bounds.push(u);
  bounds[bounds.length - 1] = umax;
  for (let b = 0; b + 1 < bounds.length; b++) {
    const a0 = bounds[b] as number;
    const a1 = bounds[b + 1] as number;
    const pieces = Math.max(1, Math.ceil((a1 - a0) / wmax));
    for (let k = 0; k < pieces; k++) {
      const u0 = a0 + ((a1 - a0) * k) / pieces;
      const u1 = k + 1 === pieces ? a1 : a0 + ((a1 - a0) * (k + 1)) / pieces;
      const uc = 0.5 * (u0 + u1);
      // Eintritt der Geraden {X·p = uc} (Richtung d) in das Gebiet
      const ox = uc * pX;
      const oy = uc * pY;
      let s0 = Number.NEGATIVE_INFINITY;
      let s1 = Number.POSITIVE_INFINITY;
      for (const [o, d, hi] of [
        [ox, dX0, W],
        [oy, dY0, H],
      ] as const) {
        if (d === 0) continue;
        const ta = (0 - o) / d;
        const tb = (hi - o) / d;
        s0 = Math.max(s0, Math.min(ta, tb));
        s1 = Math.min(s1, Math.max(ta, tb));
      }
      const P = u1 - u0;
      if (!(s1 > s0)) {
        transmittedOut += P;
        continue;
      }
      traceStrip(ox + s0 * dX0 + off * dX0, oy + s0 * dY0 + off * dY0, P, u0 - uc, u1 - uc);
    }
  }

  // Diffuse Reflexion: Stoßfolge über die Sichtfaktoren (kurzwellig, temperaturunabhängig)
  const vf = model.vf;
  let p = bounce;
  let bounces = 0;
  const total = () => p.reduce((s, v) => s + v, 0);
  while (total() > BOUNCE_TOL * inflow && bounces < MAX_BOUNCES) {
    bounces++;
    const arrive = new Float64Array(patches.length);
    for (let i = 0; i < patches.length; i++) {
      const pi = p[i] as number;
      if (pi === 0) continue;
      for (let k = vf.rowPtr[i] as number; k < (vf.rowPtr[i + 1] as number); k++) {
        const c = vf.col[k] as number;
        arrive[c] = (arrive[c] as number) + pi * (vf.val[k] as number);
      }
    }
    const next = new Float64Array(patches.length);
    patches.forEach((q, j) => {
      const aj = arrive[j] as number;
      if (aj === 0) return;
      if (q.kind === "environment") {
        reflectedOut += aj;
        return;
      }
      if (q.kind === "reflective") {
        next[j] = (next[j] as number) + aj;
        return;
      }
      const m = doc.materials[q.material] ?? null;
      const { absorptance: a, transmittance: tr } = solarOf(q.material, m);
      const absb = a * aj;
      const trans = tr * aj;
      const heat = heatPart(j, absb);
      q.cells.forEach((c, k) => {
        S[c] = (S[c] as number) + heat * (q.weights[k] as number);
      });
      reflectedOut += trans; // v1: diffus durch Glas Tretendes wird nicht weiterverfolgt
      next[j] = (next[j] as number) + (aj - absb - trans);
    });
    p = next;
  }
  // Rest am Ort absorbieren (Randstücke: verlässt das Gebiet)
  patches.forEach((q, j) => {
    const r = p[j] as number;
    if (r === 0) return;
    if (q.kind !== "surface" || q.cells.length === 0) {
      reflectedOut += r;
      return;
    }
    q.cells.forEach((c, k) => {
      S[c] = (S[c] as number) + r * (q.weights[k] as number);
    });
  });
  return { beta, S, inflow, transmittedOut, reflectedOut, bounces, electric, electricByShape, shaded };
}
