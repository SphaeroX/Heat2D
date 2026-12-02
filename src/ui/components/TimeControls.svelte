<script lang="ts">
// Zeitsteuerung (`.time`): Reset auf t = 0, Einzelschritt, Start/Pause, simulierte Zeit mit Zustand,
// Zeitraffer-Auswahl (Ziel-Echtzeitfaktor) und – in Strömungsszenen – die Zeit-Betriebsart (Task_15).
import { formatInteger, formatSimTime } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import { SPEED_OPTIONS, type SpeedSetting, type TimeMode } from "../time-control";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";

/** Zeitraffer und Betriebsart; ohne Angabe nur die Grundsteuerung */
export interface Timing {
  speed: SpeedSetting;
  onSpeed: (s: SpeedSetting) => void;
  timeMode: TimeMode;
  onTimeMode: (m: TimeMode) => void;
  /** Szene mit Strömung: Betriebsart wählbar */
  flowScene: boolean;
}

let {
  t,
  locale,
  running,
  ready,
  simTime,
  realtimeFactor,
  onTogglePlay,
  onReset,
  onStep,
  timing = undefined,
}: {
  t: Translate;
  locale: Locale;
  running: boolean;
  ready: boolean;
  simTime: number;
  realtimeFactor: number;
  onTogglePlay: () => void;
  onReset: () => void;
  onStep: () => void;
  timing?: Timing | undefined;
} = $props();

const frozen = $derived(!!timing?.flowScene && timing.timeMode === "conduction");
const sub = $derived.by(() => {
  return running
    ? Number.isFinite(realtimeFactor)
      ? t("time.runningFactor", { f: formatInteger(realtimeFactor, locale) })
      : t("time.running")
    : simTime > 0
      ? t("time.paused")
      : t("time.simTime");
});
const speedOptions = $derived(
  SPEED_OPTIONS.map((s) => ({
    value: String(s),
    label: s === "max" ? t("time.speedMax") : `× ${formatInteger(s, locale)}`,
  })),
);
const modeOptions = $derived([
  { value: "transient", label: t("time.modeTransient") },
  { value: "conduction", label: t("time.modeConduction") },
]);
</script>

<div class="time">
  <button class="icon-btn" type="button" aria-label={t("time.reset")} title={t("time.reset")} disabled={!ready} data-testid="reset" onclick={onReset}>
    <Icon name="reset" />
  </button>
  <button
    class="icon-btn"
    type="button"
    aria-label={t("time.step")}
    title="{t('time.step')} (.)"
    disabled={!ready || running}
    data-testid="step"
    onclick={onStep}
  >
    <Icon name="step" />
  </button>
  <button
    class="icon-btn play"
    type="button"
    aria-pressed={running}
    aria-label={running ? t("time.pause") : t("time.play")}
    title={running ? t("time.pause") : t("time.play")}
    disabled={!ready}
    data-testid="play"
    onclick={onTogglePlay}
  >
    <Icon name={running ? "pause" : "play"} />
  </button>
  <div class="time-readout" title={frozen ? t("time.frozenHint") : undefined}>
    <span class="t" data-testid="sim-time">{formatSimTime(simTime, locale)}</span>
    <span class="sub" data-testid="time-sub">{sub}</span>
  </div>
  {#if timing}
    <span class="time-select" title={t("time.speedHint")}>
      <Select
        value={String(timing.speed)}
        options={speedOptions}
        label={t("time.speed")}
        testid="speed"
        onchange={(v) => timing?.onSpeed(v === "max" ? "max" : (Number(v) as SpeedSetting))}
      />
    </span>
    {#if timing.flowScene}
      <span class="time-select" title={t("time.modeHint")}>
        <Select
          value={timing.timeMode}
          options={modeOptions}
          label={t("time.mode")}
          testid="time-mode"
          onchange={(v) => timing?.onTimeMode(v as TimeMode)}
        />
      </span>
    {/if}
  {/if}
</div>
