<script lang="ts">
import type { AdapterSummary } from "../../sim/gpu/detect";
import type { StepPlan } from "../../sim/solver";
import type { GpuState } from "../gpu-state";
import { formatInteger, formatQuantity } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import type { FlowRuntimeStats, RadiationRuntimeStats } from "../sim-runtime";

let {
  t,
  locale,
  gpu,
  gridSize,
  gridNy = gridSize,
  stepsPerSecond,
  plan = null,
  dx = Number.NaN,
  realtimeFactor = Number.NaN,
  stepCount = 0,
  pointer = null,
  pointerT = "",
  pointerExtra = [],
  pointerMaterial = "",
  cpu = null,
  cpuMaxGrid = 0,
  flow = null,
  radiation = null,
  sun = null,
  mcp = false,
}: {
  t: Translate;
  locale: Locale;
  gpu: GpuState;
  gridSize: number;
  /** Zellen in y (Standard: quadratisches Gitter) */
  gridNy?: number;
  stepsPerSecond: number;
  plan?: StepPlan | null;
  /** Zellweite, m */
  dx?: number;
  realtimeFactor?: number;
  stepCount?: number;
  /** Weltposition des Zeigers, m (null = außerhalb des Felds) */
  pointer?: [number, number] | null;
  /** Temperatur unter dem Zeiger, formatiert mit Einheit („“ = unbekannt) */
  pointerT?: string;
  /** Feldleser (Task_33): Energiedichte, |u|, |q| am Zeiger */
  pointerExtra?: readonly { id: string; text: string }[];
  /** Material unter dem Zeiger (Task_25), „“ = unbekannt */
  pointerMaterial?: string;
  /** CPU-Modus (Task_12): ohne WebGPU als Ersatz bzw. manuell gewählt; null = GPU */
  cpu?: "fallback" | "forced" | null;
  /** größtes Gitter im CPU-Modus (Erklärung im Tooltip) */
  cpuMaxGrid?: number;
  /** Strömung der Szene (Task_13), null ohne Strömung */
  flow?: FlowRuntimeStats | null;
  /** Flächenstrahlung (Task_16), null ohne Strahlung */
  radiation?: RadiationRuntimeStats | null;
  /** Sonne (Task_17): Profilwinkel (rad), G₂D (W/m²), Deposition berechnet */
  sun?: { beta: number; irradiance: number; ready: boolean; electric?: number } | null;
  /** KI-Verbindung (MCP, Task_19) aktiv */
  mcp?: boolean;
} = $props();

const sunItem = $derived.by(() => {
  const s = sun;
  if (!s) return null;
  if (!s.ready) return t("status.sunComputing");
  if (!(s.irradiance > 0)) return t("status.sunNight");
  const base = t("status.sun", {
    beta: formatQuantity((s.beta * 180) / Math.PI, "°", locale, 1),
    g: formatQuantity(s.irradiance, "W/m²", locale, 0),
  });
  // Task_40: elektrische Leistung der Photovoltaik
  return s.electric && s.electric > 0
    ? `${base} · ${t("status.sunPv", { p: formatQuantity(s.electric, "W/m", locale, 1) })}`
    : base;
});

const radItem = $derived.by(() => {
  const r = radiation;
  if (!r) return null;
  if (r.error)
    return { cls: "badge--error", text: t("status.radiationError", { msg: r.error }), title: r.error };
  if (r.computing && !r.active) return { cls: "", text: t("status.radiationComputing"), title: "" };
  const ms = Number.isFinite(r.viewFactorMs) ? formatQuantity(r.viewFactorMs, "ms", locale, 0) : "–";
  const dt = Number.isFinite(r.frameDtLimit) ? formatQuantity(r.frameDtLimit, "s", locale, 1) : "∞";
  return {
    cls: "",
    text: t("status.radiation", { n: formatInteger(r.patches + r.exterior, locale), ms }),
    title: t("status.radiationTitle", {
      n: formatInteger(r.patches, locale),
      x: formatInteger(r.exterior, locale),
      dt,
    }),
  };
});

const flowItem = $derived.by(() => {
  if (!flow) return null;
  if (flow.unsupported)
    return { cls: "badge--warn", text: t("status.flowCpu"), title: t("flow.cpuUnsupported") };
  if (flow.error)
    return { cls: "badge--error", text: t("status.flowError", { msg: flow.error }), title: flow.error };
  if (flow.failed)
    return { cls: "badge--error", text: t("status.flowFailed"), title: t("status.flowFailed") };
  if (flow.frozen)
    return { cls: "badge--warn", text: t("status.flowFrozen"), title: t("time.convectionOffText") };
  const dtText = Number.isFinite(flow.dt)
    ? formatQuantity(flow.dt * 1000, "ms", locale, flow.dt < 0.001 ? 3 : 2)
    : "–";
  return {
    cls: "",
    text: t("status.flow", { dt: dtText, n: formatInteger(flow.substepsPerFrame, locale) }),
    title: t("status.flowTitle", { t: formatQuantity(flow.time, "s", locale, 2) }),
  };
});

const summary = $derived<AdapterSummary | null>(gpu.kind === "ok" ? gpu.summary : null);
const badge = $derived(
  cpu
    ? {
        cls: "badge--warn",
        text: cpu === "forced" ? t("status.cpuForced") : t("status.noGpu"),
      }
    : gpu.kind === "pending"
      ? { cls: "", text: t("status.gpuPending") }
      : summary
        ? {
            cls: summary.isFallback ? "badge--warn" : "badge--ok",
            text: summary.isFallback ? t("status.gpuSoftware") : t("status.gpu"),
          }
        : { cls: "badge--error", text: t("status.noGpu") },
);
const grid = $derived(`${formatInteger(gridSize, locale)} × ${formatInteger(gridNy, locale)}`);
const dt = $derived(
  plan ? formatQuantity(plan.dt, "s", locale, plan.dt < 0.01 ? 5 : plan.dt < 1 ? 3 : 1) : "–",
);
const scheme = $derived(
  plan
    ? plan.scheme === "rkl2"
      ? t("status.schemeRkl2", { s: plan.stages })
      : t("status.schemeExplicit")
    : "",
);
const sps = $derived(Number.isFinite(stepsPerSecond) ? formatInteger(stepsPerSecond, locale) : "–");
const rtf = $derived(Number.isFinite(realtimeFactor) ? `× ${formatInteger(realtimeFactor, locale)}` : "–");
const adapterName = $derived(
  summary ? [summary.vendor, summary.architecture, summary.description].filter(Boolean).join(" · ") : "",
);
</script>

<footer class="statusbar ed-status">
  <span class="item">
    <span
      class="badge status-badge {badge.cls}"
      data-testid="gpu-badge"
      title={cpu ? `${t("status.cpuTitle")} ${t("cpu.limit", { max: formatInteger(cpuMaxGrid, locale) })}` : undefined}
    ><span class="dot"></span>{badge.text}</span>
  </span>
  <span class="item">{t("status.grid", { n: grid })}</span>
  <span class="item">{t("status.dx", { v: formatQuantity(dx * 1000, "mm", locale, 2) })}</span>
  <span class="item" data-testid="time-step">{t("status.dt", { v: dt })}{#if scheme} · {scheme}{/if}</span>
  <span class="item" data-testid="steps-per-second">
    <span class="num">{t("status.stepsPerSecond", { v: sps })}</span>
  </span>
  <span class="item">{t("status.realtime", { v: rtf })}</span>
  <span class="item" data-testid="step-count">{t("status.steps", { v: formatInteger(stepCount, locale) })}</span>
  {#if sunItem}
    <span class="item" data-testid="sun-status">{sunItem}</span>
  {/if}
  {#if mcp}
    <span class="badge badge--ok" data-testid="mcp-badge" title={t("mcp.badgeTitle")}>{t("mcp.badge")}</span>
  {/if}
  {#if radItem}
    <span class="item" data-testid="radiation-status" title={radItem.title}>
      {#if radItem.cls}<span class="badge status-badge {radItem.cls}"><span class="dot"></span>{radItem.text}</span>{:else}{radItem.text}{/if}
    </span>
  {/if}
  {#if flowItem}
    <span class="item" data-testid="flow-status" title={flowItem.title}>
      {#if flowItem.cls}<span class="badge status-badge {flowItem.cls}"><span class="dot"></span>{flowItem.text}</span>{:else}{flowItem.text}{/if}
    </span>
  {/if}
  <span class="spacer"></span>
  {#if pointer}
    <span class="item" data-testid="pointer">{t("status.pointer")}
      <span class="num">x {formatQuantity(pointer[0] * 1000, "mm", locale, 1)}</span>
      <span class="num">y {formatQuantity(pointer[1] * 1000, "mm", locale, 1)}</span>
      {#if pointerT}<span class="num" data-testid="pointer-temp">{t("status.pointerT", { v: pointerT })}</span>{/if}
      {#each pointerExtra as x (x.id)}<span class="num" data-testid="pointer-{x.id}">{x.text}</span>{/each}
      {#if pointerMaterial}<span data-testid="status-material" title={t("status.materialTitle")}>{pointerMaterial}</span>{/if}
    </span>
  {/if}
  {#if adapterName}<span class="item" data-testid="adapter">{adapterName}</span>{/if}
  <span class="item">{cpu ? t("status.precisionCpu") : t("status.precision")}</span>
</footer>

<style>
  .ed-status {
    grid-area: status;
  }
  .status-badge {
    height: 18px;
  }
</style>
