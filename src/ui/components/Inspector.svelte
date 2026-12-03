<script lang="ts">
// Inspector (docs/design.md, „Inspector-Inhalte“): Tab Objekt (Name, Geometrie in mm/°, Material,
// thermische Rolle) und Tab Szene (Feldgröße, Auflösung, Schritte je Bild). Jede Änderung ist ein
// Kommando (onCommand); Scrubben/Slider zeigen Zwischenstände (onPreview) ohne Historie.
import { materialEmissivity, materialSolar } from "../../core/materials/library";
import type { Command } from "../../core/scene/commands";
import {
  type BoundarySpec,
  DEFAULT_EMISSIVITY,
  type FlowBoundary,
  type RadiationBoundary,
  type SceneDocument,
  type Sensor,
  type Shape,
  type Side,
  type SunSettings,
  sceneDepth,
  type Thermostat,
} from "../../core/scene/types";
import type { DisplayUnits } from "../display-units";
import { ambientChanges, BOUNDARY_TYPES, type BoundaryType, boundaryWithType } from "../editor/boundary";
import {
  defaultFlow,
  FLOW_BOUNDARY_TYPES,
  type FlowBoundaryType,
  flowBoundaryWithType,
} from "../editor/flow";
import type { MaterialTarget } from "../editor/materials";
import {
  defaultRadiation,
  RADIATION_BOUNDARY_TYPES,
  type RadiationBoundaryType,
  radiationBoundaryWithType,
} from "../editor/radiation";
import { localBox } from "../editor/shape-ops";
import { defaultSun, temperatureSensors, thermostatWithMode } from "../editor/sun-thermostat";
import type { MessageKey } from "../i18n/de";
import { formatInteger, formatNumber, formatQuantity } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import type { IconName } from "../icons";
import Icon from "./Icon.svelte";
import NumberInput from "./NumberInput.svelte";
import NumSlider from "./NumSlider.svelte";
import Select from "./Select.svelte";
import UnitInput from "./UnitInput.svelte";

let {
  t,
  locale,
  doc,
  selected,
  tab = $bindable("scene"),
  gridSize,
  stepsPerFrame = $bindable(),
  gridOptions,
  stepOptions,
  disabled,
  variant = "panel",
  hideTabs = false,
  onCommand,
  onPreview,
  onGridSize,
  onDelete,
  units,
  onUnits,
  onOpenLibrary,
  selectedSensor = null,
  sensorValue = "–",
}: {
  t: Translate;
  locale: Locale;
  doc: SceneDocument;
  selected: Shape | null;
  tab?: "object" | "scene";
  gridSize: number;
  stepsPerFrame: number;
  gridOptions: readonly number[];
  stepOptions: readonly number[];
  disabled: boolean;
  /** panel = Desktop-Spalte, sheet = Tablet-Sheet (ohne eigenen Rahmen) */
  variant?: "panel" | "sheet";
  /** Tabs blendet der Aufrufer selbst ein (Tablet-Sheet) */
  hideTabs?: boolean;
  onCommand: (cmd: Command) => void;
  onPreview: (cmd: Command | null) => void;
  onGridSize: (n: number) => void;
  onDelete: () => void;
  /** Anzeigeeinheiten (Einstellung) */
  units: DisplayUnits;
  onUnits: (u: DisplayUnits) => void;
  onOpenLibrary: (target: MaterialTarget) => void;
  /** ausgewählter Sensor (Task_09; statt einer Form) und sein angezeigter Wert */
  selectedSensor?: Sensor | null;
  sensorValue?: string;
} = $props();

const SENSOR_KIND: Record<Sensor["kind"], { icon: IconName; key: MessageKey; hint: MessageKey }> = {
  thermometer: { icon: "thermo", key: "sensor.thermometer", hint: "inspector.thermoHint" },
  heatFlux: { icon: "flux", key: "sensor.heatFlux", hint: "inspector.normalHint" },
  areaMean: { icon: "area", key: "sensor.areaMean", hint: "inspector.areaHint" },
  anemometer: { icon: "anemo", key: "sensor.anemometer", hint: "inspector.anemoHint" },
};
function sensorChange(changes: Record<string, number | string>, preview = false) {
  if (!selectedSensor) return;
  const cmd: Command = { type: "updateSensor", id: selectedSensor.id, changes };
  preview ? onPreview(cmd) : onCommand(cmd);
}
function commitSensorName() {
  if (!selectedSensor || nameDraft === null) return;
  const n = nameDraft.trim();
  nameDraft = null;
  if (n && n !== selectedSensor.name) sensorChange({ name: n });
}

const depth = $derived(sceneDepth(doc));
const SIDE_ORDER: readonly Side[] = ["north", "south", "west", "east"];
const SIDE_KEY: Record<Side, MessageKey> = {
  north: "inspector.side.north",
  south: "inspector.side.south",
  west: "inspector.side.west",
  east: "inspector.side.east",
};
const BOUNDARY_KEY: Record<BoundaryType, MessageKey> = {
  adiabatic: "boundary.adiabatic",
  dirichlet: "boundary.dirichlet",
  neumann: "boundary.neumann",
  robin: "boundary.robin",
};
const boundaryOptions = $derived(BOUNDARY_TYPES.map((b) => ({ value: b, label: t(BOUNDARY_KEY[b]) })));
function formatTemp(T: number): string {
  return units.temperature === "K"
    ? formatQuantity(T, "K", locale, 1)
    : formatQuantity(T - 273.15, "°C", locale, 1);
}
function boundaryTrail(b: BoundarySpec): string {
  if (b.type === "dirichlet") return formatTemp(b.T);
  if (b.type === "neumann") return formatQuantity(b.qIn, "W/m²", locale, 0);
  if (b.type === "robin") return formatQuantity(b.h, "W/(m²·K)", locale, b.h < 10 ? 1 : 0);
  return "";
}
function setBoundary(side: Side, b: BoundarySpec) {
  onCommand({ type: "updateScene", changes: { boundary: { [side]: b } } });
}

// Strömung (Task_13/14): an/aus und Ränder je Seite
const FLOW_KEY: Record<FlowBoundaryType, MessageKey> = {
  wall: "flow.wall",
  slip: "flow.slip",
  inlet: "flow.inlet",
  outlet: "flow.outlet",
};
const flowOptions = $derived(FLOW_BOUNDARY_TYPES.map((b) => ({ value: b, label: t(FLOW_KEY[b]) })));
const sceneFluidKey = $derived(
  [doc.background.material, ...doc.shapes.map((s) => s.material)].find(
    (k) => doc.materials[k]?.phase === "fluid",
  ),
);
function setFlowBoundary(side: Side, b: FlowBoundary) {
  if (!doc.flow) return;
  onCommand({ type: "updateScene", changes: { flow: { boundary: { ...doc.flow.boundary, [side]: b } } } });
}

// Strahlung (Task_16): an/aus und Strahlungsrand je Seite
const RAD_KEY: Record<RadiationBoundaryType, MessageKey> = {
  environment: "radiation.environment",
  reflective: "radiation.reflective",
};
const radOptions = $derived(RADIATION_BOUNDARY_TYPES.map((b) => ({ value: b, label: t(RAD_KEY[b]) })));
function setRadBoundary(side: Side, b: RadiationBoundary) {
  if (!doc.radiation) return;
  onCommand({
    type: "updateScene",
    changes: { radiation: { boundary: { ...doc.radiation.boundary, [side]: b } } },
  });
}

const KIND: Record<Shape["geometry"]["kind"], { icon: IconName; key: MessageKey }> = {
  rect: { icon: "rect", key: "shape.rect" },
  ellipse: { icon: "ellipse", key: "shape.ellipse" },
  polygon: { icon: "polygon", key: "shape.polygon" },
};

let nameDraft = $state<string | null>(null);
const box = $derived(selected ? localBox(selected) : null);
const material = $derived(selected ? doc.materials[selected.material] : undefined);
const materialOptions = $derived(
  Object.entries(doc.materials)
    .map(([id, m]) => ({ value: id, label: m.name }))
    .sort((a, b) => a.label.localeCompare(b.label, locale)),
);
const gridLabel = (n: number) => {
  const ny = Math.max(1, Math.round((n * doc.domain.height) / doc.domain.width));
  return `${formatInteger(n, locale)} × ${formatInteger(ny, locale)}`;
};
const gridSelectOptions = $derived(
  gridOptions.map((n) => ({
    value: n,
    label: gridLabel(n),
    trail: t("inspector.cellSize", { v: formatQuantity((doc.domain.width / n) * 1000, "mm", locale, 2) }),
  })),
);
const stepSelectOptions = $derived(stepOptions.map((s) => ({ value: s, label: formatInteger(s, locale) })));
const powerMax = $derived(
  selected?.role.kind === "heater"
    ? Math.max(100, 10 ** Math.ceil(Math.log10(Math.abs(selected.role.power) + 1)))
    : 100,
);

function move(axis: "x" | "y", v: number, preview = false) {
  if (!selected) return;
  const cmd: Command = { type: "transformShape", id: selected.id, transform: { [axis]: v } };
  preview ? onPreview(cmd) : onCommand(cmd);
}
function rotate(v: number, preview = false) {
  if (!selected) return;
  const r = Math.atan2(Math.sin(v), Math.cos(v));
  const cmd: Command = { type: "transformShape", id: selected.id, transform: { rotation: r } };
  preview ? onPreview(cmd) : onCommand(cmd);
}
function resize(axis: "w" | "h", v: number, preview = false) {
  if (!selected || !box) return;
  const g = selected.geometry;
  let geometry: Shape["geometry"];
  if (g.kind === "polygon") {
    const cu = (box.u0 + box.u1) / 2;
    const cv = (box.v0 + box.v1) / 2;
    const s = axis === "w" ? v / (box.u1 - box.u0) : v / (box.v1 - box.v0);
    geometry = {
      kind: "polygon",
      points: g.points.map(([u, w]): readonly [number, number] =>
        axis === "w" ? [cu + (u - cu) * s, w] : [u, cv + (w - cv) * s],
      ),
    };
  } else {
    geometry = { ...g, ...(axis === "w" ? { width: v } : { height: v }) };
  }
  const cmd: Command = { type: "updateShape", id: selected.id, changes: { geometry } };
  preview ? onPreview(cmd) : onCommand(cmd);
}
function setRole(kind: Shape["role"]["kind"]) {
  if (!selected || selected.role.kind === kind) return;
  const role: Shape["role"] =
    kind === "heater"
      ? { kind, power: 10 }
      : kind === "fixed"
        ? { kind, temperature: selected.initialTemperature ?? doc.initialTemperature + 50 }
        : kind === "fan"
          ? { kind, speed: 0.5 }
          : { kind: "none" };
  // Ventilator: das Gebiet muss durchströmbar sein → Fluid der Szene als Material (ein Kommando, ein Undo)
  const fluid = kind === "fan" && sceneFluidKey && selected.material !== sceneFluidKey ? sceneFluidKey : null;
  onCommand({ type: "updateShape", id: selected.id, changes: fluid ? { role, material: fluid } : { role } });
}
function roleValue(v: number, preview = false) {
  if (!selected) return;
  const r = selected.role;
  const role: Shape["role"] =
    r.kind === "heater"
      ? { ...r, power: v }
      : r.kind === "fixed"
        ? { kind: "fixed", temperature: v }
        : r.kind === "fan"
          ? { kind: "fan", speed: v }
          : r;
  const cmd: Command = { type: "updateShape", id: selected.id, changes: { role } };
  preview ? onPreview(cmd) : onCommand(cmd);
}
// Thermostat einer Wärmequelle (Task_17)
const tempSensors = $derived(temperatureSensors(doc));
const sensorOptions = $derived(tempSensors.map((s) => ({ value: s.id, label: `${s.id} · ${s.name}` })));
function setThermostat(th: Thermostat | null) {
  if (selected?.role.kind !== "heater") return;
  const { thermostat: _old, ...rest } = selected.role;
  const role: Shape["role"] = th ? { ...rest, thermostat: th } : rest;
  onCommand({ type: "updateShape", id: selected.id, changes: { role } });
}
// Sonne (Task_17)
const D = Math.PI / 180;
function setSun(s: SunSettings | null) {
  onCommand({ type: "updateScene", changes: { sun: s } });
}
let sunStartDraft = $state<string | null>(null);
let sunStartError = $state(false);
function commitSunStart() {
  const s = doc.sun;
  if (sunStartDraft === null || !s || s.kind !== "location") return;
  const v = sunStartDraft.trim();
  const iso = /Z$/.test(v) ? v : `${v}Z`;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z$/.test(iso) || Number.isNaN(Date.parse(iso))) {
    sunStartError = true;
    return;
  }
  sunStartError = false;
  sunStartDraft = null;
  setSun({ ...s, start: iso.length === 17 ? iso.replace("Z", ":00Z") : iso });
}

function commitName() {
  if (!selected || nameDraft === null) return;
  const n = nameDraft.trim();
  nameDraft = null;
  if (n && n !== selected.name) onCommand({ type: "updateShape", id: selected.id, changes: { name: n } });
}
function domain(axis: "width" | "height", v: number) {
  const d = { ...doc.domain, [axis]: v };
  const ny = Math.max(1, Math.round((doc.grid.nx * d.height) / d.width));
  onCommand({ type: "updateScene", changes: { domain: d, grid: { nx: doc.grid.nx, ny } } });
}
</script>

<aside class="ed-insp" class:panel={variant === "panel"} data-testid="inspector">
  {#if !hideTabs}<div class="tabs" role="tablist">
    <button class="tab" role="tab" type="button" aria-selected={tab === "object"} data-testid="tab-object" onclick={() => (tab = "object")}>
      {t("inspector.object")}
    </button>
    <button class="tab" role="tab" type="button" aria-selected={tab === "scene"} data-testid="tab-scene" onclick={() => (tab = "scene")}>
      {t("inspector.scene")}
    </button>
  </div>{/if}
  <div class="ed-insp-body">
    {#if tab === "scene"}
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.field")}<span class="trail">mm</span>
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("inspector.domainSize")}</span>
            <div class="ed-pair">
              <UnitInput value={doc.domain.width} kind="length" {locale} prefix={t("inspector.prefixW")} label={t("inspector.width")} min={1e-4} testid="domain-w" onCommit={(v) => domain("width", v)} />
              <UnitInput value={doc.domain.height} kind="length" {locale} prefix={t("inspector.prefixH")} label={t("inspector.height")} min={1e-4} testid="domain-h" onCommit={(v) => domain("height", v)} />
            </div>
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.resolution")}</span>
            <Select value={gridSize} options={gridSelectOptions} {disabled} label={t("inspector.resolution")} testid="grid-size" onchange={onGridSize} />
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.substeps")}</span>
            <Select bind:value={stepsPerFrame} options={stepSelectOptions} {disabled} label={t("inspector.substeps")} testid="steps-per-frame" />
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.depth")}</span>
            <UnitInput value={depth} kind="length" unit="m" digits={2} {locale} label={t("inspector.depth")} min={1e-6} testid="depth" onCommit={(v) => onCommand({ type: "updateScene", changes: { depth: v } })} />
          </div>
          <p class="help">{t("inspector.depthHint")}</p>
          <div class="field-row">
            <span class="label">{t("inspector.background")}</span>
            <div class="bg-row">
              <Select
                value={doc.background.material}
                options={materialOptions}
                label={t("inspector.background")}
                testid="background-material"
                onchange={(m) => onCommand({ type: "updateScene", changes: { background: { material: m } } })}
              />
              <button class="icon-btn" type="button" aria-label={t("inspector.openLibrary")} title={t("inspector.openLibrary")} data-testid="background-library" onclick={() => onOpenLibrary({ kind: "background" })}>
                <Icon name="library" />
              </button>
            </div>
          </div>
          <p class="help">{t("inspector.sceneInfo")}</p>
        </div>
      </div>
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.boundaries")}
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("inspector.ambient")}</span>
            <UnitInput value={doc.initialTemperature} kind="temperature" unit={units.temperature} {locale} label={t("inspector.ambient")} testid="ambient" onCommit={(v) => onCommand({ type: "updateScene", changes: ambientChanges(doc, v) })} />
          </div>
          {#each SIDE_ORDER as side (side)}
            {@const b = doc.boundary[side]}
            {@const sideName = t(SIDE_KEY[side])}
            <div class="field-row">
              <span class="label">{sideName}</span>
              <Select
                value={b.type}
                options={boundaryOptions.map((o) => (o.value === b.type ? { ...o, trail: boundaryTrail(b) } : o))}
                label={sideName}
                testid={`boundary-${side}`}
                onchange={(type) => setBoundary(side, boundaryWithType(b, type, doc.initialTemperature))}
              />
            </div>
            {#if b.type !== "adiabatic"}
              <div class="bnd-params">
                {#if b.type === "dirichlet"}
                  <div class="field-row"><span class="label">{t("boundary.T")}</span>
                    <UnitInput value={b.T} kind="temperature" unit={units.temperature} {locale} label={`${sideName} ${t("boundary.T")}`} testid={`boundary-${side}-T`} onCommit={(v) => setBoundary(side, { type: "dirichlet", T: v })} />
                  </div>
                {:else if b.type === "neumann"}
                  <div class="field-row"><span class="label">{t("boundary.q")}</span>
                    <UnitInput value={b.qIn} kind="heatFlux" {locale} digits={0} label={`${sideName} ${t("boundary.q")}`} testid={`boundary-${side}-q`} onCommit={(v) => setBoundary(side, { type: "neumann", qIn: v })} />
                  </div>
                  <span class="help">{t("boundary.qHint")}</span>
                {:else}
                  <div class="field-row"><span class="label">{t("boundary.h")}</span>
                    <UnitInput value={b.h} kind="heatTransferCoefficient" {locale} min={0} label={`${sideName} ${t("boundary.h")}`} testid={`boundary-${side}-h`} onCommit={(v) => setBoundary(side, { ...b, h: v })} />
                  </div>
                  <div class="field-row"><span class="label">{t("boundary.Tinf")}</span>
                    <UnitInput value={b.Tinf} kind="temperature" unit={units.temperature} {locale} label={`${sideName} ${t("boundary.Tinf")}`} testid={`boundary-${side}-Tinf`} onCommit={(v) => setBoundary(side, { ...b, Tinf: v })} />
                  </div>
                {/if}
              </div>
            {/if}
          {/each}
        </div>
      </div>
      <div class="section" data-testid="flow-section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.flow")}
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("inspector.flow")}</span>
            <div class="segmented" role="group" aria-label={t("inspector.flow")}>
              <button type="button" aria-pressed={!doc.flow} data-testid="flow-off" onclick={() => doc.flow && onCommand({ type: "updateScene", changes: { flow: null } })}>{t("inspector.flowOff")}</button>
              <button type="button" aria-pressed={!!doc.flow} data-testid="flow-on" disabled={!sceneFluidKey} onclick={() => !doc.flow && onCommand({ type: "updateScene", changes: { flow: defaultFlow() } })}>{t("inspector.flowOn")}</button>
            </div>
          </div>
          {#if !sceneFluidKey}
            <p class="help" data-testid="flow-no-fluid">{t("inspector.flowNoFluid")}</p>
          {:else if doc.flow}
            {@const fb = doc.flow.boundary}
            {#each SIDE_ORDER as side (side)}
              {@const b = fb[side]}
              {@const sideName = t(SIDE_KEY[side])}
              <div class="field-row">
                <span class="label">{sideName}</span>
                <Select
                  value={b.type}
                  options={flowOptions.map((o) => (o.value === b.type && b.type === "inlet" ? { ...o, trail: formatQuantity(b.velocity, "m/s", locale, 2) } : o))}
                  label={`${t("inspector.flow")} ${sideName}`}
                  testid={`flow-${side}`}
                  onchange={(type) => setFlowBoundary(side, flowBoundaryWithType(type, b))}
                />
              </div>
              {#if b.type === "inlet"}
                <div class="bnd-params">
                  <div class="field-row"><span class="label">{t("flow.velocity")}</span>
                    <UnitInput value={b.velocity} kind="velocity" {locale} digits={2} min={1e-6} label={`${sideName} ${t("flow.velocity")}`} testid={`flow-${side}-velocity`} onCommit={(v) => setFlowBoundary(side, { ...b, velocity: v })} />
                  </div>
                </div>
              {/if}
            {/each}
            <p class="help">{t("inspector.flowHint")}</p>
          {:else}
            <p class="help">{t("inspector.flowOffHint")}</p>
          {/if}
        </div>
      </div>
      <div class="section" data-testid="sun-section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("sun.label")}
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("sun.label")}</span>
            <div class="segmented" role="group" aria-label={t("sun.label")}>
              <button type="button" aria-pressed={!doc.sun} data-testid="sun-off" onclick={() => doc.sun && setSun(null)}>{t("inspector.flowOff")}</button>
              <button type="button" aria-pressed={doc.sun?.kind === "angle"} data-testid="sun-angle" onclick={() => doc.sun?.kind !== "angle" && setSun(defaultSun("angle"))}>{t("sun.angleMode")}</button>
              <button type="button" aria-pressed={doc.sun?.kind === "location"} data-testid="sun-location" onclick={() => doc.sun?.kind !== "location" && setSun(defaultSun("location"))}>{t("sun.locationMode")}</button>
            </div>
          </div>
          {#if doc.sun?.kind === "angle"}
            {@const s = doc.sun}
            <div class="field-row"><span class="label">{t("sun.beta")}</span>
              <UnitInput value={s.angle} kind="angle" {locale} digits={1} min={0.1 * D} label={t("sun.beta")} testid="sun-beta" onCommit={(v) => setSun({ ...s, angle: Math.min(179.9 * D, Math.max(0.1 * D, v)) })} />
            </div>
            <div class="field-row"><span class="label">{t("sun.irradiance")}</span>
              <UnitInput value={s.irradiance} kind="heatFlux" {locale} digits={0} min={0} label={t("sun.irradiance")} testid="sun-irradiance" onCommit={(v) => setSun({ ...s, irradiance: v })} />
            </div>
            <p class="help">{t("sun.angleHint")}</p>
          {:else if doc.sun?.kind === "location"}
            {@const s = doc.sun}
            <div class="field-row"><span class="label">{t("sun.start")}</span>
              <div class="input-wrap" class:is-error={sunStartError}>
                <input class="input" aria-label={t("sun.start")} data-testid="sun-start" value={sunStartDraft ?? s.start.replace(/:00Z$|Z$/, "")} oninput={(e) => (sunStartDraft = (e.currentTarget as HTMLInputElement).value)} onblur={commitSunStart} onkeydown={(e) => e.key === "Enter" && commitSunStart()} />
                <span class="unit">UTC</span>
              </div>
            </div>
            <div class="field-row"><span class="label">{t("sun.latitude")}</span>
              <UnitInput value={s.latitude} kind="angle" {locale} digits={2} label={t("sun.latitude")} testid="sun-lat" onCommit={(v) => setSun({ ...s, latitude: Math.max(-90 * D, Math.min(90 * D, v)) })} />
            </div>
            <div class="field-row"><span class="label">{t("sun.longitude")}</span>
              <UnitInput value={s.longitude} kind="angle" {locale} digits={2} label={t("sun.longitude")} testid="sun-lon" onCommit={(v) => setSun({ ...s, longitude: v })} />
            </div>
            <div class="field-row"><span class="label">{t("sun.planeAzimuth")}</span>
              <UnitInput value={s.planeAzimuth} kind="angle" {locale} digits={0} label={t("sun.planeAzimuth")} testid="sun-psi" onCommit={(v) => setSun({ ...s, planeAzimuth: v })} />
            </div>
            <div class="field-row"><span class="label">{t("sun.dni")}</span>
              <UnitInput value={s.dni} kind="heatFlux" {locale} digits={0} min={0} label={t("sun.dni")} testid="sun-dni" onCommit={(v) => setSun({ ...s, dni: v })} />
            </div>
            <div class="field-row"><span class="label">{t("sun.dayCourse")}</span>
              <div class="segmented" role="group" aria-label={t("sun.dayCourse")}>
                <button type="button" aria-pressed={!s.dayCourse} data-testid="sun-daycourse-off" onclick={() => s.dayCourse && setSun({ ...s, dayCourse: false })}>{t("inspector.flowOff")}</button>
                <button type="button" aria-pressed={s.dayCourse} data-testid="sun-daycourse-on" onclick={() => !s.dayCourse && setSun({ ...s, dayCourse: true })}>{t("inspector.flowOn")}</button>
              </div>
            </div>
            <p class="help">{t("sun.locationHint")}</p>
          {:else}
            <p class="help">{t("sun.offHint")}</p>
          {/if}
        </div>
      </div>
      <div class="section" data-testid="radiation-section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.radiation")}
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("inspector.radiation")}</span>
            <div class="segmented" role="group" aria-label={t("inspector.radiation")}>
              <button type="button" aria-pressed={!doc.radiation} data-testid="radiation-off" onclick={() => doc.radiation && onCommand({ type: "updateScene", changes: { radiation: null } })}>{t("inspector.flowOff")}</button>
              <button type="button" aria-pressed={!!doc.radiation} data-testid="radiation-on" onclick={() => !doc.radiation && onCommand({ type: "updateScene", changes: { radiation: defaultRadiation() } })}>{t("inspector.flowOn")}</button>
            </div>
          </div>
          {#if doc.radiation}
            {@const rb = doc.radiation.boundary}
            {#each SIDE_ORDER as side (side)}
              {@const b = rb[side]}
              {@const sideName = t(SIDE_KEY[side])}
              <div class="field-row">
                <span class="label">{sideName}</span>
                <Select
                  value={b.type}
                  options={radOptions.map((o) =>
                    o.value === b.type && b.type === "environment"
                      ? { ...o, trail: formatTemp(b.temperature ?? doc.initialTemperature) }
                      : o,
                  )}
                  label={`${t("inspector.radiation")} ${sideName}`}
                  testid={`radiation-${side}`}
                  onchange={(type) => setRadBoundary(side, radiationBoundaryWithType(type, b))}
                />
              </div>
              {#if b.type === "environment"}
                <div class="bnd-params">
                  <div class="field-row"><span class="label">{t("radiation.tSur")}</span>
                    <UnitInput value={b.temperature ?? doc.initialTemperature} kind="temperature" unit={units.temperature} {locale} label={`${sideName} ${t("radiation.tSur")}`} testid={`radiation-${side}-T`} onCommit={(v) => setRadBoundary(side, { type: "environment", temperature: v })} />
                  </div>
                </div>
              {/if}
            {/each}
            <p class="help">{t("inspector.radiationHint")}</p>
          {:else}
            <p class="help">{t("inspector.radiationOffHint")}</p>
          {/if}
        </div>
      </div>
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.units")}
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("inspector.unitTemp")}</span>
            <div class="segmented ed-units" role="group" aria-label={t("inspector.unitTemp")}>
              <button type="button" aria-pressed={units.temperature === "°C"} data-testid="unit-celsius" onclick={() => onUnits({ ...units, temperature: "°C" })}>°C</button>
              <button type="button" aria-pressed={units.temperature === "K"} data-testid="unit-kelvin" onclick={() => onUnits({ ...units, temperature: "K" })}>K</button>
            </div>
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.unitPower")}</span>
            <div class="segmented ed-units" role="group" aria-label={t("inspector.unitPower")}>
              <button type="button" aria-pressed={units.power === "W/m"} data-testid="unit-wpm" onclick={() => onUnits({ ...units, power: "W/m" })}>W/m</button>
              <button type="button" aria-pressed={units.power === "W"} data-testid="unit-w" onclick={() => onUnits({ ...units, power: "W" })}>W</button>
            </div>
          </div>
        </div>
      </div>
    {:else if selectedSensor}
      {@const sk = SENSOR_KIND[selectedSensor.kind]}
      {@const ss = selectedSensor}
      <div class="ed-objhead">
        <Icon name={sk.icon} />
        <div class="input-wrap">
          <input
            class="input"
            aria-label={t("inspector.name")}
            data-testid="sensor-name"
            value={nameDraft ?? ss.name}
            oninput={(e) => (nameDraft = (e.currentTarget as HTMLInputElement).value)}
            onkeydown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") commitSensorName();
              if (e.key === "Escape") nameDraft = null;
            }}
            onblur={commitSensorName}
          />
        </div>
        <span class="badge badge--outline">{ss.id} · {t(sk.key)}</span>
      </div>
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.geometry")}<span class="trail">mm</span>
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("inspector.position")}</span>
            <div class="ed-pair">
              <UnitInput value={ss.x} kind="length" {locale} prefix="X" label="X" testid="sensor-x" onCommit={(v) => sensorChange({ x: v })} onScrub={(v) => sensorChange({ x: v }, true)} />
              <UnitInput value={ss.y} kind="length" {locale} prefix="Y" label="Y" testid="sensor-y" onCommit={(v) => sensorChange({ y: v })} onScrub={(v) => sensorChange({ y: v }, true)} />
            </div>
          </div>
          {#if ss.kind === "heatFlux"}
            <div class="field-row">
              <span class="label">{t("inspector.length")}</span>
              <UnitInput value={ss.length} kind="length" {locale} label={t("inspector.length")} min={1e-6} testid="sensor-length" onCommit={(v) => sensorChange({ length: v })} onScrub={(v) => sensorChange({ length: v }, true)} />
            </div>
            <div class="field-row">
              <span class="label">{t("inspector.normal")}</span>
              <UnitInput value={ss.angle} kind="angle" {locale} label={t("inspector.normal")} testid="sensor-angle" onCommit={(v) => sensorChange({ angle: Math.atan2(Math.sin(v), Math.cos(v)) })} />
            </div>
          {:else if ss.kind === "areaMean"}
            <div class="field-row">
              <span class="label">{t("inspector.size")}</span>
              <div class="ed-pair">
                <UnitInput value={ss.width} kind="length" {locale} prefix={t("inspector.prefixW")} label={t("inspector.width")} min={1e-6} testid="sensor-w" onCommit={(v) => sensorChange({ width: v })} onScrub={(v) => sensorChange({ width: v }, true)} />
                <UnitInput value={ss.height} kind="length" {locale} prefix={t("inspector.prefixH")} label={t("inspector.height")} min={1e-6} testid="sensor-h" onCommit={(v) => sensorChange({ height: v })} onScrub={(v) => sensorChange({ height: v }, true)} />
              </div>
            </div>
          {/if}
          <p class="help">{t(sk.hint)}</p>
        </div>
      </div>
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.reading")}
        </button>
        <div class="section-body">
          <div class="ed-prop"><span>{ss.id}</span><b data-testid="sensor-reading">{sensorValue}</b></div>
        </div>
      </div>
    {:else if selected && box}
      {@const k = KIND[selected.geometry.kind]}
      <div class="ed-objhead">
        <Icon name={k.icon} />
        <div class="input-wrap">
          <input
            class="input"
            aria-label={t("inspector.name")}
            data-testid="shape-name"
            value={nameDraft ?? selected.name}
            oninput={(e) => (nameDraft = (e.currentTarget as HTMLInputElement).value)}
            onkeydown={(e) => {
              e.stopPropagation();
              if (e.key === "Enter") commitName();
              if (e.key === "Escape") nameDraft = null;
            }}
            onblur={commitName}
          />
        </div>
        <span class="badge badge--outline">{t(k.key)}</span>
      </div>
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.geometry")}<span class="trail">mm</span>
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("inspector.position")}</span>
            <div class="ed-pair">
              <UnitInput value={selected.transform.x} kind="length" {locale} prefix="X" label="X" testid="pos-x" onCommit={(v) => move("x", v)} onScrub={(v) => move("x", v, true)} />
              <UnitInput value={selected.transform.y} kind="length" {locale} prefix="Y" label="Y" testid="pos-y" onCommit={(v) => move("y", v)} onScrub={(v) => move("y", v, true)} />
            </div>
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.size")}</span>
            <div class="ed-pair">
              <UnitInput value={box.u1 - box.u0} kind="length" {locale} prefix={t("inspector.prefixW")} label={t("inspector.width")} min={1e-6} testid="size-w" onCommit={(v) => resize("w", v)} onScrub={(v) => resize("w", v, true)} />
              <UnitInput value={box.v1 - box.v0} kind="length" {locale} prefix={t("inspector.prefixH")} label={t("inspector.height")} min={1e-6} testid="size-h" onCommit={(v) => resize("h", v)} onScrub={(v) => resize("h", v, true)} />
            </div>
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.rotation")}</span>
            <UnitInput value={selected.transform.rotation} kind="angle" {locale} label={t("inspector.rotation")} testid="rotation" onCommit={(v) => rotate(v)} />
          </div>
        </div>
      </div>
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.material")}
        </button>
        <div class="section-body">
          <Select
            value={selected.material}
            options={materialOptions}
            label={t("inspector.material")}
            testid="material"
            onchange={(m) => selected && onCommand({ type: "updateShape", id: selected.id, changes: { material: m } })}
          />
          {#if material}
            <div class="ed-prop"><span>λ</span><b>{formatQuantity(material.k, "W/(m·K)", locale, material.k < 10 ? 2 : 0)}</b></div>
            <div class="ed-prop"><span>ρ</span><b>{formatQuantity(material.rho, "kg/m³", locale, 0)}</b></div>
            <div class="ed-prop"><span>c<sub>p</sub></span><b>{formatQuantity(material.cp, "J/(kg·K)", locale, 0)}</b></div>
            {#if material.phase === "solid"}
              {@const eps = materialEmissivity(selected.material, material)}
              {@const dflt = material.emissivity === undefined && eps === DEFAULT_EMISSIVITY}
              <div class="ed-prop" data-testid="material-eps" title={dflt ? t("inspector.epsDefault") : undefined}><span>ε</span><b>{formatNumber(eps, locale, 2)}{dflt ? " *" : ""}</b></div>
              {@const sol = materialSolar(selected.material, material)}
              <div class="ed-prop" data-testid="material-solar" title={t("inspector.solarHint")}><span>α<sub>s</sub> / τ<sub>s</sub></span><b>{formatNumber(sol.absorptance, locale, 2)} / {formatNumber(sol.transmittance, locale, 2)}</b></div>
            {/if}
          {/if}
          <button class="btn btn--ghost btn--sm lib-link" type="button" data-testid="open-library" onclick={() => selected && onOpenLibrary({ kind: "shape", id: selected.id })}>
            <Icon name="library" />{t("inspector.openLibrary")}
          </button>
        </div>
      </div>
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.thermal")}
        </button>
        <div class="section-body">
          <div class="segmented role-seg" role="group" aria-label={t("inspector.roleLabel")}>
            <button type="button" aria-pressed={selected.role.kind === "none"} data-testid="role-none" onclick={() => setRole("none")}>{t("inspector.roleNone")}</button>
            <button type="button" aria-pressed={selected.role.kind === "heater"} data-testid="role-heater" onclick={() => setRole("heater")}>{t("inspector.roleHeater")}</button>
            <button type="button" aria-pressed={selected.role.kind === "fixed"} data-testid="role-fixed" onclick={() => setRole("fixed")}>{t("inspector.roleFixed")}</button>
            <button type="button" aria-pressed={selected.role.kind === "fan"} data-testid="role-fan" onclick={() => setRole("fan")}>{t("inspector.roleFan")}</button>
          </div>
          {#if selected.role.kind === "heater"}
            <div class="field-row">
              <span class="label">{t("inspector.power")}</span>
              <NumSlider value={selected.role.power} max={powerMax} kind="power" unit={units.power} {depth} {locale} label={t("inspector.power")} testid="power" onCommit={(v) => roleValue(v)} onScrub={(v) => roleValue(v, true)} />
            </div>
            <div class="help per-depth">
              {units.power === "W"
                ? t("inspector.perDepthTotal", { d: formatQuantity(depth, "m", locale, 2) })
                : t("inspector.perDepth")}
            </div>
            {@const th = selected.role.thermostat}
            <div class="field-row">
              <span class="label">{t("thermostat.label")}</span>
              <div class="segmented" role="group" aria-label={t("thermostat.label")} data-testid="thermostat">
                <button type="button" aria-pressed={!th} data-testid="thermostat-off" onclick={() => th && setThermostat(null)}>{t("inspector.flowOff")}</button>
                <button type="button" aria-pressed={th?.mode === "onOff"} data-testid="thermostat-onoff" disabled={tempSensors.length === 0} onclick={() => setThermostat(thermostatWithMode("onOff", th, tempSensors[0]?.id ?? ""))}>{t("thermostat.onOff")}</button>
                <button type="button" aria-pressed={th?.mode === "pi"} data-testid="thermostat-pi" disabled={tempSensors.length === 0} onclick={() => setThermostat(thermostatWithMode("pi", th, tempSensors[0]?.id ?? ""))}>{t("thermostat.pi")}</button>
              </div>
            </div>
            {#if tempSensors.length === 0 && !th}
              <p class="help" data-testid="thermostat-no-sensor">{t("thermostat.noSensor")}</p>
            {:else if th}
                <div class="field-row"><span class="label">{t("thermostat.sensor")}</span>
                  <Select value={th.sensor} options={sensorOptions} label={t("thermostat.sensor")} testid="thermostat-sensor" onchange={(v) => setThermostat({ ...th, sensor: v })} />
                </div>
                <div class="field-row"><span class="label">{t("thermostat.setpoint")}</span>
                  <UnitInput value={th.setpoint} kind="temperature" unit={units.temperature} {locale} label={t("thermostat.setpoint")} testid="thermostat-setpoint" onCommit={(v) => setThermostat({ ...th, setpoint: v })} />
                </div>
                {#if th.mode === "onOff"}
                  <div class="field-row"><span class="label" title={t("thermostat.hysteresisLong")}>{t("thermostat.hysteresis")}</span>
                    <NumberInput value={th.hysteresis} unit="K" {locale} digits={1} min={1e-3} label={t("thermostat.hysteresis")} testid="thermostat-hysteresis" onCommit={(v) => setThermostat({ ...th, hysteresis: v })} />
                  </div>
                {:else}
                  <div class="field-row"><span class="label">K<sub>p</sub></span>
                    <NumberInput value={th.kp} unit="1/K" {locale} digits={2} min={1e-6} label={t("thermostat.kp")} testid="thermostat-kp" onCommit={(v) => setThermostat({ ...th, kp: v })} />
                  </div>
                  <div class="field-row"><span class="label">T<sub>i</sub></span>
                    <NumberInput value={th.ti} unit="s" {locale} digits={0} min={1e-3} label={t("thermostat.ti")} testid="thermostat-ti" onCommit={(v) => setThermostat({ ...th, ti: v })} />
                  </div>
                {/if}
              <p class="help">{t(th.mode === "onOff" ? "thermostat.onOffHint" : "thermostat.piHint")}</p>
            {/if}
          {:else if selected.role.kind === "fixed"}
            <div class="field-row">
              <span class="label">{t("inspector.temperature")}</span>
              <UnitInput value={selected.role.temperature} kind="temperature" unit={units.temperature} {locale} label={t("inspector.temperature")} testid="fixed-temp" onCommit={(v) => roleValue(v)} />
            </div>
          {:else if selected.role.kind === "fan"}
            <div class="field-row">
              <span class="label">{t("inspector.fanSpeed")}</span>
              <UnitInput value={selected.role.speed} kind="velocity" {locale} digits={2} label={t("inspector.fanSpeed")} testid="fan-speed" onCommit={(v) => roleValue(v)} />
            </div>
            <p class="help">{doc.flow ? t("inspector.fanHint") : t("inspector.fanNoFlow")}</p>
          {/if}
          <div class="field-row">
            <span class="label">{t("inspector.initialTemp")}</span>
            <UnitInput
              value={selected.initialTemperature ?? doc.initialTemperature}
              kind="temperature"
              unit={units.temperature}
              {locale}
              label={t("inspector.initialTemp")}
              testid="initial-temp"
              onCommit={(v) => selected && onCommand({ type: "updateShape", id: selected.id, changes: { initialTemperature: v } })}
            />
          </div>
        </div>
      </div>
    {:else}
      <div class="ed-empty">
        <Icon name="select" />
        <b>{t("inspector.objectEmpty")}</b>
        <span>{t("inspector.objectEmptyHint")}</span>
      </div>
    {/if}
  </div>
  {#if tab === "object" && (selected || selectedSensor)}
    <div class="ed-insp-foot">
      <span class="help">{t("inspector.editHint")}</span>
      <button class="btn btn--danger btn--sm" type="button" data-testid="delete-shape" onclick={onDelete}>
        <Icon name="trash" />{t("inspector.delete")}
      </button>
    </div>
  {/if}
</aside>

<style>
  .ed-insp-body {
    display: flex;
    flex-direction: column;
    overflow: auto;
  }
  .help {
    margin: 0;
  }
  .role-seg {
    justify-self: stretch;
    display: grid;
    grid-template-columns: 1fr 1.3fr 1.2fr;
  }
  .role-seg button {
    justify-content: center;
  }
  .lib-link {
    justify-self: start;
    color: var(--accent-text);
  }
  .bg-row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: var(--space-1);
  }
  .per-depth {
    padding-left: calc(96px + var(--space-2));
    margin-top: calc(-1 * var(--space-1));
  }
</style>
