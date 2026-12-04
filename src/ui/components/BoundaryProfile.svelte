<script lang="ts">
// Randprofil einer festen Randtemperatur (Task_36): „s=T; …“, s in m ab der linken bzw. unteren Ecke.
import type { BoundarySpec } from "../../core/scene/types";
import type { DisplayUnits } from "../display-units";
import { boundaryWithProfile } from "../editor/boundary";
import { formatScheduleText, parseScheduleText } from "../editor/schedule-text";
import { fromDisplay, toDisplay } from "../editor/units";
import type { Locale, Translate } from "../i18n/translate";

let {
  t,
  locale,
  units,
  b,
  label,
  testid,
  vertical,
  onBoundary,
}: {
  t: Translate;
  locale: Locale;
  units: DisplayUnits;
  b: Extract<BoundarySpec, { type: "dirichlet" }>;
  label: string;
  testid: string;
  vertical: boolean;
  onBoundary: (b: BoundarySpec) => void;
} = $props();

const tu = $derived(units.temperature);
const toV = (v: number) => toDisplay(v, "temperature", { unit: tu });
const fromV = (v: number) => fromDisplay(v, "temperature", { unit: tu });
let draft = $state<string | null>(null);
let invalid = $state(false);
const shown = $derived(draft ?? (b.profile ? formatScheduleText(b.profile, locale, toV, 4) : ""));

function commit() {
  if (draft === null) return;
  const text = draft;
  if (text.trim() === "") {
    draft = null;
    invalid = false;
    if (b.profile) onBoundary(boundaryWithProfile(b, null));
    return;
  }
  const pts = parseScheduleText(text, locale, fromV);
  if (!pts || pts.some(([, v]) => !(v > 0))) {
    invalid = true;
    return;
  }
  invalid = false;
  draft = null;
  onBoundary(boundaryWithProfile(b, pts));
}
</script>

<div class="field-row sched-row">
  <span class="label">{t("boundary.profile")}</span>
  <div class="input-wrap">
    <input
      class="input"
      aria-label={`${label} ${t("boundary.profile")}`}
      aria-invalid={invalid}
      data-testid={testid}
      placeholder="0=20; 0,5=80"
      value={shown}
      oninput={(e) => (draft = (e.currentTarget as HTMLInputElement).value)}
      onkeydown={(e) => {
        e.stopPropagation();
        if (e.key === "Enter") commit();
        if (e.key === "Escape") {
          draft = null;
          invalid = false;
        }
      }}
      onblur={commit}
    />
  </div>
</div>
{#if invalid}
  <p class="help annot-error" data-testid={`${testid}-invalid`}>{t("boundary.profileInvalid")}</p>
{:else}
  <p class="help">{t(vertical ? "boundary.profileHintY" : "boundary.profileHintX", { u: tu })}</p>
{/if}
