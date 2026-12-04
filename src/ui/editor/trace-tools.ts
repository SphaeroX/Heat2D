// Werkzeuglogik des Dialogs „Umrisse erkennen“ (Task_46) ohne DOM: Ansicht der Vorschau (Einpassen, Zoom,
// Umrechnung), Klickauswahl auf Teile und Löcher, Rahmen mit acht Griffen, Foto-Hinweis, Rückgängig im Dialog.
// Koordinaten der Auswahl und der Marken immer in Bildanteilen (u rechts, v unten, 0 … 1) wie in der API.

import type { Part } from "../../core/trace/geom";
import { hitTest, interiorPoint } from "../../core/trace/select";
import {
  type Frame,
  resolveSelection,
  type TraceParts,
  type TraceSelection,
  type UV,
} from "../../core/trace/trace";

/** Bildschirm = (ox, oy) + s · Bildpixel */
export interface View {
  s: number;
  ox: number;
  oy: number;
}

export function fitView(vw: number, vh: number, iw: number, ih: number, pad = 4): View {
  const s = Math.max(1e-6, Math.min((vw - 2 * pad) / iw, (vh - 2 * pad) / ih));
  return { s, ox: (vw - s * iw) / 2, oy: (vh - s * ih) / 2 };
}

/** Zoom um den Bildschirmpunkt (px, py), Maßstab auf [min, max] begrenzt */
export function zoomView(v: View, factor: number, px: number, py: number, min: number, max: number): View {
  const s = Math.min(max, Math.max(min, v.s * factor));
  const k = s / v.s;
  return { s, ox: px - (px - v.ox) * k, oy: py - (py - v.oy) * k };
}

export function screenToUV(v: View, iw: number, ih: number, x: number, y: number): [number, number] {
  return [(x - v.ox) / v.s / iw, (y - v.oy) / v.s / ih];
}

export function uvToScreen(v: View, iw: number, ih: number, u: number, w: number): [number, number] {
  return [v.ox + v.s * u * iw, v.oy + v.s * w * ih];
}

/** Anker beim Nachfahren: Ring-Index in den geschlossenen Zügen, −1 = offener Zug; k = Index im Zug */
export interface AnchorRef {
  ring: number;
  k: number;
}

/** Nächster Anker innerhalb von tol Bildschirmpixeln um (x, y), sonst null (Fangweite unabhängig vom Zoom) */
export function anchorAt(
  closed: readonly (readonly (readonly [number, number])[])[],
  open: readonly (readonly [number, number])[],
  v: View,
  iw: number,
  ih: number,
  x: number,
  y: number,
  tol: number,
): AnchorRef | null {
  let best: AnchorRef | null = null;
  let bd = tol;
  const scan = (z: readonly (readonly [number, number])[], ring: number) =>
    z.forEach((p, k) => {
      const [sx, sy] = uvToScreen(v, iw, ih, p[0], p[1]);
      const d = Math.hypot(sx - x, sy - y);
      if (d <= bd) {
        bd = d;
        best = { ring, k };
      }
    });
  for (let i = 0; i < closed.length; i++) scan(closed[i] ?? [], i);
  scan(open, -1);
  return best;
}

type Ring = readonly (readonly [number, number])[];
/** Einen Anker auf p setzen (auf das Bild begrenzt); unbekannter Anker → unverändert */
export function moveAnchor(
  path: readonly Ring[],
  open: Ring,
  ref: AnchorRef,
  p: readonly [number, number],
): { path: readonly Ring[]; open: Ring } {
  const q: UV = [Math.min(1, Math.max(0, p[0])), Math.min(1, Math.max(0, p[1]))];
  const set = (z: Ring): UV[] => z.map((a, k) => (k === ref.k ? q : ([a[0], a[1]] as UV)));
  if (ref.ring === -1) return ref.k >= 0 && ref.k < open.length ? { path, open: set(open) } : { path, open };
  const z = path[ref.ring];
  if (!z || ref.k < 0 || ref.k >= z.length) return { path, open };
  return { path: path.map((r, i) => (i === ref.ring ? set(r) : r)), open };
}

export interface Picks {
  select: readonly UV[];
  holes: readonly UV[];
}

/** Klick in die Vorschau (Werkzeug „Auswählen“). Fangweite `snap` in Bildpixeln. Ohne Treffer: dasselbe Objekt. */
export function clickPick(tp: TraceParts, picks: Picks, p: UV, snap: number): Picks {
  const hit = hitTest(tp, p, snap);
  if (!hit) return picks;
  if (hit.hole >= 0) {
    // Loch: Klickpunkte, die dasselbe Loch treffen, entfernen – sonst hinzufügen (kehrt „Löcher füllen“ je Loch um)
    const same = picks.holes.filter((q) => {
      const h = hitTest(tp, q, 0);
      return h?.part === hit.part && h.hole === hit.hole;
    });
    if (same.length > 0) return { ...picks, holes: picks.holes.filter((q) => !same.includes(q)) };
    return { ...picks, holes: [...picks.holes, p] };
  }
  if (picks.select.length === 0) return { ...picks, select: [p] };
  const same = picks.select.filter((q) => hitTest(tp, q, 0)?.part === hit.part);
  if (same.length > 0) return { ...picks, select: picks.select.filter((q) => !same.includes(q)) };
  return { ...picks, select: [...picks.select, p] };
}

function largestIndex(parts: readonly Part[]): number {
  let best = -1;
  parts.forEach((p, k) => {
    if (best < 0 || p.outer.area > (parts[best] as Part).outer.area) best = k;
  });
  return best;
}

/** „Nur größtes“: ein Auswahlpunkt im größten Teil */
export function largestPick(tp: TraceParts): Picks {
  const k = largestIndex(tp.parts);
  return { select: k < 0 ? [] : [interiorPoint(tp, tp.parts[k] as Part)], holes: [] };
}

/** „Umkehren“: Auswahlpunkte in allen bisher nicht gewählten Teilen */
export function invertPicks(
  tp: TraceParts,
  picks: Picks,
  o: Pick<TraceSelection, "keep" | "fillHoles">,
): Picks {
  const sel = new Set(resolveSelection(tp, { ...o, select: picks.select, holes: picks.holes }).parts);
  const select = tp.parts.flatMap((p, k) => (sel.has(k) ? [] : [interiorPoint(tp, p)]));
  return { select, holes: [] };
}

export type FrameHandle = "move" | "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** Griff des Rahmens unter dem Bildschirmpunkt (Fangweite tol in Bildschirmpixeln) */
export function frameHandle(
  f: Frame,
  v: View,
  iw: number,
  ih: number,
  x: number,
  y: number,
  tol: number,
): FrameHandle | null {
  const [x0, y0] = uvToScreen(v, iw, ih, f[0], f[1]);
  const [x1, y1] = uvToScreen(v, iw, ih, f[2], f[3]);
  if (x < x0 - tol || x > x1 + tol || y < y0 - tol || y > y1 + tol) return null;
  const nearX = Math.abs(x - x0) <= tol ? "w" : Math.abs(x - x1) <= tol ? "e" : "";
  const nearY = Math.abs(y - y0) <= tol ? "n" : Math.abs(y - y1) <= tol ? "s" : "";
  const h = `${nearY}${nearX}`;
  return h ? (h as FrameHandle) : "move";
}

const MIN_FRAME = 0.01;

/** Rahmen um (du, dv) Bildanteile am Griff ziehen; Ergebnis normalisiert und im Bild */
export function dragFrame(f: Frame, h: FrameHandle, du: number, dv: number): Frame {
  let [u0, v0, u1, v1] = f;
  if (h === "move") {
    const dx = Math.min(1 - u1, Math.max(-u0, du));
    const dy = Math.min(1 - v1, Math.max(-v0, dv));
    return [u0 + dx, v0 + dy, u1 + dx, v1 + dy];
  }
  if (h.includes("w")) u0 += du;
  if (h.includes("e")) u1 += du;
  if (h.includes("n")) v0 += dv;
  if (h.includes("s")) v1 += dv;
  const c = (x: number) => Math.min(1, Math.max(0, x));
  const a = [c(Math.min(u0, u1)), c(Math.min(v0, v1)), c(Math.max(u0, u1)), c(Math.max(v0, v1))] as [
    number,
    number,
    number,
    number,
  ];
  if (a[2] - a[0] < MIN_FRAME) a[2] = Math.min(1, a[0] + MIN_FRAME);
  if (a[3] - a[1] < MIN_FRAME) a[3] = Math.min(1, a[1] + MIN_FRAME);
  return a;
}

/** Hinweis „Foto? Pinsel verwenden“: mehr als 8 Teile oder das größte Teil berührt zwei Bildränder */
export function photoHint(tp: TraceParts): boolean {
  if (tp.parts.length > 8) return true;
  const k = largestIndex(tp.parts);
  if (k < 0) return false;
  const [x0, y0, x1, y1] = (tp.parts[k] as Part).outer.box;
  const { w, h } = tp.prep;
  const e = 1.5;
  const edges = [x0 <= e, y0 <= e, x1 >= w - e, y1 >= h - e].filter(Boolean).length;
  return edges >= 2;
}

/** Rückgängig/Wiederholen für den Dialogzustand (Rahmen, Saaten, Anker, Auswahl, Löcher) */
export class History<T> {
  private past: T[] = [];
  private future: T[] = [];
  constructor(private present: T) {}
  get value(): T {
    return this.present;
  }
  get canUndo(): boolean {
    return this.past.length > 0;
  }
  get canRedo(): boolean {
    return this.future.length > 0;
  }
  get size(): number {
    return this.past.length + 1 + this.future.length;
  }
  push(v: T): T {
    if (JSON.stringify(v) === JSON.stringify(this.present)) return this.present;
    this.past.push(this.present);
    this.present = v;
    this.future = [];
    return v;
  }
  undo(): T {
    const p = this.past.pop();
    if (p !== undefined) {
      this.future.push(this.present);
      this.present = p;
    }
    return this.present;
  }
  redo(): T {
    const n = this.future.pop();
    if (n !== undefined) {
      this.past.push(this.present);
      this.present = n;
    }
    return this.present;
  }
}
