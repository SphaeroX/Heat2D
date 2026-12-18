<script lang="ts">
// Vorschau des Dialogs „Umrisse erkennen“ als Arbeitsfläche (Task_46): Bild, erkannte Teile (gewählt: Kern auf
// Halo + Flächenschleier; nicht gewählt: gepunktet), Löcher (offen gestrichelt, gefüllt fein gepunktet), Rahmen
// mit acht Griffen, Pinselstriche (Streifen) mit Pinselzeiger, Auswahl- und Ankermarken. Zoom (Rad, Spreizen), Verschieben (mittlere Taste,
// Leertaste + Ziehen, zwei Finger). KI-Klicks (Task_78): Objekt = gefüllter Kreis, Hintergrund = Ring mit Kreuz. Alles achromatisch (docs/design.md, Grundsatz 2); Marken nach Form unterschieden.
import type { Part, Poly } from "../../core/trace/geom";
import type { Frame, TraceParts, TraceResult, UV } from "../../core/trace/trace";
import {
  type AnchorRef,
  anchorAt,
  dragFrame,
  type FrameHandle,
  fitView,
  frameHandle,
  screenToUV,
  type View,
  zoomView,
} from "../editor/trace-tools";

export type PreviewTool = "select" | "frame" | "pipette" | "brush" | "anchor" | "object" | "background";

let {
  bitmap,
  width,
  height,
  tool,
  tp,
  result,
  chosen,
  filled,
  frame,
  select,
  holes,
  strokes,
  brushRadius,
  closed,
  open,
  live,
  seeds = [],
  opaque,
  label,
  onClick,
  onHover,
  onDouble,
  onFrame,
  onStroke,
  onAnchor,
}: {
  bitmap: HTMLCanvasElement | null;
  width: number;
  height: number;
  tool: PreviewTool;
  tp: TraceParts | null;
  result: TraceResult | null;
  /** gewählte Teile (Indizes in tp.parts) und gefüllte Löcher „k:m“ */
  chosen: ReadonlySet<number>;
  filled: ReadonlySet<string>;
  frame: Frame | null;
  select: readonly UV[];
  holes: readonly UV[];
  /** Pinselstriche (Bildanteile) und Pinselradius in Bildpixeln */
  strokes: readonly (readonly UV[])[];
  brushRadius: number;
  /** fertige Züge und offener Zug (Anker in Bildanteilen) */
  closed: readonly (readonly UV[])[];
  open: readonly UV[];
  /** Wege des offenen Zugs in Bildpixeln (zwischen den Ankern und zum Zeiger) */
  live: readonly (readonly [number, number])[];
  /** KI-Klicks (Bildanteile): label 1 = Objekt, 0 = Hintergrund */
  seeds?: readonly { p: UV; label: 0 | 1 }[];
  opaque: boolean;
  label: string;
  /** Klick in Bildanteilen; scale = Bildschirmpixel je Bildpixel (Fangweiten am Bildschirm) */
  onClick: (p: UV, touch: boolean, scale: number) => void;
  onHover: (p: UV | null) => void;
  onDouble: () => void;
  onFrame: (f: Frame, final: boolean) => void;
  /** Pinselstrich während des Malens (final = false) und beim Loslassen (final = true) */
  onStroke: (points: UV[], final: boolean) => void;
  /** Anker ziehen (Nachfahren): während des Ziehens final = false, beim Loslassen true */
  onAnchor: (ref: AnchorRef, p: UV, final: boolean) => void;
} = $props();

let canvas = $state<HTMLCanvasElement | null>(null);
let box = $state({ w: 480, h: 240 });
let view = $state<View>({ s: 1, ox: 0, oy: 0 });
let fitted = $state(true);
let space = $state(false);
/** Zeigerposition (Bildschirm) für den Pinselzeiger */
let cursor = $state<[number, number] | null>(null);

/** Ansicht einpassen (Taste 0) */
export function fit(): void {
  fitted = true;
  view = fitView(box.w, box.h, width, height, 4);
}
/** Zoom um die Mitte (Tasten + / −) */
export function zoom(factor: number): void {
  fitted = false;
  view = zoomView(view, factor, box.w / 2, box.h / 2, minScale(), 32);
}
const minScale = () => fitView(box.w, box.h, width, height, 4).s * 0.5;

$effect(() => {
  const c = canvas;
  if (!c) return;
  const ro = new ResizeObserver(() => {
    box = { w: c.clientWidth || 480, h: c.clientHeight || 240 };
    if (fitted) view = fitView(box.w, box.h, width, height, 4);
  });
  ro.observe(c);
  return () => ro.disconnect();
});

// Zeichnen
$effect(() => {
  const c = canvas;
  const b = bitmap;
  if (!c) return;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  const { w: W, h: H } = box;
  const dpr = window.devicePixelRatio || 1;
  c.width = Math.round(W * dpr);
  c.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, W, H);
  const v = view;
  const css = getComputedStyle(c);
  const ink = css.getPropertyValue("--overlay-ink").trim() || "white";
  const halo = css.getPropertyValue("--overlay-halo").trim() || "black";
  const X = (x: number) => v.ox + v.s * x;
  const Y = (y: number) => v.oy + v.s * y;
  if (b) {
    ctx.imageSmoothingEnabled = v.s < 2;
    ctx.globalAlpha = opaque ? 1 : 0.6;
    ctx.drawImage(b, X(0), Y(0), v.s * width, v.s * height);
    ctx.globalAlpha = 1;
  }
  // Pinselstriche als ein Pfad (Überlappungen dunkeln nicht nach), Streifenbreite = 2 · Radius
  if (strokes.length > 0) {
    ctx.beginPath();
    for (const z of strokes)
      z.forEach((p, k) => {
        const x = X(p[0] * width);
        const y = Y(p[1] * height);
        if (k === 0) {
          ctx.moveTo(x, y);
          if (z.length === 1) ctx.lineTo(x + 0.01, y);
        } else ctx.lineTo(x, y);
      });
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.lineWidth = 2 * brushRadius * v.s;
    ctx.globalAlpha = 0.28;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.lineCap = "butt";
    ctx.lineJoin = "miter";
  }
  const stroke = (dash: number[], core: number, alpha = 1) => {
    ctx.globalAlpha = alpha;
    ctx.setLineDash(dash);
    ctx.lineWidth = core * 2;
    ctx.strokeStyle = halo;
    ctx.stroke();
    ctx.lineWidth = core;
    ctx.strokeStyle = ink;
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
  };
  const polyPath = (q: Poly) => {
    if (!tp) return;
    const { ox, oy, sx, sy } = tp.prep;
    ctx.beginPath();
    for (let k = 0; k < q.c.length; k += 2) {
      const x = X(ox + (q.c[k] as number) * sx);
      const y = Y(oy + (q.c[k + 1] as number) * sy);
      if (k === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.closePath();
  };
  // nicht gewählte Teile gepunktet, gefüllte Löcher fein gepunktet
  if (tp)
    tp.parts.forEach((p: Part, k) => {
      if (!chosen.has(k)) {
        polyPath(p.outer);
        stroke([1, 3], 1.5, 0.45);
        return;
      }
      p.holes.forEach((h, m) => {
        if (!filled.has(`${k}:${m}`)) return;
        polyPath(h);
        stroke([1, 2], 1, 0.7);
      });
    });
  // gewählte Teile: Ergebnis-Kurven, Schleier, Löcher gestrichelt
  if (result)
    for (const ol of result.source.outlines) {
      ctx.beginPath();
      for (const contour of ol.contours) {
        const first = contour.cubics[0];
        if (!first) continue;
        ctx.moveTo(X(first[0]), Y(first[1]));
        for (const q of contour.cubics)
          ctx.bezierCurveTo(X(q[2]), Y(q[3]), X(q[4]), Y(q[5]), X(q[6]), Y(q[7]));
        ctx.closePath();
      }
      ctx.globalAlpha = 0.12;
      ctx.fillStyle = ink;
      ctx.fill("evenodd");
      ctx.globalAlpha = 1;
      ol.contours.forEach((contour, m) => {
        const first = contour.cubics[0];
        if (!first) return;
        ctx.beginPath();
        ctx.moveTo(X(first[0]), Y(first[1]));
        for (const q of contour.cubics)
          ctx.bezierCurveTo(X(q[2]), Y(q[3]), X(q[4]), Y(q[5]), X(q[6]), Y(q[7]));
        ctx.closePath();
        stroke(m > 0 ? [4, 3] : [], 1.5);
      });
    }
  const U = (p: UV) => [X(p[0] * width), Y(p[1] * height)] as const;
  // Rahmen gestrichelt mit acht Griffen
  if (frame) {
    const [x0, y0] = U([frame[0], frame[1]]);
    const [x1, y1] = U([frame[2], frame[3]]);
    ctx.beginPath();
    ctx.rect(x0, y0, x1 - x0, y1 - y0);
    stroke([6, 4], 1.5);
    for (const [hx, hy] of [
      [x0, y0],
      [(x0 + x1) / 2, y0],
      [x1, y0],
      [x1, (y0 + y1) / 2],
      [x1, y1],
      [(x0 + x1) / 2, y1],
      [x0, y1],
      [x0, (y0 + y1) / 2],
    ] as const) {
      ctx.beginPath();
      ctx.rect(hx - 3.5, hy - 3.5, 7, 7);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = halo;
      ctx.stroke();
    }
  }
  // Auswahl- und Lochpunkte: kleine Raute
  for (const p of [...select, ...holes]) {
    const [x, y] = U(p);
    ctx.beginPath();
    ctx.moveTo(x, y - 4);
    ctx.lineTo(x + 4, y);
    ctx.lineTo(x, y + 4);
    ctx.lineTo(x - 4, y);
    ctx.closePath();
    stroke([], 1.5);
  }
  // KI-Klicks: Objekt gefüllter Kreis, Hintergrund Ring mit Kreuz
  for (const q of seeds) {
    const [x, y] = U(q.p);
    ctx.beginPath();
    ctx.arc(x, y, 5, 0, 2 * Math.PI);
    if (q.label === 1) {
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.lineWidth = 1.5;
      ctx.strokeStyle = halo;
      ctx.stroke();
    } else {
      stroke([], 1.5);
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 3);
      ctx.lineTo(x + 3, y + 3);
      ctx.moveTo(x + 3, y - 3);
      ctx.lineTo(x - 3, y + 3);
      stroke([], 1.5);
    }
  }
  // Anker: Quadrate, erster Anker größer; offener Zug als Linie
  if (live.length > 1) {
    ctx.beginPath();
    live.forEach(([x, y], k) => {
      if (k === 0) ctx.moveTo(X(x), Y(y));
      else ctx.lineTo(X(x), Y(y));
    });
    stroke([], 1.5);
  }
  for (const z of [...closed, open])
    z.forEach((p, k) => {
      const [x, y] = U(p);
      const r = k === 0 ? 5 : 3.5;
      ctx.beginPath();
      ctx.rect(x - r, y - r, 2 * r, 2 * r);
      ctx.fillStyle = ink;
      ctx.fill();
      ctx.lineWidth = 1;
      ctx.strokeStyle = halo;
      ctx.stroke();
    });
  // Pinselzeiger: Kreis mit Radius des Pinsels
  if (tool === "brush" && cursor) {
    ctx.beginPath();
    ctx.arc(cursor[0], cursor[1], Math.max(2, brushRadius * v.s), 0, 2 * Math.PI);
    stroke([], 1);
  }
});

// Zeiger: Klick, Schweben, Rahmen ziehen, Verschieben, Zoom (Rad und zwei Finger)
const pointers = new Map<number, { x: number; y: number }>();
let drag: {
  id: number;
  x: number;
  y: number;
  moved: boolean;
  pan: boolean;
  handle: FrameHandle | null;
  start: Frame | null;
  /** Pinselstrich: Punkte in Bildanteilen, letzter Punkt am Bildschirm */
  paint: { pts: UV[]; lx: number; ly: number } | null;
  /** gezogener Anker (Nachfahren) */
  anchor: AnchorRef | null;
} | null = null;
/** Zeiger über einem Anker (Anfassen möglich) */
let overAnchor = $state(false);
const hitAnchor = (x: number, y: number, touch: boolean) =>
  tool === "anchor" || tool === "select"
    ? anchorAt(closed, open, view, width, height, x, y, touch ? 14 : 7)
    : null;
let pinch: { d: number; cx: number; cy: number } | null = null;

function local(e: PointerEvent | WheelEvent): [number, number] {
  const r = (canvas as HTMLCanvasElement).getBoundingClientRect();
  return [e.clientX - r.left, e.clientY - r.top];
}
const uvAt = (x: number, y: number): UV => screenToUV(view, width, height, x, y);

function down(e: PointerEvent) {
  const [x, y] = local(e);
  canvas?.setPointerCapture(e.pointerId);
  pointers.set(e.pointerId, { x, y });
  if (pointers.size === 2) {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    // zweiter Finger: angefangenen Strich verwerfen (Zoomgeste)
    if (drag?.paint) onStroke([], false);
    drag = null;
    return;
  }
  const pan = e.button === 1 || space;
  let handle: FrameHandle | null = null;
  let start: Frame | null = frame;
  if (!pan && e.button === 0 && tool === "frame") {
    handle = frame ? frameHandle(frame, view, width, height, x, y, e.pointerType === "touch" ? 12 : 6) : null;
    if (!handle) {
      const [u, v] = uvAt(x, y);
      start = [u, v, u, v];
      handle = "se";
    }
  }
  const paint = !pan && e.button === 0 && tool === "brush" ? { pts: [uvAt(x, y)], lx: x, ly: y } : null;
  const anchor = !pan && e.button === 0 ? hitAnchor(x, y, e.pointerType === "touch") : null;
  drag = { id: e.pointerId, x, y, moved: false, pan, handle, start, paint, anchor };
  if (paint) onStroke([...paint.pts], false);
  e.preventDefault();
}

function move(e: PointerEvent) {
  const [x, y] = local(e);
  cursor = e.pointerType === "touch" ? null : [x, y];
  if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x, y });
  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()] as [{ x: number; y: number }, { x: number; y: number }];
    const d = Math.hypot(a.x - b.x, a.y - b.y);
    const cx = (a.x + b.x) / 2;
    const cy = (a.y + b.y) / 2;
    fitted = false;
    const z = zoomView(view, d / Math.max(1, pinch.d), cx, cy, minScale(), 32);
    view = { ...z, ox: z.ox + cx - pinch.cx, oy: z.oy + cy - pinch.cy };
    pinch = { d, cx, cy };
    return;
  }
  const g = drag;
  if (!g || g.id !== e.pointerId) {
    if (e.pointerType !== "touch") {
      overAnchor = hitAnchor(x, y, false) !== null;
      onHover(uvAt(x, y));
    }
    return;
  }
  if (Math.hypot(x - g.x, y - g.y) > 4) g.moved = true;
  if (g.pan) {
    fitted = false;
    view = { ...view, ox: view.ox + x - g.x, oy: view.oy + y - g.y };
    g.x = x;
    g.y = y;
    return;
  }
  if (g.paint) {
    // Punkte im Abstand ≥ 2 Bildschirmpixel
    if (Math.hypot(x - g.paint.lx, y - g.paint.ly) >= 2) {
      g.paint.pts.push(uvAt(x, y));
      g.paint.lx = x;
      g.paint.ly = y;
      onStroke([...g.paint.pts], false);
    }
    return;
  }
  if (g.anchor) {
    if (g.moved) onAnchor(g.anchor, uvAt(x, y), false);
    return;
  }
  if (g.handle && g.start) {
    const du = (x - g.x) / view.s / width;
    const dv = (y - g.y) / view.s / height;
    onFrame(dragFrame(g.start, g.handle, du, dv), false);
    return;
  }
  onHover(uvAt(x, y));
}

function up(e: PointerEvent) {
  const [x, y] = local(e);
  pointers.delete(e.pointerId);
  if (pointers.size < 2) pinch = null;
  const g = drag;
  drag = null;
  if (!g || g.id !== e.pointerId || g.pan) return;
  if (g.paint) {
    if (e.type === "pointercancel") onStroke([], false);
    else onStroke([...g.paint.pts, uvAt(x, y)], true);
    return;
  }
  if (g.anchor && g.moved) {
    onAnchor(g.anchor, uvAt(x, y), true);
    return;
  }
  if (g.handle && g.start) {
    if (g.moved)
      onFrame(dragFrame(g.start, g.handle, (x - g.x) / view.s / width, (y - g.y) / view.s / height), true);
    return;
  }
  const touch = e.pointerType === "touch";
  // Touch beim Nachfahren: Ziehen zeigt den Weg, Loslassen setzt den Anker
  if (!g.moved || (touch && tool === "anchor")) onClick(uvAt(x, y), touch, view.s);
}

function wheel(e: WheelEvent) {
  e.preventDefault();
  const [x, y] = local(e);
  fitted = false;
  view = zoomView(view, 1.15 ** (-e.deltaY / 100), x, y, minScale(), 32);
}

function keydown(e: KeyboardEvent) {
  if (e.key === " ") space = true;
}
function keyup(e: KeyboardEvent) {
  if (e.key === " ") space = false;
}
</script>

<svelte:window onkeydown={keydown} onkeyup={keyup} />
<canvas
  bind:this={canvas}
  class="ed-trace-canvas"
  class:is-pan={space}
  data-tool={tool}
  style:cursor={overAnchor ? "move" : null}
  data-testid="trace-preview"
  aria-label={label}
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onpointerleave={() => {
    onHover(null);
    cursor = null;
  }}
  ondblclick={onDouble}
  onwheel={wheel}
></canvas>
