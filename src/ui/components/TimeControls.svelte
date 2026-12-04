<script lang="ts">
// Zeitsteuerung (`.time`): Reset auf t = 0, Einzelschritt, Start/Pause, simulierte Zeit mit Zustand,
// Zeitraffer-Auswahl (Ziel-Echtzeitfaktor) und – in Strömungsszenen – die Zeit-Betriebsart (Task_15).

import type { ColormapName } from "../../render/colormap";
import type { HistoryThumb } from "../../sim/history/journal";
import type { HistoryInfo } from "../../sim/history/ring";
import { formatInteger, formatSimTime } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import { SPEED_OPTIONS, type SpeedSetting, type TimeMode } from "../time-control";
import HistoryBar from "./HistoryBar.svelte";
import Icon from "./Icon.svelte";
import Select from "./Select.svelte";

/** Verlauf (Task_26); ohne Angabe keine Zeitleiste */
export interface HistoryControl {
  info: HistoryInfo;
  /** auf eine Position spulen (Task_43: Bild im Journal, 0 = Schlüssel) */
  onSeek: (entry: number, frame: number) => void;
  onStep: (direction: -1 | 1) => void;
  /** Vorschaubild eines Eintrags (Task_43) */
  onThumb?: (entry: number) => Promise<HistoryThumb | null>;
  /** Farbskala der Ansicht für das Vorschaubild */
  colormap?: ColormapName;
}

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
  history = undefined,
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
  history?: HistoryControl | undefined;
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
  {#if history}
    <HistoryBar
      {t}
      {locale}
      info={history.info}
      {running}
      onSeek={history.onSeek}
      onStep={history.onStep}
      onThumb={history.onThumb}
      colormap={history.colormap}
    />
  {/if}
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
      {#if frozen}
        <span
          class="badge badge--warn conv-flag"
          role="img"
          data-testid="convection-flag"
          aria-label={t("time.convectionOff")}
          title={t("time.convectionOffText")}
        >
          <Icon name="warn" />
        </span>
      {/if}
    {/if}
  {/if}
</div>
