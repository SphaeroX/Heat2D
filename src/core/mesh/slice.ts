// Achsparalleler Schnitt eines Dreiecksnetzes (Task_47): Dreieck–Ebene mit „Ecke auf der Ebene zählt
// positiv“, Verkettung über Kantenschlüssel, Schließen kleiner Lücken, Übergabe als ImportSource mit
// Füllregel evenodd an die Übernahme-Pipeline (Task_44). docs/research/Task_47-3d-schnitt.md, Abschnitte 3–6.
// Kein DOM.

import { simplifyRdp } from "../scene/fit";
import type { ImportContour, ImportSource } from "../scene/import/types";
import type { Axis, Mesh } from "./read";

export interface Slice {
  /** geschlossene Schleifen, (u, v) abwechselnd, ohne wiederholten Endpunkt */
  loops: Float64Array[];
  /** verworfene offene Ketten (nicht dichtes Netz) */
  open: number;
}

export const AXIS_INDEX: Record<Axis, number> = { x: 0, y: 1, z: 2 };

/** Ebenenkoordinaten (u, v) je Schnittachse: X → (y, z), Y → (x, z), Z → (x, y). */
export function planeAxes(axis: Axis): [number, number] {
  return axis === "x" ? [1, 2] : axis === "y" ? [0, 2] : [0, 1];
}

/** Größte Lücke, die beim Verketten offener Ketten geschlossen wird (Anteil der Modelldiagonale). */
export const GAP_FRACTION = 0.01;

type Chain = number[]; // u, v abwechselnd

export function sliceMesh(mesh: Mesh, axis: Axis, p: number): Slice {
  const a = AXIS_INDEX[axis];
  const [ua, va] = planeAxes(axis);
  const P = mesh.positions;
  const I = mesh.indices;
  const nv = P.length / 3;
  const keyNode = new Map<number, number>();
  const pts: number[] = [];
  const segA: number[] = [];
  const segB: number[] = [];
  const node = (i: number, j: number): number => {
    const k = i < j ? i * nv + j : j * nv + i;
    let n = keyNode.get(k);
    if (n === undefined) {
      const di = (P[3 * i + a] as number) - p;
      const dj = (P[3 * j + a] as number) - p;
      const t = di / (di - dj);
      const x = (c: number) =>
        (P[3 * i + c] as number) + t * ((P[3 * j + c] as number) - (P[3 * i + c] as number));
      n = pts.length / 2;
      pts.push(x(ua), x(va));
      keyNode.set(k, n);
    }
    return n;
  };
  for (let t = 0; t < I.length; t += 3) {
    const v = [I[t], I[t + 1], I[t + 2]] as [number, number, number];
    const s = v.map((i) => (P[3 * i + a] as number) - p >= 0);
    if (s[0] === s[1] && s[1] === s[2]) continue;
    const ends: number[] = [];
    for (let e = 0; e < 3; e++) {
      const f = (e + 1) % 3;
      if (s[e] !== s[f]) ends.push(node(v[e] as number, v[f] as number));
    }
    if (ends[0] !== ends[1]) {
      segA.push(ends[0] as number);
      segB.push(ends[1] as number);
    }
  }
  // Verkettung
  const nn = pts.length / 2;
  const adj: number[][] = Array.from({ length: nn }, () => []);
  segA.forEach((x, s) => {
    adj[x]?.push(s);
    adj[segB[s] as number]?.push(s);
  });
  const used = new Uint8Array(segA.length);
  const walk = (start: number): { ids: number[]; closed: boolean } => {
    const ids = [start];
    let cur = start;
    for (;;) {
      const s = (adj[cur] as number[]).find((x) => !used[x]);
      if (s === undefined) break;
      used[s] = 1;
      cur = segA[s] === cur ? (segB[s] as number) : (segA[s] as number);
      if (cur === start) return { ids, closed: true };
      ids.push(cur);
    }
    return { ids, closed: false };
  };
  const closed: Chain[] = [];
  const open: Chain[] = [];
  const toChain = (ids: number[]) => ids.flatMap((i) => [pts[2 * i] as number, pts[2 * i + 1] as number]);
  for (let i = 0; i < nn; i++)
    if ((adj[i] as number[]).length % 2 === 1 && (adj[i] as number[]).some((s) => !used[s])) {
      const w = walk(i);
      (w.closed ? closed : open).push(toChain(w.ids));
    }
  for (let i = 0; i < nn; i++)
    while ((adj[i] as number[]).some((s) => !used[s])) {
      const w = walk(i);
      (w.closed ? closed : open).push(toChain(w.ids));
    }
  // offene Ketten über kleine Lücken verbinden
  const b = mesh.bounds;
  const gap = GAP_FRACTION * Math.hypot(b.max[0] - b.min[0], b.max[1] - b.min[1], b.max[2] - b.min[2]);
  let dropped = 0;
  const end = (c: Chain, first: boolean): [number, number] =>
    first ? [c[0] as number, c[1] as number] : [c[c.length - 2] as number, c[c.length - 1] as number];
  const dist = (x: [number, number], y: [number, number]) => Math.hypot(x[0] - y[0], x[1] - y[1]);
  const reversed = (c: Chain): Chain => {
    const r: Chain = [];
    for (let i = c.length - 2; i >= 0; i -= 2) r.push(c[i] as number, c[i + 1] as number);
    return r;
  };
  while (open.length > 0) {
    let c = open.pop() as Chain;
    for (;;) {
      const tail = end(c, false);
      let best = dist(tail, end(c, true));
      let bi = -1;
      let rev = false;
      open.forEach((o, i) => {
        const d0 = dist(tail, end(o, true));
        const d1 = dist(tail, end(o, false));
        if (d0 < best) [best, bi, rev] = [d0, i, false];
        if (d1 < best) [best, bi, rev] = [d1, i, true];
      });
      if (best > gap) {
        dropped++;
        break;
      }
      if (bi < 0) {
        closed.push(c);
        break;
      }
      const o = open.splice(bi, 1)[0] as Chain;
      c = c.concat(rev ? reversed(o) : o);
    }
  }
  // doppelte Nachbarpunkte (Ecken auf der Ebene) entfernen
  const eps = 1e-12 * Math.max(1, gap);
  const loops: Float64Array[] = [];
  for (const c of closed) {
    const out: number[] = [];
    const n = c.length / 2;
    for (let i = 0; i < n; i++) {
      const x = c[2 * i] as number;
      const y = c[2 * i + 1] as number;
      const m = out.length;
      if (
        m >= 2 &&
        Math.abs(x - (out[m - 2] as number)) <= eps &&
        Math.abs(y - (out[m - 1] as number)) <= eps
      )
        continue;
      out.push(x, y);
    }
    while (
      out.length >= 4 &&
      Math.abs((out[0] as number) - (out[out.length - 2] as number)) <= eps &&
      Math.abs((out[1] as number) - (out[out.length - 1] as number)) <= eps
    )
      out.length -= 2;
    if (out.length >= 6 && Math.abs(signedArea(out)) > 0) loops.push(Float64Array.from(out));
  }
  return { loops, open: dropped };
}

function signedArea(l: ArrayLike<number>): number {
  let s = 0;
  const n = l.length / 2;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    s += (l[2 * i] as number) * (l[2 * j + 1] as number) - (l[2 * j] as number) * (l[2 * i + 1] as number);
  }
  return s / 2;
}

function inside(x: number, y: number, l: ArrayLike<number>): boolean {
  let c = false;
  const n = l.length / 2;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = l[2 * i] as number;
    const yi = l[2 * i + 1] as number;
    const xj = l[2 * j] as number;
    const yj = l[2 * j + 1] as number;
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

/** Schachtelungstiefe je Schleife (gerade = Teil, ungerade = Loch). */
export function loopDepths(loops: readonly Float64Array[]): number[] {
  return loops.map(
    (l, i) => loops.filter((o, k) => k !== i && inside(l[0] as number, l[1] as number, o)).length,
  );
}

export function sliceStats(s: Slice): { parts: number; holes: number; nodes: number; open: number } {
  const d = loopDepths(s.loops);
  const parts = d.filter((x) => x % 2 === 0).length;
  return {
    parts,
    holes: d.length - parts,
    nodes: s.loops.reduce((n, l) => n + l.length / 2, 0),
    open: s.open,
  };
}

/** Hülle aller Schleifen in Ebenenkoordinaten, null bei leerem Schnitt. */
export function sliceBounds(s: Slice): { x: number; y: number; width: number; height: number } | null {
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const l of s.loops)
    for (let i = 0; i < l.length; i += 2) {
      x0 = Math.min(x0, l[i] as number);
      x1 = Math.max(x1, l[i] as number);
      y0 = Math.min(y0, l[i + 1] as number);
      y1 = Math.max(y1, l[i + 1] as number);
    }
  return x0 <= x1 ? { x: x0, y: y0, width: x1 - x0, height: y1 - y0 } : null;
}

/** Geschlossene Schleife per RDP vereinfachen (geteilt am Startpunkt und am entferntesten Punkt). */
function simplifyLoop(l: Float64Array, tol: number): [number, number][] {
  const n = l.length / 2;
  const pt = (i: number): [number, number] => [l[2 * (i % n)] as number, l[2 * (i % n) + 1] as number];
  if (tol <= 0 || n <= 4) return Array.from({ length: n }, (_, i) => pt(i));
  let f = 0;
  let best = -1;
  for (let i = 1; i < n; i++) {
    const d = Math.hypot(
      (l[2 * i] as number) - (l[0] as number),
      (l[2 * i + 1] as number) - (l[1] as number),
    );
    if (d > best) [best, f] = [d, i];
  }
  const a = Array.from({ length: f + 1 }, (_, i) => pt(i));
  const b = Array.from({ length: n - f + 1 }, (_, i) => pt(f + i));
  const ka = simplifyRdp(a, tol).map((i) => a[i] as [number, number]);
  const kb = simplifyRdp(b, tol).map((i) => b[i] as [number, number]);
  return [...ka.slice(0, -1), ...kb.slice(0, -1)];
}

/**
 * Schnitt → ImportSource (Task_44): ein Umriss mit Füllregel evenodd, Strecken als kubische Segmente.
 * `unit` = Meter je Modelleinheit; `tol` = RDP-Toleranz in Modelleinheiten (Standard 1e-4 · Diagonale).
 */
export function sliceToSource(s: Slice, unit: number, tol?: number): ImportSource {
  const bb = sliceBounds(s);
  if (!bb) return { outlines: [], yDown: false, unit, ignored: [] };
  const eps = tol ?? 1e-4 * Math.hypot(bb.width, bb.height);
  const contours: ImportContour[] = s.loops.map((l) => {
    const p = simplifyLoop(l, eps);
    return {
      closed: true,
      cubics: p.map(([x0, y0], i) => {
        const [x1, y1] = p[(i + 1) % p.length] as [number, number];
        return [x0, y0, x0, y0, x1, y1, x1, y1] as const;
      }),
    };
  });
  return {
    outlines: [{ contours, fillRule: "evenodd", fill: true, group: "model" }],
    yDown: false,
    unit,
    ignored: s.open > 0 ? [{ what: "openChains", count: s.open }] : [],
    viewport: bb,
  };
}
