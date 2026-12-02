<script lang="ts">
// Zeitsteuerung (`.time`): Reset auf t = 0, Einzelschritt, Start/Pause, simulierte Zeit mit Zustand.
import { formatInteger, formatSimTime } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";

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
} = $props();

const sub = $derived(
  running
    ? Number.isFinite(realtimeFactor)
      ? t("time.runningFactor", { f: formatInteger(realtimeFactor, locale) })
      : t("time.running")
    : simTime > 0
      ? t("time.paused")
      : t("time.simTime"),
);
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
  <div class="time-readout">
    <span class="t" data-testid="sim-time">{formatSimTime(simTime, locale)}</span>
    <span class="sub">{sub}</span>
  </div>
</div>
