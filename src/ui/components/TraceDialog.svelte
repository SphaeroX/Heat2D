<script lang="ts">
// Umrisse erkennen (Task_45, erweitert in Task_46): Verfahren Schwelle | Pinsel | Nachfahren, Vorschau als
// Arbeitsfläche (TracePreview: Zoom, Rahmen, Pinselstriche, Anker), Auswahl per Klick und Teileliste, Löcher füllen,
// Knotenobergrenze, Boden waagerecht, Rückgängig im Dialog. Rechnen in Stufen mit getrennten $effects:
// Bild (prep) → Teile (tp) → Ergebnis (result). „Weiter“ übergibt nur die gewählten Teile an den Import-Dialog
// (Task_44, Material, Lage, eine Undo-Stufe). Gestaltung: docs/design.md „Umrisse erkennen“ und
// „Konturauswahl und Nachfahren“, nur Tokens. Task_78: Verfahren KI (EdgeTAM im Worker, Modell beim ersten Gebrauch
// nach Hinweis geladen), Maske → Randverfeinerung; Pinsel mit Schalter „Rand verfeinern“, Räder als Kreise.
// Task_80: Regler „Glätte“ (statt Detailgrad) – alle Verfahren laufen durch die Konturglättung (`smooth: true`).

import { untrack } from "svelte";
import { brushField, DEFAULT_BRUSH, prepareBrush } from "../../core/trace/brush";
import type { Part } from "../../core/trace/geom";
import {
  LiveWire,
  prepareWire,
  SNAP_RADIUS,
  snapAnchor,
  type WirePrep,
  wireRing,
} from "../../core/trace/livewire";
import { maskField, type ObjectMask } from "../../core/trace/mask";
import type { ObjectPrep } from "../../core/trace/object";
import type { SamPrompt } from "../../core/trace/sam";
import { interiorPoint } from "../../core/trace/select";
import {
  DEFAULT_TRACE,
  type Frame,
  type PreparedTrace,
  partsOf,
  prepareTrace,
  type RgbaImage,
  resolveSelection,
  type TraceChannel,
  type TraceParts,
  type TraceResult,
  traceParts,
  traceResult,
  type UV,
} from "../../core/trace/trace";
import {
  type AnchorRef,
  clickPick,
  History,
  invertPicks,
  largestPick,
  moveAnchor,
  photoHint,
} from "../editor/trace-tools";
import { formatInteger, formatNumber } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";
import Switch from "./Switch.svelte";
import TracePreview, { type PreviewTool } from "./TracePreview.svelte";

let {
  t,
  locale,
  image,
  name,
  onNext,
  onClose,
}: {
  t: Translate;
  locale: Locale;
  image: RgbaImage;
  name: string;
  onNext: (result: TraceResult, hideImage: boolean) => void;
  onClose: () => void;
} = $props();

type Mode = "threshold" | "brush" | "path" | "ai";
/** KI-Klick in Bildanteilen: 1 = Objekt, 0 = Hintergrund */
type Seed = { p: UV; label: 0 | 1 };
/** Marken des Dialogs (Rückgängig im Dialog); alle Punkte in Bildanteilen */
interface Marks {
  frame: Frame | null;
  select: readonly UV[];
  holes: readonly UV[];
  strokes: readonly (readonly UV[])[];
  path: readonly (readonly UV[])[];
  open: readonly UV[];
  seeds: readonly Seed[];
}
const EMPTY: Marks = { frame: null, select: [], holes: [], strokes: [], path: [], open: [], seeds: [] };

let mode = $state<Mode>("threshold");
let tool = $state<PreviewTool>("select");
let history = new History<Marks>(EMPTY);
let marks = $state.raw<Marks>(EMPTY);
let canUndo = $state(false);
let canRedo = $state(false);
function commit(m: Marks) {
  marks = history.push(m);
  canUndo = history.canUndo;
  canRedo = history.canRedo;
}
function undo() {
  marks = history.undo();
  canUndo = history.canUndo;
  canRedo = history.canRedo;
}
function redo() {
  marks = history.redo();
  canUndo = history.canUndo;
  canRedo = history.canRedo;
}

// Schwelle (Task_45)
let channel = $state<TraceChannel>("luma");
let color = $state("#ffffff");
let auto = $state(true);
let threshold = $state(0.5);
let invert = $state(false);
let blur = $state(DEFAULT_TRACE.blur);
// Pinsel: Radius in Bildpixeln (Standard ≈ 1 % der längeren Seite), Strich während des Malens
const defaultRadius = () => Math.max(3, Math.round(Math.max(image.width, image.height) / 100));
let brushRadius = $state(defaultRadius());
const brushMax = $derived(Math.max(8, Math.round(Math.max(image.width, image.height) / 10)));
let objBlur = $state(DEFAULT_BRUSH.blur);
let tolerate = $state(false);
let painting = $state.raw<UV[]>([]);
// Task_78: Randverfeinerung (Pinsel, Standard aus) und Räder als Kreise (Pinsel, KI)
let brushRefine = $state(false);
let wheels = $state(false);
// KI: Modellzustand und letzte Maske
type AiState =
  | { kind: "idle" }
  | { kind: "notice" }
  | { kind: "loading"; pct: number }
  | { kind: "running" }
  | { kind: "error"; message: string };
let ai = $state<AiState>({ kind: "idle" });
/** Nutzer hat dem Laden zugestimmt bzw. Modell liegt schon im Cache */
let aiAllowed = $state(false);
let aiMask = $state.raw<ObjectMask | null>(null);
// Nachfahren
let snap = $state(true);
// gemeinsam
/** Glätte (Task_80): Toleranz der Konturglättung 0,25 … 8 Arbeitspixel logarithmisch, Regler 0 … 100 (Standard 4 px) */
let detailPos = $state(80);
let minAreaPct = $state(DEFAULT_TRACE.minArea * 100);
let fillByMode = $state<Record<Mode, boolean>>({ threshold: false, brush: false, path: false, ai: true });
let maxNodesText = $state("");
let level = $state(false);
let hideImage = $state(false);
let opaque = $state(false);

const fillHoles = $derived(fillByMode[mode]);
/** KI: ein Objekt (größtes Teil), sonst alle Teile */
const keep = $derived(mode === "ai" ? ("largest" as const) : ("all" as const));
const detail = $derived(0.25 * 32 ** (detailPos / 100));
const maxNodes = $derived.by(() => {
  const n = Number.parseInt(maxNodesText, 10);
  return Number.isFinite(n) && n >= 8 ? Math.min(2048, n) : null;
});
const rgb = $derived(
  [1, 3, 5].map((k) => Number.parseInt(color.slice(k, k + 2), 16)) as [number, number, number],
);

// Stufe 1: Bild (teuer; nur bei Verfahren, Rahmen, Kanal, Farbe, Invertieren oder Glättung neu)
type Prep =
  | { mode: "threshold"; p: PreparedTrace }
  | { mode: "brush"; p: ObjectPrep }
  | { mode: "ai"; p: ObjectPrep }
  | { mode: "path"; p: WirePrep };
let prep = $state.raw<Prep | null>(null);
$effect(() => {
  const m = mode;
  const frame = marks.frame;
  const o = { channel, color: rgb, invert, blur, maxSide: 1024, frame };
  const ob = { blur: objBlur, maxSide: 1024, refine: m === "ai" || brushRefine };
  const timer = setTimeout(() => {
    if (m === "threshold") prep = { mode: m, p: prepareTrace(image, o) };
    else if (m === "brush" || m === "ai") prep = { mode: m, p: prepareBrush(image, ob) };
    else prep = { mode: m, p: prepareWire(image, { frame }) };
  }, 60);
  return () => clearTimeout(timer);
});

// Stufe 2: Teile (Feld, Konturen, Hierarchie)
let tp = $state.raw<TraceParts | null>(null);
let ms = $state(0);
$effect(() => {
  const pr = prep;
  if (!pr) return;
  const minArea = minAreaPct / 100;
  const th = auto ? ("otsu" as const) : threshold;
  const brush = {
    strokes: marks.strokes,
    radius: brushRadius,
    tolerateLightness: tolerate,
    refine: brushRefine,
    wheels: brushRefine && wheels,
  };
  const path = marks.path;
  const sn = snap;
  const mask = aiMask;
  const wh = wheels;
  const timer = setTimeout(() => {
    const t0 = performance.now();
    if (pr.mode === "threshold") {
      tp = traceParts(pr.p, { threshold: th, minArea });
      if (auto) threshold = tp.threshold;
    } else if (pr.mode === "brush") {
      tp = traceParts(brushField(pr.p, brush), { threshold: 0.5, minArea });
    } else if (pr.mode === "ai") {
      tp = mask
        ? traceParts(maskField(pr.p, mask, { wheels: wh, tolerateLightness: tolerate }), {
            threshold: 0.5,
            minArea,
          })
        : null;
    } else {
      const polys = path.map((z) => wireRing(pr.p, z, sn)).filter((c) => c.length >= 6);
      tp = { prep: pr.p, parts: partsOf(polys, 0), threshold: 0.5 };
    }
    ms = performance.now() - t0;
  }, 60);
  return () => clearTimeout(timer);
});

// KI (Task_78): Modell im Cache? Sonst erst Größenhinweis; danach Maske je Klick-/Rahmenstand (Worker)
let aiSize = $state(0);
$effect(() => {
  if (mode !== "ai" || aiAllowed) return;
  let alive = true;
  void (async () => {
    const [{ sharedSamClient }, store] = await Promise.all([
      import("../sam/client"),
      import("../sam/model-store"),
    ]);
    aiSize = store.modelSize(store.EDGETAM_FILES);
    const cached =
      sharedSamClient().loaded ||
      (await store.modelCached(store.EDGETAM_FILES, store.browserDeps()).catch(() => false));
    if (!alive) return;
    if (cached) aiAllowed = true;
    else ai = { kind: "notice" };
  })();
  return () => {
    alive = false;
  };
});
const aiPrompt = $derived.by<SamPrompt>(() => {
  const points = marks.seeds.map((q) => ({
    x: q.p[0] * image.width,
    y: q.p[1] * image.height,
    label: q.label,
  }));
  const f = marks.frame;
  // ohne Klick und Rahmen: Klick in die Bildmitte (Vorversuch: ganzes Bild als Rahmen greift daneben)
  if (points.length === 0 && !f) points.push({ x: image.width / 2, y: image.height / 2, label: 1 as const });
  return {
    points,
    ...(f
      ? {
          box: [f[0] * image.width, f[1] * image.height, f[2] * image.width, f[3] * image.height] as [
            number,
            number,
            number,
            number,
          ],
        }
      : {}),
  };
});
$effect(() => {
  if (mode !== "ai" || !aiAllowed) return;
  const prompt = aiPrompt;
  let alive = true;
  const timer = setTimeout(async () => {
    try {
      const { sharedSamClient } = await import("../sam/client");
      const c = sharedSamClient();
      if (!c.loaded) ai = { kind: "loading", pct: 0 };
      const m = await c.segment(image, prompt, (l, t) => {
        if (alive) ai = { kind: "loading", pct: t > 0 ? (100 * l) / t : 0 };
      });
      if (!alive) return;
      aiMask = m;
      ai = { kind: "idle" };
    } catch (e) {
      if (alive) ai = { kind: "error", message: e instanceof Error ? e.message : String(e) };
    }
  }, 80);
  untrack(() => {
    if (ai.kind !== "loading") ai = { kind: "running" };
  });
  return () => {
    alive = false;
    clearTimeout(timer);
  };
});

// Stufe 3: Ergebnis (Auswahl, Löcher, Detail, Knotenziel, Boden) – billig, ohne Verzögerung
const selection = $derived({
  select: marks.select,
  holes: marks.holes,
  keep,
  fillHoles,
  maxNodes,
  levelGround: level,
});
const result = $derived.by<TraceResult | null>(() => {
  const p = tp;
  if (!p) return null;
  return traceResult(p, { ...selection, smooth: true, detail: Math.max(mode === "path" ? 1 : 0, detail) });
});
const resolved = $derived(
  tp ? resolveSelection(tp, selection) : { parts: [], filled: new Set<string>(), unmatched: 0 },
);
const chosen = $derived(new Set(resolved.parts));
const hint = $derived(mode === "threshold" && tp !== null && photoHint(tp));

// Teileliste: die zwölf größten Teile
const partList = $derived.by(() => {
  const p = tp;
  if (!p) return [];
  const total = p.prep.w * p.prep.h;
  return p.parts
    .map((part: Part, k) => ({ k, area: part.outer.area, holes: part.holes.length }))
    .sort((a, b) => b.area - a.area)
    .slice(0, 12)
    .map((e) => ({ ...e, pct: (100 * e.area) / total }));
});

function togglePart(k: number) {
  const p = tp;
  if (!p) return;
  const part = p.parts[k] as Part;
  if (chosen.has(k)) {
    // abwählen: ohne eigene Punkte erst die Standardauswahl als Punkte festhalten
    const base =
      marks.select.length > 0
        ? marks.select
        : resolved.parts.map((j) => interiorPoint(p, p.parts[j] as Part));
    const select = base.filter((q) => !(resolveSelection(p, { ...selection, select: [q] }).parts[0] === k));
    commit({ ...marks, select });
  } else
    commit({ ...marks, select: [...(marks.select.length > 0 ? marks.select : []), interiorPoint(p, part)] });
}

// Bild als Canvas für die Vorschau
let bitmap = $state.raw<HTMLCanvasElement | null>(null);
$effect(() => {
  const c = document.createElement("canvas");
  c.width = image.width;
  c.height = image.height;
  const ctx = c.getContext("2d");
  if (!ctx) return;
  ctx.putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
  bitmap = c;
});

// Nachfahren: Wege des offenen Zugs (zwischen den Ankern) und live zum Zeiger (Ausbreitung in Zeitscheiben)
const wire = $derived(prep?.mode === "path" ? prep.p : null);
function anchorIndex(w: WirePrep, a: UV): number {
  const x = (a[0] * w.imageWidth - w.ox) / w.sx;
  const y = (a[1] * w.imageHeight - w.oy) / w.sy;
  const [sx, sy] = snap ? snapAnchor(w.grad, w.w, w.h, x, y, SNAP_RADIUS / Math.min(w.sx, w.sy)) : [x, y];
  return (
    Math.min(w.h - 1, Math.max(0, Math.floor(sy))) * w.w + Math.min(w.w - 1, Math.max(0, Math.floor(sx)))
  );
}
const toImage = (w: WirePrep, p: number): [number, number] => [
  w.ox + ((p % w.w) + 0.5) * w.sx,
  w.oy + (Math.floor(p / w.w) + 0.5) * w.sy,
];
const openPath = $derived.by<[number, number][]>(() => {
  const w = wire;
  const a = marks.open;
  if (!w || a.length === 0) return [];
  if (!snap) return a.map((p) => [p[0] * image.width, p[1] * image.height]);
  const idx = a.map((p) => anchorIndex(w, p));
  const out: [number, number][] = [toImage(w, idx[0] as number)];
  for (let k = 1; k < idx.length; k++)
    for (const p of new LiveWire(w.cost, w.w, w.h, idx[k - 1] as number).pathTo(idx[k] as number).slice(1))
      out.push(toImage(w, p));
  return out;
});
let hover = $state<UV | null>(null);
let tail = $state.raw<[number, number][]>([]);
let lw: LiveWire | null = null;
$effect(() => {
  const w = wire;
  const a = marks.open;
  lw =
    w && a.length > 0 && snap ? new LiveWire(w.cost, w.w, w.h, anchorIndex(w, a[a.length - 1] as UV)) : null;
  tail = [];
});
$effect(() => {
  const w = wire;
  const h = hover;
  const a = marks.open;
  if (!w || !h || a.length === 0 || tool !== "anchor") {
    tail = [];
    return;
  }
  if (!snap) {
    const last = a[a.length - 1] as UV;
    tail = [
      [last[0] * image.width, last[1] * image.height],
      [h[0] * image.width, h[1] * image.height],
    ];
    return;
  }
  const target = anchorIndex(w, h);
  let raf = 0;
  const step = () => {
    const map = lw;
    if (!map) return;
    const t0 = performance.now();
    while (!map.settled(target) && performance.now() - t0 < 8) if (map.expand(2048)) break;
    if (map.settled(target)) tail = map.pathTo(target).map((p) => toImage(w, p));
    else raf = requestAnimationFrame(step);
  };
  step();
  return () => cancelAnimationFrame(raf);
});
const live = $derived([...openPath, ...tail.slice(1)]);

function closeOpen() {
  if (marks.open.length >= 3) commit({ ...marks, path: [...marks.path, marks.open], open: [] });
}

let preview = $state<ReturnType<typeof TracePreview> | null>(null);
// Tastenkürzel des Dialogs brauchen den Fokus im Dialog (Knöpfe verschwinden beim Verfahrenswechsel, die Vorschau
// ist kein Eingabeelement): beim Öffnen und bei jedem Druck auf die Vorschau den Dialog fokussieren
let dialogEl = $state<HTMLDivElement | null>(null);
$effect(() => {
  dialogEl?.focus();
});
function keepFocus() {
  const a = document.activeElement;
  if (dialogEl && (!a || !dialogEl.contains(a) || a === document.body)) dialogEl.focus();
}

function sampleColor(p: UV) {
  const cx = Math.floor(p[0] * image.width);
  const cy = Math.floor(p[1] * image.height);
  const sum = [0, 0, 0];
  let n = 0;
  for (let j = cy - 2; j <= cy + 2; j++)
    for (let i = cx - 2; i <= cx + 2; i++) {
      if (i < 0 || j < 0 || i >= image.width || j >= image.height) continue;
      const q = 4 * (j * image.width + i);
      for (let c = 0; c < 3; c++) sum[c] = (sum[c] as number) + (image.data[q + c] as number);
      n++;
    }
  if (n === 0) return;
  color = `#${sum
    .map((s) =>
      Math.round(s / n)
        .toString(16)
        .padStart(2, "0"),
    )
    .join("")}`;
}

function onClick(p: UV, touch: boolean, scale: number) {
  if (p[0] < 0 || p[1] < 0 || p[0] > 1 || p[1] > 1) return;
  if (tool === "select" && tp) {
    const next = clickPick(tp, marks, p, (touch ? 12 : 6) / Math.max(1e-6, scale));
    if (next !== marks) commit({ ...marks, select: [...next.select], holes: [...next.holes] });
  } else if (tool === "pipette") sampleColor(p);
  else if (tool === "object" || tool === "background")
    commit({ ...marks, seeds: [...marks.seeds, { p, label: tool === "object" ? 1 : 0 }] });
  else if (tool === "anchor") {
    const first = marks.open[0];
    // Fangweite 8 (Touch 16) Bildschirmpixel um den ersten Anker
    const reach = (touch ? 16 : 8) / Math.max(1e-6, scale);
    if (
      first &&
      marks.open.length >= 3 &&
      Math.hypot((p[0] - first[0]) * image.width, (p[1] - first[1]) * image.height) <= reach
    )
      closeOpen();
    else commit({ ...marks, open: [...marks.open, p] });
  }
}

function setMode(m: Mode) {
  if (m === mode) return;
  queueMicrotask(keepFocus);
  mode = m;
  // Teile unterscheiden sich je Verfahren: alte Auswahlpunkte würden ins Leere zeigen
  if (marks.select.length > 0 || marks.holes.length > 0) commit({ ...marks, select: [], holes: [] });
  tool = m === "brush" ? "brush" : m === "path" ? "anchor" : m === "ai" ? "object" : "select";
}

// Anker nachträglich ziehen: während des Ziehens ohne Verlaufseintrag, Loslassen = ein Schritt
function onAnchor(ref: AnchorRef, p: UV, final: boolean) {
  const next = moveAnchor(marks.path, marks.open, ref, p);
  const m = { ...marks, path: next.path, open: next.open };
  if (final) commit(m);
  else marks = m;
}

function onStroke(points: UV[], final: boolean) {
  if (!final) {
    painting = points;
    return;
  }
  painting = [];
  if (points.length > 0) commit({ ...marks, strokes: [...marks.strokes, points] });
}

function resizeBrush(factor: number) {
  brushRadius = Math.min(brushMax, Math.max(1, Math.round(brushRadius * factor) || 1));
}

const modeOptions: Mode[] = ["threshold", "brush", "path", "ai"];
const tools = $derived<PreviewTool[]>([
  "select",
  ...(mode === "ai" ? (["object", "background"] as const) : []),
  ...(mode === "brush" ? (["brush"] as const) : (["frame"] as const)),
  ...(mode === "threshold" && channel === "color" ? (["pipette"] as const) : []),
  ...(mode === "path" ? (["anchor"] as const) : []),
]);
const toolIcon: Record<PreviewTool, "select" | "rect" | "pin" | "freehand" | "nodes" | "plus" | "minus"> = {
  select: "select",
  frame: "rect",
  pipette: "pin",
  brush: "freehand",
  anchor: "nodes",
  object: "plus",
  background: "minus",
};

const channelOptions = $derived([
  { value: "luma" as const, label: t("trace.channel.luma") },
  { value: "alpha" as const, label: t("trace.channel.alpha") },
  { value: "color" as const, label: t("trace.channel.color") },
]);

const ready = $derived(!!result && result.stats.parts > 0);

function onKey(e: KeyboardEvent) {
  const el = e.target as HTMLElement | null;
  const typing = el instanceof HTMLInputElement && (el.type === "text" || el.type === "number");
  if (e.key === "Escape") {
    e.preventDefault();
    if (marks.open.length > 0) commit({ ...marks, open: [] });
    else onClose();
    return;
  }
  if (typing) return;
  const ctrl = e.ctrlKey || e.metaKey;
  if (ctrl && (e.key === "z" || e.key === "Z")) {
    e.preventDefault();
    if (e.shiftKey) redo();
    else undo();
    return;
  }
  if (ctrl && (e.key === "y" || e.key === "Y")) {
    e.preventDefault();
    redo();
    return;
  }
  if (ctrl || e.altKey) return;
  if (e.key === "Enter") {
    if (el instanceof HTMLButtonElement) return;
    e.preventDefault();
    if (marks.open.length >= 3) closeOpen();
    else if (ready && result) onNext(result, hideImage);
    return;
  }
  if (e.key === "Backspace" && marks.open.length > 0) {
    e.preventDefault();
    commit({ ...marks, open: marks.open.slice(0, -1) });
    return;
  }
  if (e.key === "Backspace" && mode === "ai" && marks.seeds.length > 0) {
    e.preventDefault();
    commit({ ...marks, seeds: marks.seeds.slice(0, -1) });
    return;
  }
  if (e.key === "Backspace" && mode === "brush" && marks.strokes.length > 0) {
    e.preventDefault();
    commit({ ...marks, strokes: marks.strokes.slice(0, -1) });
    return;
  }
  if (mode === "brush" && (e.key === "[" || e.key === "]")) {
    e.preventDefault();
    resizeBrush(e.key === "]" ? 1.25 : 0.8);
    return;
  }
  const key = e.key.toLowerCase();
  const byKey: Record<string, PreviewTool> = {
    v: "select",
    r: "frame",
    p: "pipette",
    b: "brush",
    n: "anchor",
    o: "object",
    h: "background",
  };
  const k = byKey[key];
  if (k && tools.includes(k)) {
    e.preventDefault();
    tool = k;
  } else if (key === "i") opaque = !opaque;
  else if (key === "0") preview?.fit();
  else if (key === "+" || key === "=") preview?.zoom(1.25);
  else if (key === "-") preview?.zoom(0.8);
}
</script>

<!-- svelte-ignore a11y_no_static_element_interactions -->
<div class="ed-scrim" onkeydown={onKey} onpointerdown={(e) => e.target === e.currentTarget && onClose()}>
  <div class="dialog dialog--import dialog--trace" role="dialog" aria-modal="true" aria-label={t("trace.title")} data-testid="trace-dialog" tabindex="-1" bind:this={dialogEl}>
    <div class="dialog-head">
      {t("trace.title")}
      <button class="icon-btn" type="button" aria-label={t("console.close")} data-testid="trace-close" onclick={onClose}>
        <Icon name="close" />
      </button>
    </div>
    <div class="dialog-body">
      <div class="ed-trace-work">
        <div class="ed-trace-toolbar" role="toolbar" aria-label={t("trace.tools")}>
          {#each tools as k (k)}
            <button class="icon-btn" type="button" aria-pressed={tool === k} title={t(k === "object" ? "trace.tool.object.ai" : `trace.tool.${k}`)} aria-label={t(k === "object" ? "trace.tool.object.ai" : `trace.tool.${k}`)} data-testid={`trace-tool-${k}`} onclick={() => (tool = k)}>
              <Icon name={toolIcon[k]} />
            </button>
          {/each}
          {#if marks.frame}
            <button class="icon-btn" type="button" title={t("trace.frameClear")} aria-label={t("trace.frameClear")} data-testid="trace-frame-clear" onclick={() => commit({ ...marks, frame: null })}>
              <Icon name="trash" />
            </button>
          {/if}
          <span class="ed-trace-toolbar-gap"></span>
          <button class="icon-btn" type="button" aria-pressed={opaque} title={t("trace.opaque")} aria-label={t("trace.opaque")} onclick={() => (opaque = !opaque)}><Icon name="eye" /></button>
          <button class="icon-btn" type="button" title={t("trace.zoomOut")} aria-label={t("trace.zoomOut")} onclick={() => preview?.zoom(0.8)}><Icon name="minus" /></button>
          <button class="icon-btn" type="button" title={t("trace.zoomIn")} aria-label={t("trace.zoomIn")} onclick={() => preview?.zoom(1.25)}><Icon name="plus" /></button>
          <button class="icon-btn" type="button" title={t("trace.fit")} aria-label={t("trace.fit")} onclick={() => preview?.fit()}><Icon name="fit" /></button>
          <button class="icon-btn" type="button" disabled={!canUndo} title={t("trace.undo")} aria-label={t("trace.undo")} data-testid="trace-undo" onclick={undo}><Icon name="undo" /></button>
          <button class="icon-btn" type="button" disabled={!canRedo} title={t("trace.redo")} aria-label={t("trace.redo")} data-testid="trace-redo" onclick={redo}><Icon name="redo" /></button>
        </div>
        <div class="ed-trace-stage" onpointerdown={() => dialogEl?.focus()}>
          <TracePreview
            bind:this={preview}
            {bitmap}
            width={image.width}
            height={image.height}
            {tool}
            {tp}
            {result}
            {chosen}
            filled={resolved.filled}
            frame={marks.frame}
            select={marks.select}
            holes={marks.holes}
            strokes={mode === "brush" ? (painting.length > 0 ? [...marks.strokes, painting] : marks.strokes) : []}
            {brushRadius}
            closed={mode === "path" ? marks.path : []}
            open={mode === "path" ? marks.open : []}
            live={mode === "path" ? live : []}
            seeds={mode === "ai" ? marks.seeds : []}
            {opaque}
            label={t("import.preview")}
            {onClick}
            onHover={(p) => (hover = p)}
            onDouble={() => tool === "anchor" && closeOpen()}
            onFrame={(f, final) => {
              if (final) commit({ ...marks, frame: f });
              else marks = { ...marks, frame: f };
            }}
            {onStroke}
            {onAnchor}
          />
        </div>
        {#if mode === "ai" && ai.kind !== "idle"}
          <div class="ed-trace-ai" role="status" data-testid="trace-ai-status">
            {#if ai.kind === "notice"}
              <p class="help">{t("trace.ai.notice", { mb: formatNumber(aiSize / 1e6, locale, 1) })}</p>
              <button class="btn btn--primary" type="button" data-testid="trace-ai-load" onclick={() => (aiAllowed = true)}>{t("trace.ai.load")}</button>
            {:else if ai.kind === "loading"}
              <p class="help">{t("trace.ai.loading", { p: formatInteger(Math.round(ai.pct), locale) })}</p>
              <progress class="ed-trace-progress" max="100" value={ai.pct}></progress>
            {:else if ai.kind === "running"}
              <p class="help">{t("trace.ai.running")}</p>
            {:else}
              <p class="help ed-import-warn" role="alert" data-testid="trace-ai-error">{t("trace.ai.error", { msg: ai.message })}</p>
            {/if}
          </div>
        {/if}
        <span class="ed-import-source" title={name}>{name} · {formatInteger(image.width, locale)} × {formatInteger(image.height, locale)} px</span>
        {#if result}
          <div class="ed-import-stats" data-testid="trace-stats">
            <span data-testid="trace-selected">{t("trace.selected", { n: formatInteger(result.selected, locale), m: formatInteger(result.detected, locale) })}</span>
            <span data-testid="trace-parts">{t("import.stats.parts", { n: formatInteger(result.stats.parts, locale) })}</span>
            <span data-testid="trace-holes">{t("import.stats.holes", { n: formatInteger(result.stats.holes, locale) })}</span>
            <span data-testid="trace-nodes">{t("import.stats.nodes", { n: formatInteger(result.stats.nodes, locale) })}</span>
            <span>{formatInteger(Math.round(ms), locale)} ms</span>
          </div>
          {#if hint}
            <p class="help ed-trace-hint" data-testid="trace-photo-hint">
              {t("trace.photoHint")}
              <button class="btn" type="button" data-testid="trace-photo-try" onclick={() => setMode("brush")}>{t("trace.photoHintBtn")}</button>
            </p>
          {/if}
          {#if result.unmatched > 0}
            <p class="help" data-testid="trace-unmatched">{t("trace.unmatched", { n: formatInteger(result.unmatched, locale) })}</p>
          {/if}
          {#if result.warnings.includes("maxNodes")}
            <p class="help ed-import-warn" role="alert">{t("trace.maxNodesWarn")}</p>
          {/if}
          {#if result.angle !== 0}
            <p class="help" data-testid="trace-angle">{t("trace.levelAngle", { a: formatNumber(result.angle, locale, 1) })}</p>
          {/if}
          {#if result.stats.parts === 0 && mode !== "ai"}
            <p class="help ed-import-warn" role="alert" data-testid="trace-empty">{t(mode === "path" ? "trace.pathEmpty" : mode === "brush" ? "trace.brushEmpty" : "trace.empty")}</p>
          {/if}
        {/if}
      </div>
      <div class="ed-import-settings">
        <div class="segmented" role="group" aria-label={t("trace.mode")} data-testid="trace-mode">
          {#each modeOptions as m (m)}
            <button type="button" aria-pressed={mode === m} data-testid={`trace-mode-${m}`} onclick={() => setMode(m)}>{t(`trace.mode.${m}`)}</button>
          {/each}
        </div>
        {#if mode === "threshold"}
          <div class="field-row">
            <span class="label">{t("trace.channel")}</span>
            <Select bind:value={channel} options={channelOptions} label={t("trace.channel")} testid="trace-channel" />
          </div>
          {#if channel === "color"}
            <div class="field-row">
              <span class="label">{t("trace.color")}</span>
              <input class="ed-trace-color" type="color" bind:value={color} aria-label={t("trace.color")} data-testid="trace-color" />
            </div>
          {/if}
          <div class="field-row">
            <span class="label">{t("trace.threshold")}</span>
            <div class="ed-trace-slider">
              <input class="ed-trace-range" type="range" min="0.01" max="0.99" step="0.01" value={threshold} disabled={auto} aria-label={t("trace.threshold")} data-testid="trace-threshold" oninput={(e) => (threshold = Number((e.currentTarget as HTMLInputElement).value))} />
              <span class="ed-trace-value">{formatNumber(threshold, locale, 2)}</span>
            </div>
          </div>
          <Switch checked={auto} testid="trace-auto" onchange={(v) => (auto = v)}>{t("trace.auto")}</Switch>
          <Switch checked={invert} testid="trace-invert" onchange={(v) => (invert = v)}>{t("trace.invert")}</Switch>
          <div class="field-row">
            <span class="label">{t("trace.blur")}</span>
            <div class="ed-trace-slider">
              <input class="ed-trace-range" type="range" min="0" max="4" step="0.1" value={blur} aria-label={t("trace.blur")} data-testid="trace-blur" oninput={(e) => (blur = Number((e.currentTarget as HTMLInputElement).value))} />
              <span class="ed-trace-value">{formatNumber(blur, locale, 1)} px</span>
            </div>
          </div>
        {:else if mode === "brush"}
          <div class="field-row">
            <span class="label" title={t("trace.brushSizeHelp")}>{t("trace.brushSize")}</span>
            <div class="ed-trace-slider">
              <input class="ed-trace-range" type="range" min="1" max={brushMax} step="1" value={brushRadius} aria-label={t("trace.brushSize")} data-testid="trace-brush-size" oninput={(e) => (brushRadius = Number((e.currentTarget as HTMLInputElement).value))} />
              <span class="ed-trace-value">{formatInteger(brushRadius, locale)} px</span>
            </div>
          </div>
          <div class="field-row">
            <span class="label">{t("trace.blur")}</span>
            <div class="ed-trace-slider">
              <input class="ed-trace-range" type="range" min="0" max="4" step="0.1" value={objBlur} aria-label={t("trace.blur")} data-testid="trace-obj-blur" oninput={(e) => (objBlur = Number((e.currentTarget as HTMLInputElement).value))} />
              <span class="ed-trace-value">{formatNumber(objBlur, locale, 1)} px</span>
            </div>
          </div>
          <Switch checked={tolerate} testid="trace-tolerate" onchange={(v) => (tolerate = v)}>{t("trace.tolerate")}</Switch>
          <Switch checked={brushRefine} testid="trace-refine" onchange={(v) => (brushRefine = v)}>{t("trace.refine")}</Switch>
          {#if brushRefine}
            <Switch checked={wheels} testid="trace-wheels" onchange={(v) => (wheels = v)}>{t("trace.wheels")}</Switch>
          {/if}
        {:else if mode === "ai"}
          <Switch checked={wheels} testid="trace-wheels" onchange={(v) => (wheels = v)}>{t("trace.wheels")}</Switch>
          <Switch checked={tolerate} testid="trace-tolerate" onchange={(v) => (tolerate = v)}>{t("trace.tolerate")}</Switch>
        {:else}
          <Switch checked={snap} testid="trace-snap" onchange={(v) => (snap = v)}>{t("trace.snap")}</Switch>
        {/if}
        <Switch checked={fillHoles} testid="trace-fill-holes" onchange={(v) => (fillByMode = { ...fillByMode, [mode]: v })}>{t("trace.fillHoles")}</Switch>
        <div class="field-row">
          <span class="label" title={t("trace.detailHelp")}>{t("trace.detail")}</span>
          <div class="ed-trace-slider">
            <input class="ed-trace-range" type="range" min="0" max="100" step="1" value={detailPos} aria-label={t("trace.detail")} data-testid="trace-detail" oninput={(e) => (detailPos = Number((e.currentTarget as HTMLInputElement).value))} />
            <span class="ed-trace-value">{formatNumber(detail, locale, 2)} px</span>
          </div>
        </div>
        {#if mode !== "path"}
          <div class="field-row">
            <span class="label">{t("trace.minArea")}</span>
            <div class="ed-trace-slider">
              <input class="ed-trace-range" type="range" min="0" max="5" step="0.05" value={minAreaPct} aria-label={t("trace.minArea")} data-testid="trace-min-area" oninput={(e) => (minAreaPct = Number((e.currentTarget as HTMLInputElement).value))} />
              <span class="ed-trace-value">{formatNumber(minAreaPct, locale, 2)} %</span>
            </div>
          </div>
        {/if}
        <div class="field-row">
          <span class="label" title={t("trace.maxNodesHelp")}>{t("trace.maxNodes")}</span>
          <div class="input-wrap ed-trace-nodes">
            <input class="input input--num" type="number" min="8" max="2048" step="1" inputmode="numeric" bind:value={maxNodesText} aria-label={t("trace.maxNodes")} data-testid="trace-max-nodes" />
          </div>
        </div>
        <Switch checked={level} testid="trace-level" onchange={(v) => (level = v)}>{t("trace.level")}</Switch>
        <Switch checked={hideImage} testid="trace-hide-image" onchange={(v) => (hideImage = v)}>{t("trace.hideImage")}</Switch>
        {#if partList.length > 1}
          <fieldset class="ed-trace-parts" data-testid="trace-part-list">
            <legend class="label">{t("trace.parts")}</legend>
            <div class="ed-trace-parts-actions">
              <button class="btn" type="button" data-testid="trace-select-all" onclick={() => commit({ ...marks, select: [], holes: [] })}>{t("trace.all")}</button>
              <button class="btn" type="button" data-testid="trace-select-largest" onclick={() => tp && commit({ ...marks, ...largestPick(tp) })}>{t("trace.largest")}</button>
              <button class="btn" type="button" data-testid="trace-select-invert" onclick={() => tp && commit({ ...marks, ...invertPicks(tp, marks, { keep, fillHoles }) })}>{t("trace.invertSel")}</button>
            </div>
            {#each partList as e, i (e.k)}
              <label class="ed-trace-part">
                <input type="checkbox" checked={chosen.has(e.k)} data-testid={`trace-part-${i}`} onchange={() => togglePart(e.k)} />
                {t("trace.part", { n: formatInteger(i + 1, locale), p: formatNumber(e.pct, locale, 1), h: formatInteger(e.holes, locale) })}
              </label>
            {/each}
          </fieldset>
        {/if}
        <p class="help">{t(mode === "brush" ? "trace.help.brush" : mode === "path" ? "trace.help.path" : mode === "ai" ? "trace.help.ai" : "trace.help")}</p>
        {#if mode !== "path"}<p class="help">{t("trace.help.select")}</p>{/if}
      </div>
    </div>
    <div class="dialog-foot">
      <button class="btn" type="button" onclick={onClose}>{t("xform.cancel")}</button>
      <button class="btn btn--primary" type="button" disabled={!ready} data-testid="trace-next" onclick={() => result && onNext(result, hideImage)}>
        {t("trace.next")}
      </button>
    </div>
  </div>
</div>
