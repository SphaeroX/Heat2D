<script lang="ts">
import type { AdapterSummary } from "../../sim/gpu/detect";
import type { StepPlan } from "../../sim/solver";
import type { GpuState } from "../gpu-state";
import { formatInteger, formatQuantity } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";

let {
  t,
  locale,
  gpu,
  gridSize,
  gridNy = gridSize,
  stepsPerSecond,
  plan = null,
}: {
  t: Translate;
  locale: Locale;
  gpu: GpuState;
  gridSize: number;
  /** Zellen in y (Standard: quadratisches Gitter) */
  gridNy?: number;
  stepsPerSecond: number;
  plan?: StepPlan | null;
} = $props();

const summary = $derived<AdapterSummary | null>(gpu.kind === "ok" ? gpu.summary : null);
const badge = $derived(
  gpu.kind === "pending"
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
const adapterName = $derived(
  summary ? [summary.vendor, summary.architecture, summary.description].filter(Boolean).join(" · ") : "",
);
</script>

<footer class="statusbar ed-status">
  <span class="item">
    <span class="badge status-badge {badge.cls}" data-testid="gpu-badge"><span class="dot"></span>{badge.text}</span>
  </span>
  <span class="item">{t("status.grid", { n: grid })}</span>
  <span class="item" data-testid="time-step">{t("status.dt", { v: dt })}{#if scheme} · {scheme}{/if}</span>
  <span class="item" data-testid="steps-per-second">
    <span class="num">{t("status.stepsPerSecond", { v: sps })}</span>
  </span>
  <span class="spacer"></span>
  {#if adapterName}<span class="item" data-testid="adapter">{adapterName}</span>{/if}
  <span class="item">{t("status.precision")}</span>
</footer>

<style>
  .ed-status {
    grid-area: status;
  }
  .status-badge {
    height: 18px;
  }
</style>
