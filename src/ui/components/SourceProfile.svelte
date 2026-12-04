<script lang="ts">
// Thermistor und Zeitprofil einer Heizung bzw. Zeitprofil einer festen Temperatur (Task_35); docs/design.md,
// „Wärmetropfer und veränderliche Quellen“.
import type { Role, Schedule } from "../../core/scene/types";
import type { DisplayUnits } from "../display-units";
import { formatScheduleText, parseScheduleText } from "../editor/schedule-text";
import { fromDisplay, toDisplay } from "../editor/units";
import type { Locale, Translate } from "../i18n/translate";
import NumberInput from "./NumberInput.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  role,
  units,
  onRole,
}: {
  t: Translate;
  locale: Locale;
  role: Extract<Role, { kind: "heater" } | { kind: "fixed" }>;
  units: DisplayUnits;
  onRole: (r: Role) => void;
} = $props();

const heater = $derived(role.kind === "heater");
const tu = $derived(units.temperature);
const toV = (v: number) => (role.kind === "heater" ? v * 100 : toDisplay(v, "temperature", { unit: tu }));
const fromV = (v: number) => (role.kind === "heater" ? v / 100 : fromDisplay(v, "temperature", { unit: tu }));
let draft = $state<string | null>(null);
let invalid = $state(false);
const shown = $derived(draft ?? (role.schedule ? formatScheduleText(role.schedule.points, locale, toV) : ""));

function setSchedule(s: Schedule | null) {
  const { schedule: _old, ...rest } = role;
  onRole(s ? ({ ...rest, schedule: s } as Role) : (rest as Role));
}
function commitSchedule() {
  if (draft === null) return;
  const text = draft;
  if (text.trim() === "") {
    draft = null;
    invalid = false;
    if (role.schedule) setSchedule(null);
    return;
  }
  const pts = parseScheduleText(text, locale, fromV);
  if (!pts || (role.kind === "fixed" && pts.some(([, v]) => !(v > 0)))) {
    invalid = true;
    return;
  }
  invalid = false;
  draft = null;
  const periodic =
    !!role.schedule?.periodic && pts.length >= 2 && (pts[pts.length - 1] as [number, number])[0] > 0;
  setSchedule(periodic ? { points: pts, periodic } : { points: pts });
}
function setPeriodic(on: boolean) {
  if (!role.schedule) return;
  const { periodic: _p, ...s } = role.schedule;
  setSchedule(on ? { ...s, periodic: true } : s);
}
const canPeriodic = $derived(
  !!role.schedule &&
    role.schedule.points.length >= 2 &&
    (role.schedule.points[role.schedule.points.length - 1] as [number, number])[0] > 0,
);
function setThermistor(on: boolean) {
  if (role.kind !== "heater") return;
  const { thermistor: _old, ...rest } = role;
  onRole(on ? { ...rest, thermistor: { alpha: -0.01, reference: 323.15 } } : rest);
}
</script>

{#if role.kind === "heater"}
  {@const th = role.thermistor}
  <div class="field-row">
    <span class="label">{t("thermistor.label")}</span>
    <div class="segmented" role="group" aria-label={t("thermistor.label")} data-testid="thermistor">
      <button type="button" aria-pressed={!th} data-testid="thermistor-off" onclick={() => th && setThermistor(false)}>{t("inspector.flowOff")}</button>
      <button type="button" aria-pressed={!!th} data-testid="thermistor-on" onclick={() => !th && setThermistor(true)}>{t("inspector.flowOn")}</button>
    </div>
  </div>
  {#if th && role.kind === "heater"}
    <div class="field-row"><span class="label" title={t("thermistor.alpha")}>α</span>
      <NumberInput value={th.alpha} unit="1/K" {locale} digits={4} label={t("thermistor.alpha")} testid="thermistor-alpha" onCommit={(v) => role.kind === "heater" && onRole({ ...role, thermistor: { ...th, alpha: v } })} />
    </div>
    <div class="field-row"><span class="label" title={t("thermistor.reference")}>T₀</span>
      <UnitInput value={th.reference} kind="temperature" unit={tu} {locale} label={t("thermistor.reference")} testid="thermistor-reference" onCommit={(v) => role.kind === "heater" && onRole({ ...role, thermistor: { ...th, reference: v } })} />
    </div>
    <p class="help">{t("thermistor.hint")}</p>
  {/if}
{/if}
<div class="field-row sched-row">
  <span class="label">{t("schedule.label")}</span>
  <div class="input-wrap">
    <input
      class="input"
      aria-label={t("schedule.label")}
      aria-invalid={invalid}
      data-testid="schedule"
      placeholder={heater ? "0=100; 60=0" : "0=20; 60=80"}
      value={shown}
      oninput={(e) => (draft = (e.currentTarget as HTMLInputElement).value)}
      onkeydown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") commitSchedule();
        if (e.key === "Escape") {
          draft = null;
          invalid = false;
        }
      }}
      onblur={commitSchedule}
    />
  </div>
</div>
<label class="sched-check">
  <input type="checkbox" checked={!!role.schedule?.periodic} disabled={!canPeriodic} data-testid="schedule-periodic" onchange={(e) => setPeriodic((e.currentTarget as HTMLInputElement).checked)} />
  {t("schedule.periodic")}
</label>
{#if invalid}
  <p class="help annot-error" data-testid="schedule-invalid">{t("schedule.invalid")}</p>
{:else}
  <p class="help">{heater ? t("schedule.hintHeater") : t("schedule.hintFixed", { u: tu })}</p>
{/if}
