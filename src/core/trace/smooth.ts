// Konturen glätten (Task_80): verrauschte Pixelkontur → wenige Knoten, echte Geraden, G1-stetige Kurven,
// Kreisbögen, scharfe Ecken. Ablauf: gleichmäßig neu abtasten → Ecken auf zwei Skalen (IPAN-artig) → je Abschnitt
// Geraden (Douglas–Peucker + Total-Least-Squares, „alle Punkte ≤ tol“, Bogentest) → Lücken als Kreisbogen oder
// Schneider-Kurve mit vorgegebenen Endtangenten. Verfahren, Parameter und Orakel:
// docs/research/Task_80-kontur-glaetten.md. Kein DOM, deterministisch, Koordinaten beliebig (Toleranz gleiche Einheit).

import { arcThrough3, type CircleArc } from "../scene/arc";
import { fitCubics, fitCubicsTangent, simplifyRdp } from "../scene/fit";
import { type Cubic, type PathGeometry, toPath, validatePath } from "../scene/path";
import type { Geometry, PathNode } from "../scene/types";

type Pt = [number, number];

export interface SmoothOptions {
  /** größte Abweichung von der Eingangskontur (Einheit der Koordinaten, im Bild Arbeitspixel) */
  tolerance: number;
  /** Ecken scharf erhalten (Standard true); false = alles glatt */
  corners?: boolean;
}

/** Geglättete geschlossene Kontur: Kubiken (Strecke = Griffe auf den Endpunkten); `corner[i]`: Knoten am Anfang von Kubik i ist eine Ecke */
export interface SmoothedContour {
  cubics: Cubic[];
  corner: boolean[];
}

/** Richtungsänderung, ab der auf beiden Skalen eine Ecke vorliegt */
const CORNER_DEG = 35;
/** Kleinster Öffnungswinkel eines ausgegebenen Kreisbogens */
const ARC_MIN_DEG = 30;
/** größte Abweichung der Bogentangente von einer vorgegebenen Tangente */
const ARC_TANGENT_DEG = 3;

const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
const len = (a: Pt) => Math.hypot(a[0], a[1]);
const unit = (a: Pt): Pt => {
  const l = len(a);
  return l > 0 ? [a[0] / l, a[1] / l] : [1, 0];
};
const neg = (a: Pt): Pt => [-a[0], -a[1]];
const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const lineCubic = (a: Pt, b: Pt): Cubic => [a[0], a[1], a[0], a[1], b[0], b[1], b[0], b[1]];

/** Skalen der Glättung aus der Toleranz: Abtastschritt h, Eckenspanne s, Mindestlänge einer Geraden */
function scales(tol: number) {
  return { h: Math.min(1, tol / 2), s: Math.max(4, 2 * tol), lmin: Math.max(20, 4 * tol) };
}

function arcLength(p: readonly Pt[], closed: boolean): number {
  let L = 0;
  for (let k = 1; k < p.length; k++) L += len(sub(p[k] as Pt, p[k - 1] as Pt));
  if (closed && p.length > 1) L += len(sub(p[0] as Pt, p[p.length - 1] as Pt));
  return L;
}

/** Gleichmäßig nach Bogenlänge neu abtasten (Schritt ≈ h); geschlossen ohne Wiederholung des Starts, offen mit beiden Enden */
function resample(p: readonly Pt[], h: number, closed: boolean): Pt[] {
  const pts = closed ? [...p, p[0] as Pt] : p.slice();
  const L = arcLength(pts, false);
  const n = Math.max(closed ? 3 : 1, Math.round(L / h));
  const step = L / n;
  const out: Pt[] = [[(pts[0] as Pt)[0], (pts[0] as Pt)[1]]];
  let seg = 0;
  let segStart = 0;
  let segLen = len(sub(pts[1] as Pt, pts[0] as Pt));
  for (let k = 1; k < n; k++) {
    const target = k * step;
    while (segStart + segLen < target && seg < pts.length - 2) {
      segStart += segLen;
      seg++;
      segLen = len(sub(pts[seg + 1] as Pt, pts[seg] as Pt));
    }
    const a = pts[seg] as Pt;
    const b = pts[seg + 1] as Pt;
    const t = segLen > 0 ? Math.min(1, Math.max(0, (target - segStart) / segLen)) : 0;
    out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
  }
  if (!closed) out.push([(pts[pts.length - 1] as Pt)[0], (pts[pts.length - 1] as Pt)[1]]);
  return out;
}

/** Richtungsänderung (rad) am Punkt k über Sehnen der Länge m Schritte */
function turn(q: readonly Pt[], k: number, m: number, closed: boolean): number {
  const n = q.length;
  const ib = closed ? (k - m + n) % n : k - m;
  const ia = closed ? (k + m) % n : k + m;
  if (ib < 0 || ia >= n) return 0;
  const d1 = sub(q[k] as Pt, q[ib] as Pt);
  const d2 = sub(q[ia] as Pt, q[k] as Pt);
  const c = dot(d1, d2) / (len(d1) * len(d2) || 1);
  return Math.acos(Math.max(-1, Math.min(1, c)));
}

/** Ecken: Drehung ≥ CORNER_DEG auf Skala m und 2m, lokales Maximum (Skala m) im Fenster ± m */
function detectCorners(q: readonly Pt[], m: number, closed: boolean): number[] {
  const n = q.length;
  if (n < 8 * m) return [];
  const th = (CORNER_DEG * Math.PI) / 180;
  const a1 = new Float64Array(n);
  const ok = new Uint8Array(n);
  for (let k = 0; k < n; k++) {
    const t = turn(q, k, m, closed);
    a1[k] = t;
    ok[k] = t >= th && turn(q, k, 2 * m, closed) >= th ? 1 : 0;
  }
  const out: number[] = [];
  for (let k = 0; k < n; k++) {
    if (!ok[k]) continue;
    const a = a1[k] as number;
    let best = true;
    for (let d = 1; d <= m && best; d++)
      for (const j of [k + d, k - d]) {
        const jj = closed ? (j + n) % n : j;
        if (jj < 0 || jj >= n) continue;
        const b = a1[jj] as number;
        if (b > a || (b === a && j < k)) best = false;
      }
    if (best) out.push(k);
  }
  return out;
}

interface Line {
  /** Indizes im Abschnitt (nach dem Kürzen) */
  i0: number;
  i1: number;
  p0: Pt;
  p1: Pt;
  /** Einheitsrichtung in Laufrichtung */
  d: Pt;
  /** Ausgleichsgerade: Punkt */
  c: Pt;
  atStart: boolean;
  atEnd: boolean;
}

/** Total-Least-Squares-Gerade */
function tls(p: readonly Pt[]): { c: Pt; d: Pt } {
  let mx = 0;
  let my = 0;
  for (const q of p) {
    mx += q[0];
    my += q[1];
  }
  mx /= p.length;
  my /= p.length;
  let sxx = 0;
  let sxy = 0;
  let syy = 0;
  for (const q of p) {
    const dx = q[0] - mx;
    const dy = q[1] - my;
    sxx += dx * dx;
    sxy += dx * dy;
    syy += dy * dy;
  }
  const th = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { c: [mx, my], d: [Math.cos(th), Math.sin(th)] };
}

const project = (l: { c: Pt; d: Pt }, p: Pt): Pt => {
  const t = dot(sub(p, l.c), l.d);
  return [l.c[0] + t * l.d[0], l.c[1] + t * l.d[1]];
};

function intersect(l1: { c: Pt; d: Pt }, l2: { c: Pt; d: Pt }): Pt | null {
  const det = l1.d[0] * l2.d[1] - l1.d[1] * l2.d[0];
  if (Math.abs(det) < 1e-9) return null;
  const s = ((l2.c[0] - l1.c[0]) * l2.d[1] - (l2.c[1] - l1.c[1]) * l2.d[0]) / det;
  return [l1.c[0] + s * l1.d[0], l1.c[1] + s * l1.d[1]];
}

/** Geraden eines Abschnitts: lange Douglas–Peucker-Kanten, deren Punkte alle ≤ tol von der TLS-Geraden liegen und keinen Bogen zeigen */
function detectLines(p: readonly Pt[], tol: number, h: number): Line[] {
  const { lmin } = scales(tol);
  const idx = simplifyRdp(p, tol);
  const n = p.length;
  const lines: Line[] = [];
  /** TLS-Gerade über p[a..b], wenn alle Punkte ≤ tol liegen und kein Bogen erkennbar ist */
  const straight = (a: number, b: number): { c: Pt; d: Pt } | null => {
    const pts = p.slice(a, b + 1);
    const l = tls(pts);
    const nrm: Pt = [-l.d[1], l.d[0]];
    const res = pts.map((q) => dot(sub(q, l.c), nrm));
    let worst = 0;
    for (const r of res) worst = Math.max(worst, Math.abs(r));
    if (worst > tol) return null;
    // Bogentest: mittleres Drittel gegen äußere Drittel (Kreisbogen mit Pfeilhöhe f: Unterschied ≈ 0,44·f)
    const k = res.length;
    let mid = 0;
    let nm = 0;
    let out = 0;
    let no = 0;
    res.forEach((r, i) => {
      if (i >= k / 3 && i <= (2 * k) / 3) {
        mid += r;
        nm++;
      } else {
        out += r;
        no++;
      }
    });
    if (nm > 0 && no > 0 && Math.abs(mid / nm - out / no) > 0.25 * tol) return null;
    return l;
  };
  // benachbarte Douglas–Peucker-Kanten zusammenfassen, solange eine Gerade passt (Rauschen teilt Geraden sonst)
  let e = 0;
  while (e + 1 < idx.length) {
    const a = idx[e] as number;
    let f = e + 1;
    let l = straight(a, idx[f] as number);
    if (!l) {
      e++;
      continue;
    }
    while (f + 1 < idx.length) {
      const m = straight(a, idx[f + 1] as number);
      if (!m) break;
      l = m;
      f++;
    }
    const b = idx[f] as number;
    e = f;
    if ((b - a) * h < lmin || b - a < 6) continue;
    if (onArc(p, a, b, tol, h)) continue;
    let d = l.d;
    if (dot(sub(p[b] as Pt, p[a] as Pt), d) < 0) d = neg(d);
    lines.push({ i0: a, i1: b, p0: p[a] as Pt, p1: p[b] as Pt, d, c: l.c, atStart: false, atEnd: false });
  }
  // Enden: am Abschnittsende (Ecke) bis dorthin, sonst um min(L/4, 3·tol) kürzen (tangentialer Übergang als Kurve)
  const touch = Math.max(2, Math.round(3 / h));
  for (const l of lines) {
    const L = (l.i1 - l.i0) * h;
    const cut = Math.max(1, Math.round(Math.min(L / 4, 3 * tol) / h));
    l.atStart = l.i0 <= touch;
    l.atEnd = l.i1 >= n - 1 - touch;
    if (l.atStart) l.i0 = 0;
    else l.i0 += cut;
    if (l.atEnd) l.i1 = n - 1;
    else l.i1 -= cut;
    l.p0 = project(l, p[l.i0] as Pt);
    l.p1 = project(l, p[l.i1] as Pt);
  }
  return lines;
}

/**
 * Flachstück eines Bogens? Der um ½·L_min je Seite verlängerte Lauf passt auf einen Kreis (≤ ¾·tol), dessen
 * Pfeilhöhe über dem Lauf mehr als ¼·tol beträgt – dann ist der Lauf keine Gerade, sondern Teil einer Kurve.
 */
function onArc(p: readonly Pt[], a: number, b: number, tol: number, h: number): boolean {
  const e = Math.round((0.5 * scales(tol).lmin) / h);
  const a2 = Math.max(0, a - e);
  const b2 = Math.min(p.length - 1, b + e);
  if (a2 === a && b2 === b) return false;
  const pts = p.slice(a2, b2 + 1);
  const c = kasa(pts);
  if (!c) return false;
  for (const q of pts)
    if (Math.abs(Math.hypot(q[0] - c.c[0], q[1] - c.c[1]) - c.r) > 0.75 * tol) return false;
  const L = (b - a) * h;
  return (L * L) / (8 * c.r) > 0.25 * tol;
}

/** Gauß-Glättung eines offenen Zugs entlang der Indizes (σ in Schritten), Enden fest, Fenster an den Enden symmetrisch verkürzt */
function gaussOpen(p: readonly Pt[], sigma: number): Pt[] {
  const n = p.length;
  if (sigma <= 0 || n < 3) return p.map((q) => [q[0], q[1]]);
  const r = Math.max(1, Math.ceil(2.5 * sigma));
  const w = Array.from({ length: r + 1 }, (_, i) => Math.exp(-(i * i) / (2 * sigma * sigma)));
  return p.map((q, k) => {
    if (k === 0 || k === n - 1) return [q[0], q[1]];
    const rr = Math.min(r, k, n - 1 - k);
    let sx = 0;
    let sy = 0;
    let sw = 0;
    for (let i = -rr; i <= rr; i++) {
      const wi = w[Math.abs(i)] as number;
      const s = p[k + i] as Pt;
      sx += wi * s[0];
      sy += wi * s[1];
      sw += wi;
    }
    return [sx / sw, sy / sw];
  });
}

/** Tangente (Laufrichtung) eines Bogens bei Winkel a */
const arcTangent = (arc: CircleArc, a: number): Pt => {
  const sg = Math.sign(arc.sweep);
  return [-Math.sin(a) * sg, Math.cos(a) * sg];
};

/** Lücke von a nach b (Punkte raw/smooth[i0..i1]) als Kreisbogen oder Schneider-Kurve; Tangenten null = frei */
function fitGap(
  raw: readonly Pt[],
  sm: readonly Pt[],
  i0: number,
  i1: number,
  a: Pt,
  b: Pt,
  t1: Pt | null,
  t2: Pt | null,
  tol: number,
  h: number,
): Cubic[] {
  const data = sm.slice(i0, i1 + 1);
  if (data.length < 3 || len(sub(b, a)) < 1e-9) return len(sub(b, a)) > 0 ? [lineCubic(a, b)] : [];
  data[0] = a;
  data[data.length - 1] = b;
  const L = (i1 - i0) * h;
  // Kreisbogen durch Anfang, Mitte, Ende
  if (L >= 4 * tol && data.length >= 6) {
    const arc = arcThrough3(a, data[Math.floor(data.length / 2)] as Pt, b);
    if (arc && Math.abs(arc.sweep) >= (ARC_MIN_DEG * Math.PI) / 180) {
      // Punkte in der Eckzone (≤ s von einem Ende) sind durch Unschärfe und Rasterung gerundet: dort 2·tol
      const zone = Math.round(scales(tol).s / h);
      const fits = raw
        .slice(i0, i1 + 1)
        .every(
          (q, k) =>
            Math.abs(Math.hypot(q[0] - arc.c[0], q[1] - arc.c[1]) - arc.r) <=
            (k < zone || k > i1 - i0 - zone ? 2 * tol : tol),
        );
      const cosT = Math.cos((ARC_TANGENT_DEG * Math.PI) / 180);
      const okStart = !t1 || dot(arcTangent(arc, arc.a0), t1) >= cosT;
      const okEnd = !t2 || dot(neg(arcTangent(arc, arc.a0 + arc.sweep)), t2) >= cosT;
      if (fits && okStart && okEnd) return arcPieces(arc, a, b);
    }
  }
  // freie Tangenten über die Eckenspanne (geglättete Punkte)
  const span = Math.max(1, Math.min(data.length - 1, Math.round(scales(tol).s / h)));
  const s1 = t1 ?? unit(sub(data[span] as Pt, a));
  const s2 = t2 ?? unit(sub(data[data.length - 1 - span] as Pt, b));
  let e = tol;
  let best = fitCubicsTangent(data, e, s1, s2);
  // Segmentstrafe (Potrace, vereinfacht): keine Stücke unter 3 Einheiten bzw. 2·h
  const minLen = Math.max(3, 2 * h);
  for (let k = 0; k < 3 && best.length > 1; k++) {
    if (best.every((c) => Math.hypot(c[6] - c[0], c[7] - c[1]) >= minLen)) break;
    e *= 1.5;
    best = fitCubicsTangent(data, e, s1, s2);
  }
  return best;
}

/**
 * Bogen → kubische Stücke wie `arcCubics`, aber ein Bogen knapp über k·90° (bis 3° darüber) bleibt bei k Stücken
 * (Radbögen messen oft 180,5°; ein drittes Stück wäre ein überflüssiger Knoten). Radialfehler bei 93° ≈ 3·10⁻⁴·r.
 */
function arcPieces(arc: CircleArc, from: Pt, to: Pt): Cubic[] {
  const n = Math.max(1, Math.ceil(Math.abs(arc.sweep) / (Math.PI / 2) - (3 * Math.PI) / 180 / (Math.PI / 2)));
  const out: Cubic[] = [];
  for (let i = 0; i < n; i++) {
    const a = arc.a0 + (i * arc.sweep) / n;
    const sub1: CircleArc = { ...arc, a0: a, sweep: arc.sweep / n };
    const p0: Pt = i === 0 ? from : [arc.c[0] + arc.r * Math.cos(a), arc.c[1] + arc.r * Math.sin(a)];
    const b = a + arc.sweep / n;
    const p3: Pt = i === n - 1 ? to : [arc.c[0] + arc.r * Math.cos(b), arc.c[1] + arc.r * Math.sin(b)];
    const k = (4 / 3) * Math.tan(sub1.sweep / 4) * arc.r;
    out.push([
      p0[0],
      p0[1],
      p0[0] - k * Math.sin(a),
      p0[1] + k * Math.cos(a),
      p3[0] + k * Math.sin(b),
      p3[1] - k * Math.cos(b),
      p3[0],
      p3[1],
    ]);
  }
  return out;
}

/** Kåsa-Kreis (algebraisch) */
function kasa(p: readonly Pt[]): { c: Pt; r: number } | null {
  let mx = 0;
  let my = 0;
  for (const q of p) {
    mx += q[0];
    my += q[1];
  }
  mx /= p.length;
  my /= p.length;
  let suu = 0;
  let suv = 0;
  let svv = 0;
  let suuu = 0;
  let svvv = 0;
  let suvv = 0;
  let svuu = 0;
  for (const q of p) {
    const u = q[0] - mx;
    const v = q[1] - my;
    suu += u * u;
    suv += u * v;
    svv += v * v;
    suuu += u * u * u;
    svvv += v * v * v;
    suvv += u * v * v;
    svuu += v * u * u;
  }
  const det = suu * svv - suv * suv;
  if (Math.abs(det) < 1e-12) return null;
  const bu = 0.5 * (suuu + suvv);
  const bv = 0.5 * (svvv + svuu);
  const uc = (bu * svv - bv * suv) / det;
  const vc = (bv * suu - bu * suv) / det;
  const r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / p.length);
  return { c: [mx + uc, my + vc], r };
}

function signedArea(p: readonly Pt[]): number {
  let a = 0;
  for (let k = 0; k < p.length; k++) {
    const u = p[k] as Pt;
    const v = p[(k + 1) % p.length] as Pt;
    a += u[0] * v[1] - u[1] * v[0];
  }
  return a / 2;
}

interface Chain {
  /** Punkte (roh und geglättet) des Abschnitts von Anfangs- bis Endecke */
  raw: Pt[];
  sm: Pt[];
  lines: Line[];
}

/** Abschnitte → Kubiken; `ends[k]` ist die Lage des Knotens am Anfang von Abschnitt k (geschlossen: Ecke k) */
function assemble(chains: readonly Chain[], ends: readonly Pt[], tol: number, h: number, closed: boolean) {
  const cubics: Cubic[] = [];
  const corner: boolean[] = [];
  chains.forEach((ch, k) => {
    const start = ends[k] as Pt;
    const end = ends[closed ? (k + 1) % ends.length : k + 1] as Pt;
    const first = cubics.length;
    let cur = { p: start, i: 0, t: null as Pt | null };
    for (const l of ch.lines) {
      const p0 = l.atStart ? start : l.p0;
      const p1 = l.atEnd ? end : l.p1;
      if (!l.atStart) cubics.push(...fitGap(ch.raw, ch.sm, cur.i, l.i0, cur.p, p0, cur.t, neg(l.d), tol, h));
      if (len(sub(p1, p0)) > 0) cubics.push(lineCubic(p0, p1));
      cur = { p: p1, i: l.i1, t: l.d };
    }
    const last = ch.lines[ch.lines.length - 1];
    if (!last?.atEnd)
      cubics.push(...fitGap(ch.raw, ch.sm, cur.i, ch.raw.length - 1, cur.p, end, cur.t, null, tol, h));
    for (let i = first; i < cubics.length; i++) corner.push(i === first);
  });
  return { cubics, corner };
}

/**
 * Lage der Ecke zwischen den Abschnitten `before` (endet an der Ecke) und `after` (beginnt dort): Schnitt zweier
 * anstoßender Geraden; Gerade und Kurve: Schnitt der Geraden mit dem Kreis durch das Kurvenstück hinter der
 * gestörten Eckzone (s … 12s, Kreis passt ≤ tol), sonst Lot auf die Gerade; zwei Kurven: der erkannte Punkt.
 */
function cornerAt(q: Pt, before: Chain, after: Chain, tol: number, h: number): Pt {
  const lb = before.lines[before.lines.length - 1];
  const la = after.lines[0];
  const lin = lb?.atEnd ? lb : undefined;
  const lout = la?.atStart ? la : undefined;
  const near = 2 * tol + 2;
  if (lin && lout) {
    const x = intersect(lin, lout);
    if (x && len(sub(x, q)) <= near) return x;
  }
  const line = lin ?? lout;
  if (!line) return q;
  // Kurvenstück auf der anderen Seite
  const { s } = scales(tol);
  const i0 = Math.round(s / h);
  const other = lin ? after.raw : before.raw.slice().reverse();
  const i1 = Math.min(Math.round((12 * s) / h), other.length - 1 - i0);
  if (i1 - i0 >= Math.round((2 * s) / h)) {
    const pts = other.slice(i0, i1 + 1);
    const c = kasa(pts);
    if (c && pts.every((p) => Math.abs(Math.hypot(p[0] - c.c[0], p[1] - c.c[1]) - c.r) <= tol)) {
      // Schnitt Gerade ∩ Kreis, der Ecke nächste Lösung
      const f = sub(line.c, c.c);
      const bq = dot(f, line.d);
      const disc = bq * bq - (dot(f, f) - c.r * c.r);
      if (disc >= 0) {
        let best: Pt | null = null;
        for (const t of [-bq - Math.sqrt(disc), -bq + Math.sqrt(disc)]) {
          const x: Pt = [line.c[0] + t * line.d[0], line.c[1] + t * line.d[1]];
          if (!best || len(sub(x, q)) < len(sub(best, q))) best = x;
        }
        if (best && len(sub(best, q)) <= near) return best;
      }
    }
  }
  return project(line, q);
}

function chainOf(q: readonly Pt[], from: number, to: number, closed: boolean, sigma: number): Chain {
  const n = q.length;
  const raw: Pt[] = [];
  if (closed) {
    const steps = (to - from + n) % n || n;
    for (let s = 0; s <= steps; s++) raw.push(q[(from + s) % n] as Pt);
  } else for (let k = from; k <= to; k++) raw.push(q[k] as Pt);
  return { raw, sm: gaussOpen(raw, sigma), lines: [] };
}

/** Polygon-Rückfall für sehr kleine Konturen: Douglas–Peucker-Ecken als Strecken */
function polygonOf(p: readonly Pt[], tol: number): SmoothedContour {
  const ring = [...p, p[0] as Pt];
  const idx = simplifyRdp(ring, tol);
  const pts = idx.slice(0, -1).map((i) => ring[i] as Pt);
  const use = pts.length >= 3 ? pts : p.slice();
  return {
    cubics: use.map((a, k) => lineCubic(a, use[(k + 1) % use.length] as Pt)),
    corner: use.map(() => true),
  };
}

/**
 * Geschlossene Kontur (x0, y0, x1, y1, …) glätten. Jeder Punkt des Ergebnisses liegt etwa ≤ `tolerance` von der
 * Eingangskontur; Geraden sind exakte Strecken, Kurvenübergänge G1, Ecken nur, wo die Kontur auf zwei Skalen knickt.
 */
export function smoothContour(c: ArrayLike<number>, o: SmoothOptions): SmoothedContour {
  const tol = Math.max(1e-9, o.tolerance);
  const p: Pt[] = [];
  for (let k = 0; k + 1 < c.length; k += 2) p.push([c[k] as number, c[k + 1] as number]);
  const { h, s } = scales(tol);
  const L = arcLength(p, true);
  if (p.length < 3 || L < 6 * s) return polygonOf(p, tol);
  const q = resample(p, h, true);
  const m = Math.max(2, Math.round(s / h));
  const sigma = (0.75 * tol) / h;
  const cs = o.corners === false ? [] : detectCorners(q, m, true);
  if (cs.length === 0) return ringWithoutCorners(q, tol, h, sigma);
  const chains = cs.map((ci, k) => chainOf(q, ci, cs[(k + 1) % cs.length] as number, true, sigma));
  for (const ch of chains) ch.lines = detectLines(ch.raw, tol, h);
  const ends = cs.map((ci, k) => {
    const before = chains[(k - 1 + cs.length) % cs.length] as Chain;
    const after = chains[k] as Chain;
    return cornerAt(q[ci] as Pt, before, after, tol, h);
  });
  return assemble(chains, ends, tol, h, true);
}

/** Umlauf ohne Ecke: Vollkreis (Kåsa), sonst ab der Mitte der längsten Geraden als Abschnitt, sonst geschlossener Schneider */
function ringWithoutCorners(q: readonly Pt[], tol: number, h: number, sigma: number): SmoothedContour {
  const n = q.length;
  const circ = kasa(q);
  if (circ && q.every((p) => Math.abs(Math.hypot(p[0] - circ.c[0], p[1] - circ.c[1]) - circ.r) <= tol)) {
    const a0 = Math.atan2((q[0] as Pt)[1] - circ.c[1], (q[0] as Pt)[0] - circ.c[0]);
    const start: Pt = [circ.c[0] + circ.r * Math.cos(a0), circ.c[1] + circ.r * Math.sin(a0)];
    const sweep = signedArea(q) >= 0 ? 2 * Math.PI : -2 * Math.PI;
    const cubics = arcPieces({ c: circ.c, r: circ.r, a0, sweep }, start, start);
    return { cubics, corner: cubics.map(() => false) };
  }
  // Geraden im ganzen Umlauf suchen (Start beim ersten Punkt), dann in der Mitte der längsten neu beginnen
  const probe = chainOf(q, 0, n - 1, true, 0);
  const lines = detectLines(probe.raw, tol, h);
  let best: Line | null = null;
  for (const l of lines) if (!best || l.i1 - l.i0 > best.i1 - best.i0) best = l;
  if (best) {
    const mid = Math.round((best.i0 + best.i1) / 2) % n;
    const ch = chainOf(q, mid, mid, true, sigma);
    ch.lines = detectLines(ch.raw, tol, h);
    const r = assemble([ch], [q[mid] as Pt], tol, h, true);
    // Start liegt mitten auf einer Geraden: erste und letzte Strecke zu einer zusammenfassen
    const f = r.cubics[0] as Cubic;
    const l = r.cubics[r.cubics.length - 1] as Cubic;
    const isLine = (c: Cubic) => c[2] === c[0] && c[3] === c[1] && c[4] === c[6] && c[5] === c[7];
    if (r.cubics.length > 2 && isLine(f) && isLine(l)) {
      const merged = lineCubic([l[0], l[1]], [f[6], f[7]]);
      const cubics = [merged, ...r.cubics.slice(1, -1)];
      return { cubics, corner: cubics.map(() => false) };
    }
    return { cubics: r.cubics, corner: r.cubics.map(() => false) };
  }
  // geschlossene Schneider-Anpassung auf dem geglätteten Umlauf
  const sm = gaussClosed(q, sigma);
  const ring = [...sm, sm[0] as Pt];
  const cubics = fitCubics(ring, tol, { closed: true });
  return { cubics, corner: cubics.map(() => false) };
}

function gaussClosed(p: readonly Pt[], sigma: number): Pt[] {
  const n = p.length;
  const r = Math.min(Math.floor((n - 1) / 2), Math.max(1, Math.ceil(2.5 * sigma)));
  if (sigma <= 0) return p.map((q) => [q[0], q[1]]);
  const w = Array.from({ length: r + 1 }, (_, i) => Math.exp(-(i * i) / (2 * sigma * sigma)));
  return p.map((_, k) => {
    let sx = 0;
    let sy = 0;
    let sw = 0;
    for (let i = -r; i <= r; i++) {
      const wi = w[Math.abs(i)] as number;
      const s = p[(k + i + n) % n] as Pt;
      sx += wi * s[0];
      sy += wi * s[1];
      sw += wi;
    }
    return [sx / sw, sy / sw];
  });
}

/**
 * Offenen Linienzug glätten (Kantenfang, Task_77): Anfang und Ende bleiben exakt, innere Ecken bleiben scharf,
 * gerade Stücke werden Strecken, gekrümmte G1-stetige Kurven bzw. Kreisbögen.
 */
export function smoothPolyline(pts: readonly (readonly [number, number])[], o: SmoothOptions): Cubic[] {
  const tol = Math.max(1e-9, o.tolerance);
  const p = pts.map((q): Pt => [q[0], q[1]]);
  if (p.length < 2) return [];
  const a = p[0] as Pt;
  const b = p[p.length - 1] as Pt;
  const { h, s } = scales(tol);
  const L = arcLength(p, false);
  if (p.length === 2 || L < 2 * s) return len(sub(b, a)) > 0 ? [lineCubic(a, b)] : [];
  const q = resample(p, h, false);
  const n = q.length;
  const m = Math.max(2, Math.round(s / h));
  const sigma = (0.75 * tol) / h;
  const inner = o.corners === false ? [] : detectCorners(q, m, false).filter((k) => k > m && k < n - 1 - m);
  const cuts = [0, ...inner, n - 1];
  const chains: Chain[] = [];
  for (let k = 0; k + 1 < cuts.length; k++) {
    const ch = chainOf(q, cuts[k] as number, cuts[k + 1] as number, false, sigma);
    ch.lines = detectLines(ch.raw, tol, h);
    chains.push(ch);
  }
  const ends: Pt[] = cuts.map((ci, k) => {
    if (k === 0) return a;
    if (k === cuts.length - 1) return b;
    const before = chains[k - 1] as Chain;
    const after = chains[k] as Chain;
    return cornerAt(q[ci] as Pt, before, after, tol, h);
  });
  // Enden fest: eine Gerade am Ende wird auf den Endpunkt gezogen (bleibt Strecke)
  return assemble(chains, ends, tol, h, false).cubics;
}

// ------------------------------------------------------------------ Pfadformen (Inspector, API shape.smooth)

/** Kubiken einer geschlossenen Kontur → Pfadknoten (Griffe relativ; Strecke = Knoten ohne Griffe) */
export function cubicsToContour(cs: readonly Cubic[]): PathNode[] {
  const n = cs.length;
  return cs.map((c, i) => {
    const prev = cs[(i - 1 + n) % n] as Cubic;
    const ix = prev[4] - c[0];
    const iy = prev[5] - c[1];
    const ox = c[2] - c[0];
    const oy = c[3] - c[1];
    if (ix === 0 && iy === 0 && ox === 0 && oy === 0) return [c[0], c[1]] as const;
    return [c[0], c[1], ix, iy, ox, oy] as const;
  });
}

/** Bezugstoleranz in Arbeitspixeln für `smoothGeometry` (Formen in Modellkoordinaten) */
const REF_TOL = 1.5;

export class SmoothError extends Error {
  constructor(
    readonly code: "invalid" | "tolerance",
    message: string,
  ) {
    super(message);
    this.name = "SmoothError";
  }
}

/**
 * Kontur einer Form glätten (Task_80): Umriss dicht abgetastet (Abweichung ≤ tol/20), dann `smoothContour` je
 * Kontur in lokalen Koordinaten. Rechteck, Polygon und Ellipse werden zur Pfadform. Wirft `SmoothError`, wenn die
 * Toleranz nicht positiv ist oder das Ergebnis die Pfadprüfung nicht besteht.
 */
export function smoothGeometry(g: Geometry, tolerance: number, corners = true): PathGeometry {
  if (!(tolerance > 0)) throw new SmoothError("tolerance", "tolerance muss größer als null sein");
  const path = toPath(g);
  // Rechnen in „Bildpixeln“: Toleranz ↦ REF_TOL, damit die Skalen (Eckenspanne, Mindestlänge) passen
  const f = REF_TOL / tolerance;
  const contours = path.contours.map((nodes) => {
    const dense = densePolygon(nodes, tolerance / 20).map((v) => v * f);
    const r = smoothContour(dense, { tolerance: REF_TOL, corners });
    return cubicsToContour(r.cubics.map((c) => c.map((v) => v / f) as unknown as Cubic));
  });
  const out: PathGeometry = { kind: "path", contours };
  const err = validatePath(out);
  if (err !== null) throw new SmoothError("invalid", `Ergebnis ungültig (${err})`);
  return out;
}

/** Kontur als dichter Linienzug: Strecken mit Punkten im Abstand ≤ 4·δ, Kurven mit Sehnenfehler ≤ δ */
function densePolygon(nodes: readonly PathNode[], delta: number): number[] {
  const out: number[] = [];
  const n = nodes.length;
  for (let i = 0; i < n; i++) {
    const a = nodes[i] as PathNode;
    const b = nodes[(i + 1) % n] as PathNode;
    const c: Cubic = [
      a[0],
      a[1],
      a[0] + (a.length === 6 ? (a[4] as number) : 0),
      a[1] + (a.length === 6 ? (a[5] as number) : 0),
      b[0] + (b.length === 6 ? (b[2] as number) : 0),
      b[1] + (b.length === 6 ? (b[3] as number) : 0),
      b[0],
      b[1],
    ];
    const poly =
      Math.hypot(c[2] - c[0], c[3] - c[1]) +
      Math.hypot(c[4] - c[2], c[5] - c[3]) +
      Math.hypot(c[6] - c[4], c[7] - c[5]);
    const k = Math.max(1, Math.ceil(poly / (4 * delta)));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const u = 1 - t;
      out.push(
        u * u * u * c[0] + 3 * u * u * t * c[2] + 3 * u * t * t * c[4] + t * t * t * c[6],
        u * u * u * c[1] + 3 * u * u * t * c[3] + 3 * u * t * t * c[5] + t * t * t * c[7],
      );
    }
  }
  return out;
}
