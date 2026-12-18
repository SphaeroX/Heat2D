<script lang="ts">
// Simulationsfeld mit Zoom/Schwenken und Overlay (Isothermen/Wärmestrompfeile als GPU-Canvas in
// Bildschirmauflösung, darüber Konturen, Auswahl mit acht Griffen, Polygon-Entwurf, Maß-Chip, Sensoren
// mit Wert-Chip). Zeiger-Ereignisse gehen an den EditorController; Overlays sind
// achromatisch (docs/design.md), Kennfarbe nur als Quadrat im Sensor-Chip.

import { isAirMass } from "../../core/scene/air-mass";
import { annotationAnchor, annotationBox, sceneAnnotations } from "../../core/scene/annotations";
import { CLIPART, type ClipartName, isClipartName } from "../../core/scene/clipart";
import { expandShape } from "../../core/scene/container";
import { localToWorld, shapeBounds } from "../../core/scene/geometry";
import { isLocked, shapeLock } from "../../core/scene/lock";
import { sceneFeeders } from "../../core/scene/particles";
import { toPath } from "../../core/scene/path";
import { sceneSensors } from "../../core/scene/sensors";
import { sceneShades, shadeAt } from "../../core/scene/shades";
import type { Annotation, SceneDocument, Sensor, Shape } from "../../core/scene/types";
import type { TempUnit } from "../../core/units/units";
import { drawMaterialLayer, type MaterialLayerMode } from "../../render/material-layer";
import {
  particleDots as dotsOf,
  drawParticles,
  PARTICLE_SVG_MAX,
  type ParticleStyle,
  particleCount,
} from "../../render/particle-layer";
import { overlayPrimitives, type ViewOverlayModel } from "../../render/view-draw";
import type { ParticleView } from "../../sim/particles/runner";
import type { SensorLog } from "../../sim/sensors/log";
import type { EditorController, PointerInput } from "../editor/controller";
import { gravityArrow } from "../editor/gravity";
import { heliostatMarks } from "../editor/heliostat";
import { type Arrow, outletArrows } from "../editor/outlet-arrows";
import { localBox } from "../editor/shape-ops";
import { screenToWorld, type View, worldToScreen } from "../editor/viewport";
import { formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import { seriesColor } from "../measure/graph";
import Icon from "./Icon.svelte";
import SensorGraph from "./SensorGraph.svelte";

let {
  t,
  locale,
  doc,
  selectedId,
  controller,
  view,
  canvas = $bindable(null),
  overlayCanvas = $bindable(null),
  onResize,
  onPointer = () => {},
  onDoubleTap = () => {},
  selectedSensor = null,
  sensorText = new Map(),
  selection = [],
  materialLayer = "off",
  viewOverlay = null,
  selectedAnnotation = null,
  labelText = new Map(),
  fieldGraph = null,
  particles = null,
  sunBeta = null,
  simTime = 0,
  ghosts = [],
}: {
  t: Translate;
  locale: Locale;
  doc: SceneDocument;
  selectedId: string | null;
  controller: EditorController;
  view: View;
  canvas?: HTMLCanvasElement | null;
  /** Canvas für Isothermen und Wärmestrompfeile in Bildschirmauflösung (Task_10) */
  overlayCanvas?: HTMLCanvasElement | null;
  /** Größe des Viewports in CSS-Pixeln */
  onResize: (w: number, h: number) => void;
  /** Weltposition des Zeigers (null = außerhalb) */
  onPointer?: (w: [number, number] | null) => void;
  onDoubleTap?: (id: string | null) => void;
  selectedSensor?: string | null;
  /** angezeigter Wert je Sensor-ID (mit Einheit) */
  sensorText?: ReadonlyMap<string, string>;
  /** Mehrfachauswahl (Task_23): weitere ausgewählte Formen werden hervorgehoben */
  selection?: readonly string[];
  /** Materialebene (Task_25): aus, Mischung oder Ansicht „Material“ */
  materialLayer?: "off" | MaterialLayerMode;
  /** Zusatzansichten (Task_33): Wärmestromlinien, Geschwindigkeitspfeile, Raster, Lineale, Sichtfaktoren, Sonne */
  viewOverlay?: ViewOverlayModel | null;
  /** Task_34: ausgewähltes Feldobjekt, aufgelöste Beschriftungstexte, Daten der Feldgraphen */
  selectedAnnotation?: string | null;
  labelText?: ReadonlyMap<string, string>;
  fieldGraph?: {
    log: SensorLog;
    revision: number;
    units: { temperature: TempUnit; power: "W/m" | "W"; depth: number };
  } | null;
  /** Partikel der Laufzeit (Task_38); null: Anfangslage aus dem Dokument */
  particles?: ParticleView | null;
  /** Profilwinkel der Sonne (Task_40, Heliostat-Ebene); null ohne Sonne */
  sunBeta?: number | null;
  /** simulierte Zeit, s – Lage bewegter Verschatter (Task_41) */
  simTime?: number;
  /** Geisterkonturen der Ursprungs- bzw. Vergleichsvariante (Task_51), nur Darstellung */
  ghosts?: readonly Shape[];
} = $props();

// Partikel (Task_38): Kreise in Durchmesser (mind. 3 px), vorgegebene Bewegung hohl; Quellen als Strecke mit
// Richtungspfeil. Achromatisch wie alle Feld-Overlays. Task_67: bis PARTICLE_SVG_MAX als SVG-Kreise, darüber in
// einem Canvas (gleiche Lage, Größe und Farben, je Bild ohne DOM-Arbeit).
const particleTotal = $derived(particleCount(particles, doc));
const particlesSvg = $derived(particleTotal <= PARTICLE_SVG_MAX);
const particleDots = $derived(particlesSvg ? dotsOf(particles, doc, view) : []);
// Verschatter (Task_41): Rahmen in Bildschirmkoordinaten zur simulierten Zeit; Deckkraft der Fläche nach 1 − τ
const shadeMarks = $derived(
  sceneShades(doc).map((s0) => {
    const s = shadeAt(doc, s0, simTime);
    const a = worldToScreen(view, [s.x - s.width / 2, s.y + s.height / 2]);
    const b = worldToScreen(view, [s.x + s.width / 2, s.y - s.height / 2]);
    return {
      id: s.id,
      kind: s.kind,
      l: a[0],
      t: a[1],
      w: b[0] - a[0],
      h: b[1] - a[1],
      o: 0.05 + 0.25 * (1 - s.transmittance),
    };
  }),
);
// Heliostaten (Task_40): nachgeführte Spiegelebene und Ziel in Bildschirmkoordinaten
const helioMarks = $derived(
  heliostatMarks(doc, sunBeta).map((h) => ({
    id: h.id,
    c: worldToScreen(view, h.center),
    a: h.a ? worldToScreen(view, h.a) : null,
    b: h.b ? worldToScreen(view, h.b) : null,
    t: worldToScreen(view, h.target),
  })),
);
const feederMarks = $derived(
  sceneFeeders(doc).map((f) => {
    const c = Math.cos(f.angle);
    const s = Math.sin(f.angle);
    const h = f.width / 2;
    const a = worldToScreen(view, [f.x + s * h, f.y - c * h]);
    const b = worldToScreen(view, [f.x - s * h, f.y + c * h]);
    const m = worldToScreen(view, [f.x, f.y]);
    const head: [number, number] = [m[0] + c * 18, m[1] - s * 18];
    return { id: f.id, a, b, arrow: arrowParts({ tail: m, head }) };
  }),
);

// Feldobjekte (Task_34): Bildschirmlage, Text und Bildquelle je Objekt
type DrawnAnnotation = {
  a: Annotation;
  left: number;
  top: number;
  w: number;
  h: number;
  text: string | null;
  tx: number;
  ty: number;
  anchor: "start" | "middle" | "end";
  fontPx: number;
};
const annots = $derived.by(() => {
  const out: DrawnAnnotation[] = [];
  for (const a of sceneAnnotations(doc)) {
    const b = annotationBox(doc, a);
    const at = annotationAnchor(doc, a);
    if (!b || !at) continue;
    const [tx, ty] = worldToScreen(view, at);
    const text = a.kind === "text" ? a.text : a.kind === "label" ? (labelText.get(a.id) ?? a.template) : null;
    out.push({
      a,
      left: view.ox + b.x0 * view.scale,
      top: view.oy - b.y1 * view.scale,
      w: (b.x1 - b.x0) * view.scale,
      h: (b.y1 - b.y0) * view.scale,
      text,
      tx,
      ty,
      anchor: a.kind === "label" ? "middle" : a.kind === "text" ? (a.align ?? "start") : "start",
      fontPx: a.kind === "text" || a.kind === "label" ? a.size * view.scale : 0,
    });
  }
  return out;
});
const backAnnots = $derived(annots.filter((d) => d.a.kind === "image" && d.a.layer === "back"));
const frontAnnots = $derived(
  annots.filter((d) => !(d.a.kind === "image" && d.a.layer === "back") && d.a.kind !== "graph"),
);
const graphAnnots = $derived(annots.filter((d) => d.a.kind === "graph"));
/** Vorlage hinter dem Feld (Task_76): Körper und Feld durchscheinend, solange ein gesperrtes Bild hinten liegt */
const backTemplate = $derived(backAnnots.some((d) => d.a.kind === "image" && d.a.locked === true));
function clipName(src: string): ClipartName | null {
  const n = src.startsWith("clipart:") ? src.slice(8) : "";
  return isClipartName(n) ? n : null;
}

const viewPrims = $derived(
  viewOverlay
    ? overlayPrimitives(viewOverlay, (p) => worldToScreen(view, p), view.scale, locale === "de" ? "," : ".")
    : null,
);
/**
 * Linien gleicher Art, Breite, Deckkraft und Strichelung zu je einem Pfad zusammengefasst (ein DOM-Element statt
 * Hunderten): hält die Zeichenkosten der Zusatzansichten klein (Abnahme Task_33).
 */
const viewPaths = $derived.by(() => {
  if (!viewPrims) return [];
  const groups = new Map<
    string,
    { kind: string; width: number; alpha: number; dash: string | undefined; d: string[]; heads: string[] }
  >();
  const seg = (pts: readonly (readonly [number, number])[]) =>
    pts.map(([x, y], k) => `${k === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  for (const l of viewPrims.lines) {
    const dash = l.dash ? l.dash.join(" ") : undefined;
    const key = `${l.kind}|${l.width.toFixed(2)}|${l.alpha.toFixed(2)}|${dash ?? ""}`;
    let g = groups.get(key);
    if (!g) {
      g = { kind: l.kind, width: l.width, alpha: l.alpha, dash, d: [], heads: [] };
      groups.set(key, g);
    }
    g.d.push(seg(l.pts));
    if (l.head) g.heads.push(`${seg(l.head)}Z`);
  }
  return [...groups.entries()].map(([key, g]) => ({ key, ...g, d: g.d.join(""), heads: g.heads.join("") }));
});

let host = $state<HTMLElement | null>(null);
let hostW = $state(0);
let hostH = $state(0);
let materialCanvas = $state<HTMLCanvasElement | null>(null);
/** Dauer des letzten Neuzeichnens der Materialebene, ms (Messung, Task_25) */
let materialMs = $state(0);
// Materialebene nur bei Änderung neu zeichnen (Dokument/Vorschau, Ansicht, Größe, Modus)
$effect(() => {
  const cv = materialCanvas;
  if (!cv) return;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(hostW * dpr));
  const h = Math.max(1, Math.round(hostH * dpr));
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  if (materialLayer === "off") {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return;
  }
  const t0 = performance.now();
  drawMaterialLayer(ctx, { doc, view, dpr, width: w, height: h, mode: materialLayer });
  materialMs = performance.now() - t0;
});
// Partikel-Canvas (Task_67): je neuer Momentaufnahme bzw. Ansicht neu zeichnen; Farben aus den Overlay-Tokens
let particleCanvas = $state<HTMLCanvasElement | null>(null);
let particleStyle: ParticleStyle | null = null;
let particleTheme: string | null = null;
function overlayStyle(): ParticleStyle {
  const theme = host?.closest("[data-theme]")?.getAttribute("data-theme") ?? "";
  if (!particleStyle || theme !== particleTheme) {
    const cs = host ? getComputedStyle(host) : null;
    particleStyle = {
      ink: cs?.getPropertyValue("--overlay-ink").trim() || "#fff",
      halo: cs?.getPropertyValue("--overlay-halo").trim() || "#000",
    };
    particleTheme = theme;
  }
  return particleStyle;
}
$effect(() => {
  const cv = particleCanvas;
  if (!cv) return;
  const p = particles;
  const v = view;
  const d = doc;
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(1, Math.round(hostW * dpr));
  const h = Math.max(1, Math.round(hostH * dpr));
  if (cv.width !== w) cv.width = w;
  if (cv.height !== h) cv.height = h;
  const ctx = cv.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  drawParticles(ctx, p, d, v, overlayStyle(), { width: hostW, height: hostH });
});
const sensors = $derived(sceneSensors(doc));
/** Linie, Pfeil (Richtung der Normalen) bzw. Rechteck eines Sensors in Bildschirmkoordinaten. */
function sensorShape(s: Sensor): { line?: string; arrow?: string; area?: string } {
  if (s.kind === "heatFlux" || s.kind === "volumeFlow") {
    const tx = -Math.sin(s.angle);
    const ty = Math.cos(s.angle);
    const h = s.length / 2;
    const a = worldToScreen(view, [s.x - tx * h, s.y - ty * h]);
    const b = worldToScreen(view, [s.x + tx * h, s.y + ty * h]);
    // Pfeil bei drei Vierteln der Linie (nicht unter dem Wert-Chip am Pin)
    const c: [number, number] = [a[0] + 0.75 * (b[0] - a[0]), a[1] + 0.75 * (b[1] - a[1])];
    // Normale in Bildschirmrichtung (y nach unten)
    const nx = Math.cos(s.angle);
    const ny = -Math.sin(s.angle);
    const tip: [number, number] = [c[0] + nx * 12, c[1] + ny * 12];
    const bx = c[0] + nx * 4;
    const by = c[1] + ny * 4;
    const arrow = [tip, [bx - ny * 4, by + nx * 4] as const, [bx + ny * 4, by - nx * 4] as const]
      .map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`)
      .join(" ");
    return { line: `${a[0]},${a[1]} ${b[0]},${b[1]}`, arrow };
  }
  if (s.kind === "areaMean" || s.kind === "markerMean" || s.kind === "hygrometer") {
    const a = worldToScreen(view, [s.x - s.width / 2, s.y - s.height / 2]);
    const b = worldToScreen(view, [s.x + s.width / 2, s.y + s.height / 2]);
    return { area: `${a[0]},${a[1]} ${b[0]},${a[1]} ${b[0]},${b[1]} ${a[0]},${b[1]}` };
  }
  return {};
}
let tick = $state(0);
let cursor = $state("default");

$effect(() => controller.subscribe(() => tick++));
$effect(() => {
  const el = host;
  if (!el) return;
  const ro = new ResizeObserver(() => onResize(el.clientWidth, el.clientHeight));
  ro.observe(el);
  onResize(el.clientWidth, el.clientHeight);
  return () => ro.disconnect();
});

const box = $derived({
  left: view.ox,
  top: view.oy - doc.domain.height * view.scale,
  width: doc.domain.width * view.scale,
  height: doc.domain.height * view.scale,
});
const overlay = $derived.by(() => {
  void tick;
  void view;
  void doc;
  void selectedId;
  return controller.overlay();
});
const selected = $derived(doc.shapes.find((s) => s.id === selectedId) ?? null);
const selLock = $derived(selected ? shapeLock(selected) : null);
// Schloss-Marken (Task_27): rechts oben an der Hülle jeder gesperrten Form
const lockMarks = $derived(
  doc.shapes
    .filter((s) => isLocked(s))
    .map((s) => {
      const b = shapeBounds(s);
      return { id: s.id, at: worldToScreen(view, [b.x1, b.y1]) };
    }),
);

// Innenkonturen der Behälter (Task_31): Füllung und Leerraum als dünne Linie (Wand = Außenkontur)
const containerParts = $derived(
  doc.shapes
    .filter((s) => s.container)
    .flatMap((s) => expandShape(s, doc).filter((p) => p.id !== s.id && !p.id.endsWith("#empty"))),
);

// Schwerkraft (Task_32): nur mit Strömung und ausdrücklich gesetzter Schwerkraft; gleichförmig als Pfeil oben
// links im Gebiet (Richtung von g), radial als Zentrum mit vier Pfeilen nach innen. Achromatisch (Overlay-Tinte).
const gravityMark = $derived.by(() => {
  if (!doc.flow || !doc.gravity) return null;
  const a = gravityArrow(doc.gravity, doc.domain);
  if (!a) return null;
  if (a.kind === "uniform") {
    const [cx, cy] = worldToScreen(view, [0, doc.domain.height]);
    const ax = cx + 34;
    const ay = cy + 34;
    return {
      kind: "uniform" as const,
      arrows: [{ tail: [ax - 18 * a.dx, ay + 18 * a.dy], head: [ax + 18 * a.dx, ay - 18 * a.dy] } as Arrow],
      at: [ax, ay] as [number, number],
    };
  }
  const [x, y] = worldToScreen(view, [a.x, a.y]);
  const arrows = [0, 1, 2, 3].map((k) => {
    const ux = Math.cos((k * Math.PI) / 2);
    const uy = Math.sin((k * Math.PI) / 2);
    return { tail: [x + 30 * ux, y + 30 * uy], head: [x + 12 * ux, y + 12 * uy] } as Arrow;
  });
  return { kind: "radial" as const, arrows, at: [x, y] as [number, number] };
});

// Ausströmpfeile aller Ventilatoren (Task_30), auch bei laufender Simulation und im CPU-Modus
const fanArrows = $derived(
  doc.shapes.filter((s) => s.role.kind === "fan").map((s) => ({ id: s.id, arrows: outletArrows(s, view) })),
);

/** Pfeil als Schaft (ohne Spitze) und Spitze (Dreieck 6 × 7 px) */
function arrowParts(a: Arrow): { shaft: string; head: string } {
  const dx = a.head[0] - a.tail[0];
  const dy = a.head[1] - a.tail[1];
  const l = Math.hypot(dx, dy) || 1;
  const ux = dx / l;
  const uy = dy / l;
  const bx = a.head[0] - ux * 6;
  const by = a.head[1] - uy * 6;
  const f = (x: number, y: number) => `${x.toFixed(1)},${y.toFixed(1)}`;
  return {
    shaft: `${f(a.tail[0], a.tail[1])} ${f(bx, by)}`,
    head: `${f(a.head[0], a.head[1])} ${f(bx - uy * 3.5, by + ux * 3.5)} ${f(bx + uy * 3.5, by - ux * 3.5)}`,
  };
}

/**
 * SVG-Pfad der Kontur in Bildschirmkoordinaten (Task_23: Pfadformen mit kubischen Kanten und mehreren
 * Konturen, Füllregel gerade-ungerade; Rechteck/Polygon als Strecken, Ellipse als 72-Eck).
 */
function outline(s: Shape): string {
  const g = s.geometry;
  const S = (x: number, y: number) => {
    const [a, b] = worldToScreen(view, localToWorld(s.transform, [x, y]));
    return `${a.toFixed(2)} ${b.toFixed(2)}`;
  };
  if (g.kind === "ellipse") {
    const pts = Array.from({ length: 72 }, (_, k) => {
      const a = (k / 72) * 2 * Math.PI;
      return S((g.width / 2) * Math.cos(a), (g.height / 2) * Math.sin(a));
    });
    return `M${pts.join(" L")} Z`;
  }
  const pg = toPath(g);
  let d = "";
  for (const c of pg.contours) {
    c.forEach((n, i) => {
      if (i === 0) d += `M${S(n[0], n[1])}`;
      const m = c[(i + 1) % c.length] as typeof n;
      const curved = (n[4] ?? 0) !== 0 || (n[5] ?? 0) !== 0 || (m[2] ?? 0) !== 0 || (m[3] ?? 0) !== 0;
      d += curved
        ? ` C${S(n[0] + (n[4] ?? 0), n[1] + (n[5] ?? 0))} ${S(m[0] + (m[2] ?? 0), m[1] + (m[3] ?? 0))} ${S(m[0], m[1])}`
        : ` L${S(m[0], m[1])}`;
    });
    d += " Z";
  }
  return d;
}

const selBox = $derived.by(() => {
  if (!selected) return null;
  const b = localBox(selected);
  const c = worldToScreen(view, localToWorld(selected.transform, [(b.u0 + b.u1) / 2, (b.v0 + b.v1) / 2]));
  const w = (b.u1 - b.u0) * view.scale;
  const h = (b.v1 - b.v0) * view.scale;
  return { left: c[0] - w / 2, top: c[1] - h / 2, w, h, deg: (-selected.transform.rotation * 180) / Math.PI };
});

function input(e: PointerEvent | MouseEvent): PointerInput {
  const r = (host as HTMLElement).getBoundingClientRect();
  const pe = e as PointerEvent;
  const type = pe.pointerType === "touch" || pe.pointerType === "pen" ? pe.pointerType : "mouse";
  return {
    id: pe.pointerId ?? 1,
    x: e.clientX - r.left,
    y: e.clientY - r.top,
    type,
    shift: e.shiftKey,
    alt: e.altKey,
    ctrl: e.ctrlKey || e.metaKey,
  };
}
/** Kontextmenü eines Ankers des Pfad-Entwurfs (Task_82): Lage (Feld-Viewport) und Anker */
let anchorMenu = $state<{ x: number; y: number; i: number } | null>(null);
function contextMenu(e: MouseEvent) {
  const p = input(e);
  const i = controller.anchorAt(p);
  if (i === null) return;
  e.preventDefault();
  controller.selectAnchor(i);
  anchorMenu = { x: p.x, y: p.y, i };
}
function down(e: PointerEvent) {
  anchorMenu = null;
  if (e.button !== 0 && e.pointerType === "mouse") return;
  try {
    host?.setPointerCapture(e.pointerId);
  } catch {
    // synthetische Ereignisse (Tests) haben keinen aktiven Zeiger
  }
  // Eingabefelder im Inspector übernehmen ihren Wert beim Verlassen
  (document.activeElement as HTMLElement | null)?.blur?.();
  controller.down(input(e));
}
function move(e: PointerEvent) {
  const p = input(e);
  // Freihand: zusammengefasste Zwischenpunkte (getCoalescedEvents) für eine dichte Spur
  if (controller.tool === "freehand" && controller.busy && typeof e.getCoalescedEvents === "function") {
    for (const c of e.getCoalescedEvents().slice(0, -1)) controller.move(input(c));
  }
  controller.move(p);
  cursor = controller.cursorAt(p);
  onPointer(screenToWorld(view, [p.x, p.y]));
}
function up(e: PointerEvent) {
  controller.up(input(e));
}
function dbl(e: MouseEvent) {
  onDoubleTap(controller.doubleClick(input(e)));
}
function wheel(e: WheelEvent) {
  e.preventDefault();
  const p = input(e);
  controller.wheel(p.x, p.y, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY);
}
const dimText = (m: number) => formatNumber(m * 1000, locale, 1);
</script>

{#snippet annotImage(d: DrawnAnnotation)}
  {#if d.a.kind === "image"}
    {@const c = clipName(d.a.src)}
    {#if c}
      {@const k = Math.min(d.w, d.h) / 24}
      <g transform="translate({d.left + (d.w - 24 * k) / 2} {d.top + (d.h - 24 * k) / 2}) scale({k})" opacity={d.a.opacity ?? 1} data-annotation={d.a.id} data-kind="image" data-clipart={c}>
        {#each CLIPART[c].paths as p}<path class="ol-clip-halo" d={p} />{/each}
        {#each CLIPART[c].paths as p}<path class="ol-clip" d={p} />{/each}
      </g>
    {:else}
      <image href={d.a.src} x={d.left} y={d.top} width={d.w} height={d.h} preserveAspectRatio="none" opacity={d.a.opacity ?? 1} data-annotation={d.a.id} data-kind="image" />
    {/if}
  {/if}
{/snippet}

<div
  class="ed-viewport"
  bind:this={host}
  bind:clientWidth={hostW}
  bind:clientHeight={hostH}
  style:cursor
  role="application"
  aria-label={t("view.fieldLabel")}
  tabindex="-1"
  data-testid="field-viewport"
  onpointerdown={down}
  onpointermove={move}
  onpointerup={up}
  onpointercancel={up}
  onpointerleave={() => onPointer(null)}
  ondblclick={dbl}
  oncontextmenu={contextMenu}
  onwheel={wheel}
>
  {#if backAnnots.length}
    <svg class="ed-annot ed-annot--back" aria-hidden="true" data-testid="annot-back">
      {#each backAnnots as d (d.a.id)}{@render annotImage(d)}{/each}
    </svg>
  {/if}
  <div
    class="ed-field"
    class:is-under={backAnnots.length > 0}
    class:is-template={backTemplate}
    style:left="{box.left}px"
    style:top="{box.top}px"
    style:width="{box.width}px"
    style:height="{box.height}px"
  >
    <canvas bind:this={canvas}></canvas>
  </div>
  <canvas
    class="ed-material"
    class:is-template={backTemplate}
    bind:this={materialCanvas}
    aria-hidden="true"
    data-testid="material-canvas"
    data-mode={materialLayer}
    data-ms={materialMs.toFixed(2)}
  ></canvas>
  <canvas class="ed-overlay-gl" bind:this={overlayCanvas} aria-hidden="true" data-testid="overlay-canvas"></canvas>
  {#if !particlesSvg}
    <canvas class="ed-particles" bind:this={particleCanvas} aria-hidden="true" data-testid="particle-canvas"></canvas>
  {/if}
  <svg class="ed-overlay" aria-hidden="true">
    {#if viewPrims}
      <g data-testid="view-extras" data-ruler-unit={viewPrims.rulerUnit ?? ""}>
        {#each viewPaths as g (g.key)}
          <path class="ol-halo ol-x" d={g.d} style:stroke-width={g.width + 2} opacity={g.alpha} stroke-dasharray={g.dash} />
          <path class="ol-ink ol-x" data-kind={g.kind} d={g.d} style:stroke-width={g.width} opacity={g.alpha} stroke-dasharray={g.dash} />
          {#if g.heads}<path class="ol-fan-head" d={g.heads} opacity={g.alpha} />{/if}
        {/each}
        {#each viewPrims.texts as tx}
          {#if tx.text}<text class="ol-x-text" x={tx.x} y={tx.y} text-anchor={tx.anchor}>{tx.text}</text>{/if}
        {/each}
      </g>
    {/if}
    {#if ghosts.length > 0}
      <g data-testid="origin-ghosts" data-count={ghosts.length}>
        {#each ghosts as g (g.id)}
          {@const d = outline(g)}
          <path class="ol-ghost-halo" fill-rule="evenodd" {d} />
          <path class="ol-ghost" class:is-removed={!doc.shapes.some((s) => s.id === g.id)} fill-rule="evenodd" {d} data-ghost={g.id} />
        {/each}
      </g>
    {/if}
    {#each doc.shapes as s (s.id)}
      {@const d = outline(s.container?.open ? (expandShape(s, doc).find((p) => p.id === s.id) ?? s) : s)}
      <path class="ol-halo" fill-rule="evenodd" {d} />
      <path
        class="ol-ink"
        class:ol-fixed={s.role.kind === "fixed"}
        class:ol-airmass={isAirMass(doc, s)}
        class:ol-multi={selection.length > 1 && selection.includes(s.id)}
        fill-rule="evenodd"
        {d}
        data-shape={s.id}
      />
    {/each}
    {#each containerParts as p (p.id)}
      <path class="ol-inner" fill-rule="evenodd" d={outline(p)} data-container-part={p.id} />
    {/each}
    {#each fanArrows as f (f.id)}
      <g data-fan-arrows={f.id} data-count={f.arrows.length}>
        {#each f.arrows as a}
          {@const q = arrowParts(a)}
          <polyline class="ol-halo ol-fan" points={q.shaft} />
          <polyline class="ol-ink ol-fan" points={q.shaft} />
          <polygon class="ol-fan-head" points={q.head} />
        {/each}
      </g>
    {/each}
    {#if gravityMark}
      <g data-testid="gravity-mark" data-kind={gravityMark.kind}>
        {#if gravityMark.kind === "radial"}
          <circle class="ol-halo" cx={gravityMark.at[0]} cy={gravityMark.at[1]} r="4" />
          <circle class="ol-ink" cx={gravityMark.at[0]} cy={gravityMark.at[1]} r="4" />
        {/if}
        {#each gravityMark.arrows as a}
          {@const q = arrowParts(a)}
          <polyline class="ol-halo ol-fan" points={q.shaft} />
          <polyline class="ol-ink ol-fan" points={q.shaft} />
          <polygon class="ol-fan-head" points={q.head} />
        {/each}
      </g>
    {/if}
    {#if overlay.outlet?.edge}
      {@const [a, b] = overlay.outlet.edge}
      <line class="ol-outlet-halo" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
      <line class="ol-outlet" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} data-testid="outlet-hover" />
    {:else if overlay.outlet?.at && overlay.outlet.dir !== null}
      {@const at = overlay.outlet.at}
      {@const q = arrowParts({ tail: at, head: [at[0] + Math.cos(overlay.outlet.dir) * 18, at[1] + Math.sin(overlay.outlet.dir) * 18] })}
      <polyline class="ol-outlet-halo" points={q.shaft} />
      <polyline class="ol-outlet" points={q.shaft} data-testid="outlet-hover" />
      <polygon class="ol-fan-head" points={q.head} />
    {/if}
    {#if overlay.brush}
      {@const b = overlay.brush}
      {@const r = Math.max(4, b.r)}
      <circle class="ol-brush-halo" cx={b.at[0]} cy={b.at[1]} r={r} />
      <circle class="ol-brush" class:is-cool={b.cool} cx={b.at[0]} cy={b.at[1]} r={r} data-testid="brush-ring" data-cool={b.cool} />
      <line class="ol-brush-sign" x1={b.at[0] - 4} y1={b.at[1]} x2={b.at[0] + 4} y2={b.at[1]} />
      {#if !b.cool}<line class="ol-brush-sign" x1={b.at[0]} y1={b.at[1] - 4} x2={b.at[0]} y2={b.at[1] + 4} />{/if}
    {/if}
    {#each sensors as s (s.id)}
      {@const g = sensorShape(s)}
      {#if g.line}
        <polyline class="ol-halo" points={g.line} />
        <polyline class="ol-ink" points={g.line} data-sensor-line={s.id} />
        <polygon class="ol-arrow" points={g.arrow} />
      {:else if g.area}
        <polygon class="ol-halo" points={g.area} />
        <polygon class="ol-ink ol-area" points={g.area} data-sensor-area={s.id} />
      {/if}
    {/each}
    {#each shadeMarks as s (s.id)}
      <g class="ol-shade" style={`--shade-o: ${s.o}`} data-shade={s.id}>
        {#if s.kind === "cloud"}
          <path class="ol-shade-body" transform={`translate(${s.l} ${s.t}) scale(${s.w} ${s.h})`} d="M.12 .9A.2 .26 0 0 1 .2 .46 .26 .32 0 0 1 .56 .14 .24 .28 0 0 1 .86 .44 .19 .23 0 0 1 .9 .9Z" />
        {:else if s.kind === "tree"}
          <line class="ol-shade-trunk" x1={s.l + s.w / 2} y1={s.t + s.h} x2={s.l + s.w / 2} y2={s.t + 1.35 * s.h} />
          <ellipse class="ol-shade-body" cx={s.l + s.w / 2} cy={s.t + s.h / 2} rx={s.w / 2} ry={s.h / 2} />
        {:else}
          <rect class="ol-shade-body" x={s.l} y={s.t} width={s.w} height={s.h} />
        {/if}
      </g>
    {/each}
    {#each helioMarks as h (h.id)}
      <line class="ol-helio-ray" x1={h.c[0]} y1={h.c[1]} x2={h.t[0]} y2={h.t[1]} />
      {#if h.a && h.b}
        <line class="ol-halo" x1={h.a[0]} y1={h.a[1]} x2={h.b[0]} y2={h.b[1]} />
        <line class="ol-ink ol-helio" x1={h.a[0]} y1={h.a[1]} x2={h.b[0]} y2={h.b[1]} data-heliostat={h.id} />
      {/if}
      <circle class="ol-helio-target" cx={h.t[0]} cy={h.t[1]} r="5" data-heliostat-target={h.id} />
    {/each}
    {#if feederMarks.length > 0 || particleTotal > 0}
      <g data-testid="particles" data-count={particleTotal}>
        {#each feederMarks as f (f.id)}
          <line class="ol-halo" x1={f.a[0]} y1={f.a[1]} x2={f.b[0]} y2={f.b[1]} />
          <line class="ol-ink ol-feeder" x1={f.a[0]} y1={f.a[1]} x2={f.b[0]} y2={f.b[1]} data-feeder={f.id} />
          <polyline class="ol-halo ol-fan" points={f.arrow.shaft} />
          <polyline class="ol-ink ol-fan" points={f.arrow.shaft} />
          <polygon class="ol-fan-head" points={f.arrow.head} />
        {/each}
        {#each particleDots as p}
          <circle class="ol-particle" class:is-driven={p.driven} class:is-thermal={p.thermal} cx={p.cx} cy={p.cy} r={p.r} />
        {/each}
      </g>
    {/if}
  </svg>
  <svg class="ed-annot" aria-hidden="true" data-testid="annot-front">
    {#each frontAnnots as d (d.a.id)}
      {#if d.text !== null}
        <text class="ol-annot-text" x={d.tx} y={d.ty} font-size={d.fontPx} text-anchor={d.anchor} dominant-baseline="central" data-annotation={d.a.id} data-kind={d.a.kind}>{d.text}</text>
      {:else}
        {@render annotImage(d)}
      {/if}
    {/each}
    {#each annots as d (d.a.id)}
      {#if d.a.id === selectedAnnotation}
        <rect class="ol-annot-sel" x={d.left - 3} y={d.top - 3} width={d.w + 6} height={d.h + 6} data-testid="annot-selected" />
      {/if}
    {/each}
  </svg>
  <!-- Entwürfe, Fang und Knoten über den Bildern der Ebene „vorn“ (Nachzeichnen, Task_72) -->
  <svg class="ed-overlay ed-overlay--draft" aria-hidden="true" data-testid="overlay-draft">
    {#if overlay.wall}
      <!-- Vorschau „Als Wand beenden“ (Task_75): halbtransparent unter dem Linienentwurf -->
      <path class="ol-wall" d={overlay.wall.d} fill-rule="evenodd" data-testid="wall-preview" />
    {/if}
    {#if overlay.polygon}
      {@const pl = [...overlay.polygon.points, ...(overlay.polygon.rubber && !overlay.wire ? [overlay.polygon.rubber] : [])]
        .map(([x, y]) => `${x},${y}`)
        .join(" ")}
      <polyline class="ol-halo" points={pl} />
      <polyline class="ol-ink ol-draft" points={pl} />
      {#each overlay.polygon.points as [x, y], i}
        <rect class="ol-vertex" class:is-first={i === 0 && overlay.polygon.canClose} x={x - 4} y={y - 4} width="8" height="8" />
      {/each}
    {/if}
    {#if overlay.spline}
      <path class="ol-halo" d={overlay.spline.d} />
      <path class="ol-ink ol-draft" class:is-closed={overlay.spline.closed} d={overlay.spline.d} data-testid="spline-draft" data-closed={overlay.spline.closed} />
      {#each overlay.spline.nodes as n, i}
        {#each [n.in, n.out] as h}
          {#if h}
            <line class="ol-tangent" x1={n.at[0]} y1={n.at[1]} x2={h[0]} y2={h[1]} />
            <circle class="ol-handle" cx={h[0]} cy={h[1]} r="3.5" />
          {/if}
        {/each}
        {#if n.corner}
          <rect class="ol-vertex" class:is-first={i === 0 && overlay.spline.canClose} x={n.at[0] - 4} y={n.at[1] - 4} width="8" height="8" data-fit-point="corner" />
        {:else}
          <circle class="ol-vertex ol-fit" class:is-first={i === 0 && overlay.spline.canClose} cx={n.at[0]} cy={n.at[1]} r="4" data-fit-point="smooth" />
        {/if}
      {/each}
      {#if overlay.spline.via}
        <circle class="ol-handle" cx={overlay.spline.via[0]} cy={overlay.spline.via[1]} r="3.5" data-testid="arc-via" />
      {/if}
    {/if}
    {#if overlay.anchors}
      <!-- Anker des Pfad-Entwurfs (Task_82): Ziehgriffe; im Entwurf nach dem Schließen mit geschlossenem Umriss -->
      {@const an = overlay.anchors}
      {#if an.d}
        <path class="ol-halo" d={an.d} />
        <path class="ol-ink ol-draft" d={an.d} data-testid="anchor-draft" />
      {/if}
      <g data-testid="anchors" data-count={an.points.length} data-closed={an.closed}>
        {#each an.points as [x, y], i}
          <circle class="ol-anchor" class:is-hover={an.hover === i} class:is-selected={an.selected === i} cx={x} cy={y} r={an.hover === i || an.selected === i ? 6 : 5} data-anchor={i} />
        {/each}
      </g>
    {/if}
    {#if overlay.wire}
      <!-- Kantenfang (Task_77): Live-Wire-Weg vom letzten Punkt bis zum Zeiger -->
      {@const pl = overlay.wire.map(([x, y]) => `${x},${y}`).join(" ")}
      <polyline class="ol-halo" points={pl} />
      <polyline class="ol-ink ol-wire" points={pl} data-testid="magnet-wire" data-count={overlay.wire.length} />
    {/if}
    {#if overlay.stroke}
      {@const pl = overlay.stroke.map(([x, y]) => `${x},${y}`).join(" ")}
      <polyline class="ol-halo" points={pl} />
      <polyline class="ol-ink ol-stroke" points={pl} data-testid="freehand-stroke" />
    {/if}
    {#if overlay.knife}
      {@const k = overlay.knife}
      <line class="ol-halo" x1={k.a[0]} y1={k.a[1]} x2={k.b[0]} y2={k.b[1]} />
      <line class="ol-ink ol-knife" x1={k.a[0]} y1={k.a[1]} x2={k.b[0]} y2={k.b[1]} data-testid="knife-line" />
    {/if}
    {#if overlay.imageRef}
      <!-- Bezugsstrecke „Maßstab über Bezugsmaß“ (Task_76) -->
      {@const r = overlay.imageRef}
      {@const pl = [...r.points, ...(r.pointer ? [r.pointer] : [])].map(([x, y]) => `${x},${y}`).join(" ")}
      <g data-testid="image-ref" data-count={r.points.length}>
        <polyline class="ol-halo" points={pl} />
        <polyline class="ol-ink ol-ref" points={pl} />
        {#each r.points as [x, y]}
          <circle class="ol-vertex" cx={x} cy={y} r="4" data-ref-point />
        {/each}
      </g>
    {/if}
    {#if overlay.snap}
      <g data-testid="snap-guides" data-count={overlay.snap.lines.length}>
        {#each overlay.snap.lines as [a, b]}
          <line class="ol-snap-halo" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} />
          <line class="ol-snap" x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} data-snap-line />
        {/each}
        {#if overlay.snap.point}
          {@const q = overlay.snap.point}
          <rect class="ol-snap-point" x={q[0] - 4} y={q[1] - 4} width="8" height="8" transform={`rotate(45 ${q[0]} ${q[1]})`} data-testid="snap-point" />
        {/if}
      </g>
    {/if}
    {#if overlay.nodes}
      {#each overlay.nodes.points as n, i}
        {#each [n.in, n.out] as h}
          {#if h}
            <line class="ol-tangent" x1={n.at[0]} y1={n.at[1]} x2={h[0]} y2={h[1]} />
            <circle class="ol-handle" cx={h[0]} cy={h[1]} r="3.5" />
          {/if}
        {/each}
        <rect
          class="ol-vertex ol-node"
          class:is-active={overlay.nodes.active === i || overlay.nodes.selected.includes(i)}
          class:is-seg={overlay.nodes.activeSegment === i}
          x={n.at[0] - 4}
          y={n.at[1] - 4}
          width="8"
          height="8"
          data-node={i}
        />
      {/each}
    {/if}
  </svg>
  {#if fieldGraph}
    {#each graphAnnots as d (d.a.id)}
      {@const ids = d.a.kind === "graph" ? d.a.sensors : undefined}
      <div class="ed-fgraph" class:is-selected={d.a.id === selectedAnnotation} style:left="{d.left}px" style:top="{d.top}px" style:width="{d.w}px" style:height="{d.h}px" data-annotation={d.a.id} data-kind="graph">
        {#if sensors.length === 0}
          <span class="ed-fgraph-empty">{t("bottom.sensorsEmpty")}</span>
        {:else}
          <SensorGraph {t} {locale} log={fieldGraph.log} revision={fieldGraph.revision} sensors={ids ? sensors.filter((s) => ids.includes(s.id)) : sensors} units={fieldGraph.units} spark />
        {/if}
      </div>
    {/each}
  {/if}
  <div class="ed-sensors">
    {#each sensors as s, i (s.id)}
      {@const c = worldToScreen(view, [s.x, s.y])}
      <div
        class="sensor"
        class:sensor--flux={s.kind === "heatFlux" || s.kind === "volumeFlow"}
        class:sensor--area={s.kind === "areaMean" || s.kind === "markerMean" || s.kind === "hygrometer"}
        class:sensor--flip={c[0] > hostW - 140}
        class:is-selected={s.id === selectedSensor}
        style:left="{c[0]}px"
        style:top="{c[1]}px"
        data-testid="sensor-marker"
        data-sensor={s.id}
      >
        <span class="pin"></span>
        <span class="chip"><span class="swatch" style:background="var(--series-{seriesColor(i)})"></span><span class="id">{s.id}</span> {sensorText.get(s.id) ?? "–"}</span>
      </div>
    {/each}
  </div>
  {#if selBox && !overlay.nodes && !overlay.anchors?.closed}
    <div
      class="sel-box"
      data-testid="sel-box"
      style:left="{selBox.left}px"
      style:top="{selBox.top}px"
      style:width="{selBox.w}px"
      style:height="{selBox.h}px"
      style:transform="rotate({selBox.deg}deg)"
      class:is-size-locked={selLock?.size}
    >
      {#if !selLock?.size}
        <i class="h tl"></i><i class="h tr"></i><i class="h bl"></i><i class="h br"></i>
        <i class="h t"></i><i class="h b"></i><i class="h l"></i><i class="h r"></i>
      {/if}
      {#if !selLock?.rotation}
        <i class="rot-stem"></i><i class="h rot" data-testid="rotate-handle" title={t("rotate.handle")}></i>
      {/if}
    </div>
  {/if}
  {#if overlay.pivot && selBox && !overlay.nodes && !overlay.anchors?.closed}
    <i class="ed-pivot" data-testid="pivot" title={t("rotate.pivot")} style:left="{overlay.pivot[0]}px" style:top="{overlay.pivot[1]}px"></i>
  {/if}
  {#each lockMarks as m (m.id)}
    <span class="ed-lockmark" data-testid="lock-mark" data-shape={m.id} role="img" aria-label={t("lock.badge")} style:left="{m.at[0]}px" style:top="{m.at[1]}px"><Icon name="lock" /></span>
  {/each}
  {#if overlay.angle}
    <span class="ed-dim ed-angle" data-testid="angle-chip" style:left="{overlay.angle.at[0]}px" style:top="{overlay.angle.at[1]}px">
      {formatNumber(overlay.angle.deg, locale, 1)}°
    </span>
  {/if}
  {#if overlay.spline?.radius}
    <span class="ed-dim" data-testid="arc-radius" style:left="{overlay.spline.radius.at[0]}px" style:top="{overlay.spline.radius.at[1]}px">
      {t("arc.radius")} {dimText(overlay.spline.radius.r)} mm
    </span>
  {/if}
  {#if overlay.dims}
    <span class="ed-dim" data-testid="dims" style:left="{overlay.dims.at[0]}px" style:top="{overlay.dims.at[1]}px">
      {dimText(overlay.dims.w)} × {dimText(overlay.dims.h)} mm
    </span>
  {/if}
  {#if overlay.offset}
    <span class="ed-dim" data-testid="offset" style:left="{overlay.offset.at[0]}px" style:top="{overlay.offset.at[1]}px">
      Δx {dimText(overlay.offset.dx)} · Δy {dimText(overlay.offset.dy)} mm
    </span>
  {/if}
  {#if anchorMenu && overlay.anchors}
    {@const m = anchorMenu}
    <!-- Kontextmenü eines Ankers (Task_82) -->
    <div class="menu ed-anchor-menu" role="menu" tabindex="-1" data-testid="anchor-menu" style:left="{m.x}px" style:top="{m.y}px" onpointerdown={(e) => e.stopPropagation()} onkeydown={(e) => e.key === "Escape" && (anchorMenu = null)}>
      <button type="button" class="menu-item" role="menuitem" data-testid="anchor-delete" onclick={() => { controller.deleteAnchor(m.i); anchorMenu = null; }}>
        <Icon name="trash" />{t("anchor.delete")}<span class="kbd">{t("anchor.deleteKey")}</span>
      </button>
    </div>
  {/if}
</div>
