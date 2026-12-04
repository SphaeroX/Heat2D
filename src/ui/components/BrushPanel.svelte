<script lang="ts">
// Einstellungen des Wärmetropfers (Task_35), oben im Objekt-Tab, solange das Werkzeug „Wärme“ aktiv ist.
import type { DisplayUnits } from "../display-units";
import type { Locale, Translate } from "../i18n/translate";
import Icon from "./Icon.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  units,
  depth,
  brush,
  onBrush,
}: {
  t: Translate;
  locale: Locale;
  units: DisplayUnits;
  depth: number;
  brush: { radius: number; power: number };
  onBrush: (b: { radius: number; power: number }) => void;
} = $props();
</script>

<div class="section" data-testid="brush-panel">
  <button class="section-head" type="button" aria-expanded="true">
    <Icon name="flame" extra="chev" />{t("brush.title")}
  </button>
  <div class="section-body brush-panel">
    <div class="field-row"><span class="label">{t("brush.radius")}</span>
      <UnitInput value={brush.radius} kind="length" {locale} digits={1} label={t("brush.radius")} testid="brush-radius" onCommit={(v) => v > 0 && onBrush({ ...brush, radius: v })} />
    </div>
    <div class="field-row"><span class="label">{t("brush.power")}</span>
      <UnitInput value={brush.power} kind="power" unit={units.power} {depth} {locale} digits={0} label={t("brush.power")} testid="brush-power" onCommit={(v) => v > 0 && onBrush({ ...brush, power: v })} />
    </div>
    <p class="help">{t("brush.hint")}</p>
  </div>
</div>
