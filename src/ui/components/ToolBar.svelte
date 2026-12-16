<script lang="ts">
import type { SensorKind } from "../../core/scene/types";
import { isSensorTool, SENSOR_TOOLS, type Tool } from "../editor/controller";
import type { MessageKey } from "../i18n/de";
import type { Translate } from "../i18n/translate";
import type { IconName } from "../icons";
import Icon from "./Icon.svelte";

let {
  t,
  tool,
  onTool,
  horizontal = false,
  sensorKind = "thermometer",
  onInsert = () => {},
}: {
  t: Translate;
  tool: Tool;
  onTool: (t: Tool) => void;
  horizontal?: boolean;
  /** zuletzt gewählter Sensortyp (Knopf und Kürzel S) */
  sensorKind?: SensorKind;
  /** Task_34: Bild aus Datei, Clipart oder Graph ins Feld einfügen */
  onInsert?: (what: InsertKind) => void;
} = $props();

// Werkzeuge nach docs/design.md (Haupt-Editor). Sensor mit Flyout: Thermometer, Wärmestrom, Bereichsmittel.
type Entry = { icon: IconName; key: MessageKey; tool: Tool | "sensor" | "insert" };
type InsertKind =
  | "image"
  | "svg"
  | "trace"
  | "mesh"
  | "clipart"
  | "graph"
  | "particle"
  | "feeder"
  | "cloud"
  | "tree";
const INSERT: { kind: InsertKind; icon: IconName; key: MessageKey }[] = [
  { kind: "image", icon: "image", key: "toolbar.insert.image" },
  { kind: "svg", icon: "spline", key: "toolbar.insert.svg" },
  { kind: "trace", icon: "freehand", key: "trace.menu" },
  { kind: "mesh", icon: "cube", key: "mesh.menu" },
  { kind: "clipart", icon: "sun", key: "toolbar.insert.clipart" },
  { kind: "graph", icon: "chart", key: "toolbar.insert.graph" },
  { kind: "particle", icon: "particle", key: "toolbar.insert.particle" },
  { kind: "feeder", icon: "feeder", key: "toolbar.insert.feeder" },
  { kind: "cloud", icon: "cloud", key: "toolbar.insert.cloud" },
  { kind: "tree", icon: "tree", key: "toolbar.insert.tree" },
];
const SENSOR_ICON: Record<SensorKind, IconName> = {
  thermometer: "thermo",
  heatFlux: "flux",
  areaMean: "area",
  anemometer: "anemo",
  volumeFlow: "vflow",
  markerMean: "marker",
  hygrometer: "hygro",
};
const SENSOR_KEY: Record<SensorKind, MessageKey> = {
  thermometer: "toolbar.sensor.thermometer",
  heatFlux: "toolbar.sensor.heatFlux",
  areaMean: "toolbar.sensor.areaMean",
  anemometer: "toolbar.sensor.anemometer",
  volumeFlow: "toolbar.sensor.volumeFlow",
  markerMean: "toolbar.sensor.markerMean",
  hygrometer: "toolbar.sensor.hygrometer",
};
const groups: Entry[][] = [
  [
    { icon: "select", key: "toolbar.select.tooltip", tool: "select" },
    { icon: "rect", key: "toolbar.rect.tooltip", tool: "rect" },
    { icon: "ellipse", key: "toolbar.ellipse.tooltip", tool: "ellipse" },
    { icon: "polygon", key: "toolbar.polygon.tooltip", tool: "polygon" },
    { icon: "spline", key: "toolbar.spline.tooltip", tool: "spline" },
    { icon: "freehand", key: "toolbar.freehand.tooltip", tool: "freehand" },
    { icon: "knife", key: "toolbar.knife.tooltip", tool: "knife" },
  ],
  [{ icon: "airmass", key: "toolbar.airMass.tooltip", tool: "airMass" }],
  [
    { icon: "thermo", key: "toolbar.sensor.tooltip", tool: "sensor" },
    { icon: "flame", key: "toolbar.heat.tooltip", tool: "heat" },
  ],
  [
    { icon: "text", key: "toolbar.text.tooltip", tool: "text" },
    { icon: "image", key: "toolbar.insert.tooltip", tool: "insert" },
  ],
  [
    { icon: "hand", key: "toolbar.hand.tooltip", tool: "hand" },
    { icon: "zoom", key: "toolbar.zoom.tooltip", tool: "zoom" },
  ],
];
// Pfeiltasten wechseln nur zwischen Werkzeugen (Einfügen ist eine Aktion)
const order = groups.flat().filter((e) => e.tool !== "insert");
let el = $state<HTMLElement | null>(null);
let flyout = $state(false);
let insertMenu = $state(false);
const current = $derived<SensorKind>(isSensorTool(tool) ? tool : sensorKind);
const pressed = (e: Entry) => (e.tool === "sensor" ? isSensorTool(tool) : e.tool === tool);
const resolve = (e: Entry): Tool => (e.tool === "sensor" ? current : e.tool === "insert" ? "select" : e.tool);

// Roving Tabindex: Pfeiltasten wechseln das Werkzeug
function onKey(e: KeyboardEvent) {
  if (e.key === "Escape" && (flyout || insertMenu)) {
    flyout = false;
    insertMenu = false;
    e.stopPropagation();
    return;
  }
  if (flyout || insertMenu) return;
  const next = horizontal ? ["ArrowRight", "ArrowDown"] : ["ArrowDown", "ArrowRight"];
  const prev = horizontal ? ["ArrowLeft", "ArrowUp"] : ["ArrowUp", "ArrowLeft"];
  const i = order.findIndex((o) => pressed(o));
  let j = -1;
  if (next.includes(e.key)) j = (i + 1) % order.length;
  else if (prev.includes(e.key)) j = (i - 1 + order.length) % order.length;
  if (j < 0) return;
  e.preventDefault();
  e.stopPropagation();
  const target = order[j] as Entry;
  onTool(resolve(target));
  queueMicrotask(() => el?.querySelector<HTMLElement>(`[data-tool=${target.tool}]`)?.focus());
}
function click(e: Entry) {
  if (e.tool === "insert") {
    flyout = false;
    insertMenu = !insertMenu;
    return;
  }
  insertMenu = false;
  if (e.tool === "sensor") {
    onTool(current);
    flyout = !flyout;
    return;
  }
  flyout = false;
  onTool(e.tool);
}
function insert(k: InsertKind) {
  insertMenu = false;
  onInsert(k);
}
function onWindowDown(e: PointerEvent) {
  if ((flyout || insertMenu) && el && !el.contains(e.target as Node)) {
    flyout = false;
    insertMenu = false;
  }
}
</script>

<svelte:window onpointerdown={onWindowDown} />

<div
  class="toolbar"
  class:toolbar--h={horizontal}
  class:ed-tools={!horizontal}
  role="toolbar"
  aria-label={t("toolbar.label")}
  aria-orientation={horizontal ? "horizontal" : "vertical"}
  tabindex="-1"
  bind:this={el}
  onkeydown={onKey}
>
  {#each groups as group, gi}
    {#if gi > 0}<div class={horizontal ? "sep-v" : "sep-h tool-sep"}></div>{/if}
    {#each group as e}
      <div class="tool-anchor">
        <button
          class="tool"
          type="button"
          aria-pressed={pressed(e)}
          aria-label={e.tool === "sensor" ? `${t(e.key)}: ${t(SENSOR_KEY[current])}` : t(e.key)}
          title={e.tool === "sensor" ? `${t(e.key)}: ${t(SENSOR_KEY[current])}` : t(e.key)}
          aria-haspopup={e.tool === "sensor" || e.tool === "insert" ? "menu" : undefined}
          aria-expanded={e.tool === "sensor" ? flyout : e.tool === "insert" ? insertMenu : undefined}
          data-tool={e.tool}
          tabindex={pressed(e) ? 0 : -1}
          onclick={() => click(e)}
        >
          <Icon name={e.tool === "sensor" ? SENSOR_ICON[current] : e.icon} />
          {#if e.tool === "sensor" || e.tool === "insert"}<span class="flyout-mark"></span>{/if}
        </button>
        {#if e.tool === "insert" && insertMenu}
          <div class="menu sensor-menu" class:sensor-menu--up={horizontal} role="menu" aria-label={t("toolbar.insert.tooltip")} data-testid="insert-menu">
            {#each INSERT as it}
              <button class="menu-item" type="button" role="menuitem" data-insert={it.kind} onclick={() => insert(it.kind)}>
                <Icon name={it.icon} />{t(it.key)}
              </button>
            {/each}
          </div>
        {/if}
        {#if e.tool === "sensor" && flyout}
          <div class="menu sensor-menu" class:sensor-menu--up={horizontal} role="menu" aria-label={t("toolbar.sensor.menu")} data-testid="sensor-menu">
            {#each SENSOR_TOOLS as k}
              <button
                class="menu-item"
                type="button"
                role="menuitemradio"
                aria-checked={current === k}
                data-sensor-tool={k}
                onclick={() => {
                  flyout = false;
                  onTool(k);
                }}
              >
                <Icon name={SENSOR_ICON[k]} />{t(SENSOR_KEY[k])}<span class="kbd">S</span>
              </button>
            {/each}
          </div>
        {/if}
      </div>
    {/each}
  {/each}
</div>

<style>
  .tool-sep {
    width: var(--space-6);
  }
  .tool-anchor {
    position: relative;
  }
  .sensor-menu {
    position: absolute;
    left: calc(100% + var(--space-1));
    top: 0;
    min-width: 200px;
  }
  .sensor-menu--up {
    left: 0;
    top: auto;
    bottom: calc(100% + var(--space-1));
  }
  .sensor-menu .menu-item {
    width: 100%;
    border: 0;
    background: none;
    font: inherit;
    text-align: left;
  }
  .sensor-menu .menu-item:hover {
    background: var(--bg-hover);
  }
</style>
