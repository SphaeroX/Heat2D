<script lang="ts">
// Inspector (docs/design.md, „Inspector-Inhalte“): Tab Objekt (Name, Geometrie in mm/°, Material,
// thermische Rolle) und Tab Szene (Feldgröße, Auflösung, Schritte je Bild). Jede Änderung ist ein
// Kommando (onCommand); Scrubben/Slider zeigen Zwischenstände (onPreview) ohne Historie.
import { materialEmissivity, materialSolar } from "../../core/materials/library";
import { flowingFluid, isAirMass, restingFluidShapes } from "../../core/scene/air-mass";
import type { Command } from "../../core/scene/commands";
import { dissolveContainer, expandScene, fillLevel } from "../../core/scene/container";
import type { FilletMode } from "../../core/scene/fillet";
import { shapeArea, shapeBounds } from "../../core/scene/geometry";
import { GRAVITY_PRESETS, sceneGravity } from "../../core/scene/gravity";
import { LOCK_ALL, LOCK_KINDS, type LockKind, shapeLock } from "../../core/scene/lock";
import { edgeCount, edgeSegment, normalizeAngle, outletLocalAngle } from "../../core/scene/outlet";
import { mapPath } from "../../core/scene/path";
import {
  type Annotation,
  type BoundarySpec,
  DEFAULT_EMISSIVITY,
  type FlowBoundary,
  type Gravity,
  type Material,
  type RadiationBoundary,
  type SceneDocument,
  type Sensor,
  type Shape,
  type Side,
  type SunSettings,
  sceneDepth,
  type Thermostat,
} from "../../core/scene/types";
import { toUnit } from "../../core/units/units";
import { dewPoint, mixingRatio, P_STD, relativeHumidity, specificHumidity } from "../../sim/humidity";
import type { DisplayUnits } from "../display-units";
import { labelAnnotation } from "../editor/annotations";
import { ambientChanges, BOUNDARY_TYPES, type BoundaryType, boundaryWithType } from "../editor/boundary";
import { containerChange, makeContainerCommand } from "../editor/container";
import {
  defaultFlow,
  FLOW_BOUNDARY_TYPES,
  type FlowBoundaryType,
  flowBoundaryWithType,
  hasInflowState,
  withInflowState,
} from "../editor/flow";
import {
  type GravityPresetId,
  gravityPresetOf,
  gravityWithKind,
  gravityWithMagnitude,
  gravityWithPreset,
} from "../editor/gravity";
import { type MaterialTarget, setAppearanceCommand } from "../editor/materials";
import {
  defaultRadiation,
  RADIATION_BOUNDARY_TYPES,
  type RadiationBoundaryType,
  radiationBoundaryWithType,
} from "../editor/radiation";
import { localBox, type ShapeAction } from "../editor/shape-ops";
import { defaultSun, temperatureSensors, thermostatWithMode } from "../editor/sun-thermostat";
import type { MessageKey } from "../i18n/de";
import { formatInteger, formatNumber, formatQuantity } from "../i18n/format";
import type { Locale, Translate } from "../i18n/translate";
import type { IconName } from "../icons";
import AnnotationInspector from "./AnnotationInspector.svelte";
import BoundaryProfile from "./BoundaryProfile.svelte";
import BrushPanel from "./BrushPanel.svelte";
import DepthLoss from "./DepthLoss.svelte";
import Icon from "./Icon.svelte";
import MaterialAppearance from "./MaterialAppearance.svelte";
import NumberInput from "./NumberInput.svelte";
import NumSlider from "./NumSlider.svelte";
import ParticlePanel from "./ParticlePanel.svelte";
import Select from "./Select.svelte";
import ShadePanel from "./ShadePanel.svelte";
import SourceProfile from "./SourceProfile.svelte";
import Switch from "./Switch.svelte";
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
  onConvertImage = undefined,
  onTraceImage = undefined,
  onScaleImage = undefined,
  onGridSize,
  onDelete,
  units,
  onUnits,
  history = undefined,
  onOpenLibrary,
  selectedSensor = null,
  selectedAnnotation = null,
  sensorValue = "–",
  selectionCount = 1,
  nodeMode = false,
  nodeSelection = { node: null, segment: null },
  onShapeAction = () => {},
  onFillet = () => {},
  onSmooth = () => {},
  outletPicking = false,
  onOutletPick = () => {},
  brush = null,
  onBrush = () => {},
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
  /** SVG-Bild in Körper umwandeln (Task_44) */
  onConvertImage?: ((a: Annotation & { kind: "image" }) => void) | undefined;
  onTraceImage?: ((a: Annotation & { kind: "image" }) => void) | undefined;
  /** Maßstab über Bezugsmaß eines Bilds starten (Task_76) */
  onScaleImage?: ((id: string) => void) | undefined;
  onGridSize: (n: number) => void;
  onDelete: () => void;
  /** Anzeigeeinheiten (Einstellung) */
  units: DisplayUnits;
  onUnits: (u: DisplayUnits) => void;
  /** Verlaufsspeicher (Task_26, Browser-Einstellung) */
  history?:
    | { value: string; options: { value: string; label: string }[]; onChange: (v: string) => void }
    | undefined;
  onOpenLibrary: (target: MaterialTarget) => void;
  /** ausgewählter Sensor (Task_09; statt einer Form) und sein angezeigter Wert */
  selectedSensor?: Sensor | null;
  /** ausgewähltes Feldobjekt (Task_34) */
  selectedAnnotation?: Annotation | null;
  sensorValue?: string;
  /** Task_23: Anzahl ausgewählter Formen (≥ 2: Verbinden), Knotenmodus, Aktionen auf der Form */
  selectionCount?: number;
  nodeMode?: boolean;
  nodeSelection?: {
    node: readonly number[] | null;
    segment: readonly number[] | null;
    nodes?: readonly (readonly number[])[];
  };
  onShapeAction?: (a: ShapeAction) => void;
  /** Ecken abrunden (Task_74): Radius bzw. Abstand in m; preview = nur Vorschau, size null = Vorschau aus */
  onFillet?: (size: number | null, mode: FilletMode, preview: boolean) => void;
  /** Kontur glätten (Task_80): Toleranz (null = Vorschau beenden), Ecken scharf, Vorschau */
  onSmooth?: (tolerance: number | null, corners: boolean, preview: boolean) => void;
  /** Task_30: Modus „Austrittsfläche im Feld wählen“ aktiv bzw. umschalten */
  outletPicking?: boolean;
  onOutletPick?: (on: boolean) => void;
  /** Wärmetropfer (Task_35): Einstellungen, solange das Werkzeug „Wärme“ aktiv ist (sonst null) */
  brush?: { radius: number; power: number } | null;
  onBrush?: (b: { radius: number; power: number }) => void;
} = $props();

const SENSOR_KIND: Record<Sensor["kind"], { icon: IconName; key: MessageKey; hint: MessageKey }> = {
  thermometer: { icon: "thermo", key: "sensor.thermometer", hint: "inspector.thermoHint" },
  heatFlux: { icon: "flux", key: "sensor.heatFlux", hint: "inspector.normalHint" },
  areaMean: { icon: "area", key: "sensor.areaMean", hint: "inspector.areaHint" },
  anemometer: { icon: "anemo", key: "sensor.anemometer", hint: "inspector.anemoHint" },
  volumeFlow: { icon: "vflow", key: "sensor.volumeFlow", hint: "inspector.vflowHint" },
  markerMean: { icon: "marker", key: "sensor.markerMean", hint: "inspector.markerHint" },
  hygrometer: { icon: "hygro", key: "sensor.hygrometer", hint: "inspector.hygroHint" },
};
const HYGRO_MEASURES = ["relative", "mixingRatio", "dewPoint"] as const;
function sensorChange(changes: Record<string, number | string | null>, preview = false) {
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
const hasParticleObjects = $derived((doc.particles?.length ?? 0) + (doc.particleFeeders?.length ?? 0) > 0);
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
  return formatQuantity(toUnit(T, "temperature", units.temperature), units.temperature, locale, 1);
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
// Behälterfüllungen zählen mit (Task_31)
const fluidKeys = $derived(
  [...new Set([doc.background.material, ...expandScene(doc).shapes.map((s) => s.material)])].filter(
    (k) => doc.materials[k]?.phase === "fluid",
  ),
);
const sceneFluidKey = $derived(fluidKeys[0]);
const flowFluidOptions = $derived(fluidKeys.map((k) => ({ value: k, label: doc.materials[k]?.name ?? k })));
// Luftfeuchte (Task_61): Umgebung (Außenluft, Einströmzustand) und je Luftmasse, gespeichert als rel. Feuchte
const DEFAULT_AMBIENT_HUMIDITY = 0.5;
function setHumidity(on: boolean) {
  if (!doc.flow) return;
  const { humidity: _old, ...rest } = doc.flow;
  onCommand({
    type: "updateScene",
    changes: { flow: on ? { ...rest, humidity: { ambient: DEFAULT_AMBIENT_HUMIDITY } } : rest },
  });
}
function setAmbientHumidity(phi: number) {
  if (!doc.flow?.humidity) return;
  onCommand({
    type: "updateScene",
    changes: {
      flow: { ...doc.flow, humidity: { ...doc.flow.humidity, ambient: Math.min(1, Math.max(0, phi)) } },
    },
  });
}
/** Wasserbeladung (g/kg) und Taupunkt (K) zu rel. Feuchte φ bei T */
function humidityState(T: number, phi: number): string {
  const p = doc.flow?.humidity?.pressure ?? P_STD;
  const q = specificHumidity(T, phi, p);
  return t("inspector.humidityState", {
    x: formatQuantity(mixingRatio(q) * 1000, "g/kg", locale, 2),
    td: formatTemp(dewPoint(q, p)),
  });
}
/** rel. Feuchte einer Luftmasse: eigene Angabe, sonst die Umgebungsfeuchte (gleiches q) bei ihrer Temperatur */
function airHumidity(s: Shape): number {
  const h = doc.flow?.humidity;
  if (!h) return 0;
  if (s.initialHumidity !== undefined) return s.initialHumidity;
  const p = h.pressure ?? P_STD;
  return relativeHumidity(
    s.initialTemperature ?? doc.initialTemperature,
    specificHumidity(doc.initialTemperature, h.ambient, p),
    p,
  );
}

function setFlowFluid(key: string) {
  if (!doc.flow) return;
  const { fluid: _old, ...rest } = doc.flow;
  const auto = key === fluidKeys[0];
  onCommand({ type: "updateScene", changes: { flow: auto ? rest : { ...rest, fluid: key } } });
}

// Behälter (Task_31): Wand, offen, Füllung, Leerraum, Auflösen – je ein Kommando
/** Sonnenfunktionen der Form (Task_40) */
function setSolar(changes: {
  heliostat?: { x: number; y: number } | null;
  photovoltaic?: { efficiency: number } | null;
}) {
  if (selected) onCommand({ type: "updateShape", id: selected.id, changes });
}
let containerRejected = $state(false);
function setContainer(patch: Parameters<typeof containerChange>[1]) {
  if (!selected) return;
  const cmd = containerChange(selected, patch);
  containerRejected = !cmd;
  if (cmd) onCommand(cmd);
}
function toggleContainer(on: boolean) {
  if (!selected || on === !!selected.container) return;
  containerRejected = false;
  onCommand(
    on
      ? makeContainerCommand(doc, selected, locale)
      : { type: "updateShape", id: selected.id, changes: { container: null } },
  );
}
function setFillMaterial(key: string) {
  const c = selected?.container;
  if (!c) return;
  setContainer({ fill: key === "" ? undefined : { ...(c.fill ?? {}), material: key } });
}
function dissolve() {
  if (!selected) return;
  const cmd = dissolveContainer(doc, selected.id, {
    wall: t("container.partWall"),
    fill: t("container.partFill"),
    empty: t("container.partEmpty"),
  });
  if (cmd) onCommand(cmd);
}
function setFlowBoundary(side: Side, b: FlowBoundary) {
  if (!doc.flow) return;
  // übrige Strömungseinstellungen (Fluid, Tracer, Feuchte) bleiben erhalten
  onCommand({
    type: "updateScene",
    changes: { flow: { ...doc.flow, boundary: { ...doc.flow.boundary, [side]: b } } },
  });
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
  path: { icon: "spline", key: "shape.path" },
};

let nameDraft = $state<string | null>(null);
// Ecken abrunden (Task_74): Radius bzw. Fasenabstand und Art bleiben über Formwechsel erhalten
let filletSize = $state(0.005);
let filletMode = $state<FilletMode>("round");
const filletNodes = $derived(nodeMode ? (nodeSelection.nodes?.length ?? 0) : 0);
// Kontur glätten (Task_80): Toleranz je Form (Standard 0,3 % der längeren Seite, auf eine Stelle gerundet)
let smoothSet = $state<{ id: string; v: number } | null>(null);
let smoothCorners = $state(true);
const smoothTol = $derived.by(() => {
  if (!selected) return 0.001;
  if (smoothSet?.id === selected.id) return smoothSet.v;
  const b = shapeBounds(selected);
  const v = 0.003 * Math.max(b.x1 - b.x0, b.y1 - b.y0);
  if (!(v > 0)) return 0.001;
  const e = 10 ** Math.floor(Math.log10(v));
  return Math.round(v / e) * e;
});
const box = $derived(selected ? localBox(selected) : null);
const material = $derived(selected ? doc.materials[selected.material] : undefined);
const materialOptions = $derived(
  Object.entries(doc.materials)
    .map(([id, m]) => ({ value: id, label: m.name }))
    .sort((a, b) => a.label.localeCompare(b.label, locale)),
);
const fillOptions = $derived([{ value: "", label: t("container.fillNone") }, ...materialOptions]);
const emptyOptions = $derived([{ value: "", label: t("container.emptyBackground") }, ...materialOptions]);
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

// Sperren (Task_27): gesperrte Felder schreibgeschützt; Stufen Größe, Lage, Drehung, Alles
const lock = $derived(selected ? shapeLock(selected) : { size: false, position: false, rotation: false });
const lockedAll = $derived(lock.size && lock.position && lock.rotation);
function setLock(k: LockKind | "all") {
  if (!selected) return;
  const next = k === "all" ? (lockedAll ? {} : { ...LOCK_ALL }) : { ...lock, [k]: !lock[k] };
  onCommand({ type: "updateShape", id: selected.id, changes: { locked: next } });
}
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
  } else if (g.kind === "path") {
    const cu = (box.u0 + box.u1) / 2;
    const cv = (box.v0 + box.v1) / 2;
    const s = axis === "w" ? v / (box.u1 - box.u0) : v / (box.v1 - box.v0);
    geometry = mapPath(
      g,
      (u, w) => (axis === "w" ? [cu + (u - cu) * s, w] : [u, cv + (w - cv) * s]),
      axis === "w" ? s : 1,
      axis === "w" ? 1 : s,
    );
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
        ? { ...r, temperature: v }
        : r.kind === "fan"
          ? { ...r, speed: v }
          : r;
  const cmd: Command = { type: "updateShape", id: selected.id, changes: { role } };
  preview ? onPreview(cmd) : onCommand(cmd);
}
// Austritt eines Ventilators (Task_30): Kante, Winkel (Eingabe in Feldrichtung, gespeichert lokal), Umkehren
const RECT_EDGE_KEY: readonly MessageKey[] = [
  "fan.edgeRight",
  "fan.edgeTop",
  "fan.edgeLeft",
  "fan.edgeBottom",
];
const outletOptions = $derived.by(() => {
  if (selected?.role.kind !== "fan") return [];
  const g = selected.geometry;
  const opts: { value: string; label: string }[] = [{ value: "default", label: t("fan.outletDefault") }];
  const n = edgeCount(g);
  for (let i = 0; i < n; i++)
    if (edgeSegment(g, i))
      opts.push({
        value: `e${i}`,
        label: g.kind === "rect" ? t(RECT_EDGE_KEY[i] as MessageKey) : t("fan.edgeN", { n: i + 1 }),
      });
  opts.push({ value: "angle", label: t("fan.outletAngle") });
  return opts;
});
const outletValue = $derived.by(() => {
  if (selected?.role.kind !== "fan") return "default";
  const o = selected.role.outlet;
  return !o ? "default" : "edge" in o ? `e${o.edge}` : "angle";
});
function setFanRole(role: Shape["role"]) {
  if (!selected) return;
  onCommand({ type: "updateShape", id: selected.id, changes: { role } });
}
function setOutletChoice(v: string) {
  if (selected?.role.kind !== "fan") return;
  const { outlet: old, ...rest } = selected.role;
  if (v === "default") setFanRole(rest);
  else if (v === "angle")
    setFanRole({ ...rest, outlet: { angle: outletLocalAngle(selected.geometry, old) } });
  else setFanRole({ ...rest, outlet: { edge: Number(v.slice(1)) } });
}
/** Winkel in Feldrichtung (Drehung + lokal) */
const outletFieldAngle = $derived(
  selected?.role.kind === "fan"
    ? normalizeAngle(selected.transform.rotation + outletLocalAngle(selected.geometry, selected.role.outlet))
    : 0,
);
function setOutletFieldAngle(v: number) {
  if (selected?.role.kind !== "fan") return;
  setFanRole({ ...selected.role, outlet: { angle: normalizeAngle(v - selected.transform.rotation) } });
}
function reverseFan() {
  if (selected?.role.kind !== "fan") return;
  setFanRole({ ...selected.role, speed: -selected.role.speed });
}
// Thermostat einer Wärmequelle (Task_17)
const tempSensors = $derived(temperatureSensors(doc));
const sensorOptions = $derived(tempSensors.map((s) => ({ value: s.id, label: `${s.id} · ${s.name}` })));
function setRoleObject(role: Shape["role"]) {
  if (!selected) return;
  onCommand({ type: "updateShape", id: selected.id, changes: { role } });
}
function setThermostat(th: Thermostat | null) {
  if (selected?.role.kind !== "heater") return;
  const { thermostat: _old, ...rest } = selected.role;
  const role: Shape["role"] = th ? { ...rest, thermostat: th } : rest;
  onCommand({ type: "updateShape", id: selected.id, changes: { role } });
}
// Schwerkraft (Task_32)
const gravity = $derived(sceneGravity(doc));
const gravityPresetOptions = $derived([
  ...GRAVITY_PRESETS.map((p) => ({
    value: p.id as GravityPresetId,
    label: t(`gravity.preset.${p.id}` as MessageKey),
  })),
  { value: "custom" as GravityPresetId, label: t("gravity.preset.custom") },
]);
function setGravity(g: Gravity) {
  onCommand({ type: "updateScene", changes: { gravity: g } });
}
function setGravityPreset(id: GravityPresetId) {
  if (id !== "custom") setGravity(gravityWithPreset(gravity, id));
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
            <UnitInput value={depth} kind="length" unit="m" digits={depth < 0.1 ? 4 : 2} {locale} label={t("inspector.depth")} min={1e-6} testid="depth" onCommit={(v) => onCommand({ type: "updateScene", changes: { depth: v } })} />
          </div>
          <p class="help">{t("inspector.depthHint")}</p>
          <DepthLoss {t} {locale} {units} {doc} {onCommand} />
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
          {#if doc.materials[doc.background.material]}
            <MaterialAppearance
              {t}
              materialKey={doc.background.material}
              material={doc.materials[doc.background.material] as Material}
              materials={doc.materials}
              testid="bg-appearance"
              onChange={(p) => onCommand(setAppearanceCommand(doc, doc.background.material, p))}
            />
          {/if}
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
                    <UnitInput value={b.T} kind="temperature" unit={units.temperature} {locale} label={`${sideName} ${t("boundary.T")}`} testid={`boundary-${side}-T`} onCommit={(v) => setBoundary(side, { ...b, T: v })} />
                  </div>
                  <BoundaryProfile {t} {locale} {units} {b} label={sideName} testid={`boundary-${side}-profile`} vertical={side === "west" || side === "east"} onBoundary={(nb) => setBoundary(side, nb)} />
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
            {#if fluidKeys.length > 1}
              <div class="field-row">
                <span class="label">{t("flow.fluid")}</span>
                <Select value={doc.flow.fluid ?? sceneFluidKey} options={flowFluidOptions} label={t("flow.fluid")} testid="flow-fluid" onchange={setFlowFluid} />
              </div>
            {/if}
            <div class="field-row">
              <span class="label">{t("gravity.label")}</span>
              <Select value={gravityPresetOf(gravity)} options={gravityPresetOptions} label={t("gravity.label")} testid="gravity-preset" onchange={setGravityPreset} />
            </div>
            <div class="field-row"><span class="label">{t("gravity.magnitude")}</span>
              <NumberInput value={gravity.magnitude} unit="m/s²" {locale} digits={2} min={0} label={t("gravity.magnitude")} testid="gravity-magnitude" onCommit={(v) => setGravity(gravityWithMagnitude(gravity, v))} />
            </div>
            <div class="field-row">
              <span class="label">{t("gravity.kind")}</span>
              <div class="segmented" role="group" aria-label={t("gravity.kind")}>
                <button type="button" aria-pressed={gravity.kind === "uniform"} data-testid="gravity-uniform" onclick={() => gravity.kind !== "uniform" && setGravity(gravityWithKind(gravity, "uniform", doc.domain))}>{t("gravity.uniform")}</button>
                <button type="button" aria-pressed={gravity.kind === "radial"} data-testid="gravity-radial" onclick={() => gravity.kind !== "radial" && setGravity(gravityWithKind(gravity, "radial", doc.domain))}>{t("gravity.radial")}</button>
              </div>
            </div>
            {#if gravity.kind === "uniform"}
              {@const g = gravity}
              <div class="field-row"><span class="label">{t("gravity.angle")}</span>
                <UnitInput value={g.angle} kind="angle" {locale} digits={1} label={t("gravity.angle")} testid="gravity-angle" onCommit={(v) => setGravity({ ...g, angle: v })} />
              </div>
            {:else}
              {@const g = gravity}
              <div class="field-row"><span class="label">{t("gravity.centerX")}</span>
                <UnitInput value={g.x} kind="length" {locale} label={t("gravity.centerX")} testid="gravity-x" onCommit={(v) => setGravity({ ...g, x: v })} />
              </div>
              <div class="field-row"><span class="label">{t("gravity.centerY")}</span>
                <UnitInput value={g.y} kind="length" {locale} label={t("gravity.centerY")} testid="gravity-y" onCommit={(v) => setGravity({ ...g, y: v })} />
              </div>
            {/if}
            <p class="help">{t("gravity.hint")}</p>
            <Switch checked={!!doc.flow.humidity} title={t("inspector.humidityHint")} testid="humidity-on" onchange={setHumidity}>{t("inspector.humidity")}</Switch>
            {#if doc.flow.humidity}
              {@const hu = doc.flow.humidity}
              <div class="field-row"><span class="label">{t("inspector.ambientHumidity")}</span>
                <UnitInput value={hu.ambient} kind="fraction" unit="%" {locale} digits={1} min={0} label={t("inspector.ambientHumidity")} testid="humidity-ambient" onCommit={setAmbientHumidity} />
              </div>
              <p class="help" data-testid="humidity-ambient-state">{humidityState(doc.initialTemperature, hu.ambient)}</p>
            {/if}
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
              {#if b.type === "inlet" || b.type === "outlet"}
                {@const own = hasInflowState(b)}
                <div class="bnd-params">
                  <Switch checked={own} title={t("flow.inflowHint")} testid={`flow-${side}-own`} onchange={(on) => setFlowBoundary(side, withInflowState(b, on, doc.initialTemperature, doc.flow?.humidity?.ambient ?? null))}>{t("flow.inflowOwn")}</Switch>
                  {#if own}
                    <div class="field-row"><span class="label">{t("flow.inflowTemperature")}</span>
                      <UnitInput value={b.temperature ?? doc.initialTemperature} kind="temperature" unit={units.temperature} {locale} label={`${sideName} ${t("flow.inflowTemperature")}`} testid={`flow-${side}-temperature`} onCommit={(v) => setFlowBoundary(side, { ...b, temperature: v })} />
                    </div>
                    {#if doc.flow.humidity}
                      {@const phi = b.humidity ?? doc.flow.humidity.ambient}
                      <div class="field-row"><span class="label">{t("flow.inflowHumidity")}</span>
                        <UnitInput value={phi} kind="fraction" unit="%" {locale} digits={1} min={0} label={`${sideName} ${t("flow.inflowHumidity")}`} testid={`flow-${side}-humidity`} onCommit={(v) => setFlowBoundary(side, { ...b, humidity: Math.min(1, Math.max(0, v)) })} />
                      </div>
                      <p class="help" data-testid={`flow-${side}-humidity-state`}>{humidityState(b.temperature ?? doc.initialTemperature, phi)}</p>
                    {/if}
                  {/if}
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
      {#if (doc.sunShades?.length ?? 0) > 0}
        <div class="section" data-testid="shade-section">
          <button class="section-head" type="button" aria-expanded="true">
            <Icon name="chevDown" extra="chev" />{t("shades.section")}
          </button>
          <div class="section-body">
            <ShadePanel {t} {locale} {doc} {onCommand} />
          </div>
        </div>
      {/if}
      {#if hasParticleObjects}
        <div class="section" data-testid="particle-section">
          <button class="section-head" type="button" aria-expanded="true">
            <Icon name="chevDown" extra="chev" />{t("particles.section")}<span class="trail">mm</span>
          </button>
          <div class="section-body">
            <ParticlePanel {t} {locale} {doc} {onCommand} />
          </div>
        </div>
      {/if}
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
              <button type="button" aria-pressed={units.temperature === "°F"} data-testid="unit-fahrenheit" onclick={() => onUnits({ ...units, temperature: "°F" })}>°F</button>
            </div>
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.unitPower")}</span>
            <div class="segmented ed-units" role="group" aria-label={t("inspector.unitPower")}>
              <button type="button" aria-pressed={units.power === "W/m"} data-testid="unit-wpm" onclick={() => onUnits({ ...units, power: "W/m" })}>W/m</button>
              <button type="button" aria-pressed={units.power === "W"} data-testid="unit-w" onclick={() => onUnits({ ...units, power: "W" })}>W</button>
            </div>
          </div>
          {#if history}
            {@const h = history}
            <div class="field-row">
              <span class="label">{t("history.budget")}</span>
              <Select value={h.value} options={h.options} label={t("history.budget")} testid="history-budget" onchange={(v) => h.onChange(v)} />
            </div>
          {/if}
        </div>
      </div>
    {:else if brush}
      <BrushPanel {t} {locale} {units} {depth} {brush} {onBrush} />
    {:else if selectedAnnotation}
      <AnnotationInspector {t} {locale} {doc} annotation={selectedAnnotation} {onCommand} {onPreview} onConvert={onConvertImage} onTrace={onTraceImage} onScale={onScaleImage} />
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
          {#if ss.kind === "heatFlux" || ss.kind === "volumeFlow"}
            <div class="field-row">
              <span class="label">{t("inspector.length")}</span>
              <UnitInput value={ss.length} kind="length" {locale} label={t("inspector.length")} min={1e-6} testid="sensor-length" onCommit={(v) => sensorChange({ length: v })} onScrub={(v) => sensorChange({ length: v }, true)} />
            </div>
            <div class="field-row">
              <span class="label">{t("inspector.normal")}</span>
              <UnitInput value={ss.angle} kind="angle" {locale} label={t("inspector.normal")} testid="sensor-angle" onCommit={(v) => sensorChange({ angle: Math.atan2(Math.sin(v), Math.cos(v)) })} />
            </div>
          {:else if ss.kind === "areaMean" || ss.kind === "markerMean" || ss.kind === "hygrometer"}
            {#if ss.kind === "hygrometer"}
              <div class="field-row">
                <span class="label">{t("inspector.hygroMeasure")}</span>
                <Select
                  value={ss.measure ?? "relative"}
                  options={HYGRO_MEASURES.map((m) => ({ value: m, label: t(`hygro.${m}`) }))}
                  label={t("inspector.hygroMeasure")}
                  testid="sensor-measure"
                  onchange={(m) => sensorChange({ measure: m === "relative" ? null : m })}
                />
              </div>
            {/if}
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
      {@const g = selected.geometry}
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
        {#if lock.size || lock.position || lock.rotation}
          <span class="badge badge--outline" data-testid="lock-badge" role="img" title={t("lock.badge")} aria-label={t("lock.badge")}><Icon name="lock" /></span>
        {/if}
      </div>
      <div class="section">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("inspector.geometry")}<span class="trail">mm</span>
        </button>
        <div class="section-body">
          <div class="field-row">
            <span class="label">{t("inspector.position")}</span>
            <div class="ed-pair">
              <UnitInput value={selected.transform.x} kind="length" {locale} prefix="X" label="X" testid="pos-x" disabled={lock.position} onCommit={(v) => move("x", v)} onScrub={(v) => move("x", v, true)} />
              <UnitInput value={selected.transform.y} kind="length" {locale} prefix="Y" label="Y" testid="pos-y" disabled={lock.position} onCommit={(v) => move("y", v)} onScrub={(v) => move("y", v, true)} />
            </div>
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.size")}</span>
            <div class="ed-pair">
              <UnitInput value={box.u1 - box.u0} kind="length" {locale} prefix={t("inspector.prefixW")} label={t("inspector.width")} min={1e-6} testid="size-w" disabled={lock.size} onCommit={(v) => resize("w", v)} onScrub={(v) => resize("w", v, true)} />
              <UnitInput value={box.v1 - box.v0} kind="length" {locale} prefix={t("inspector.prefixH")} label={t("inspector.height")} min={1e-6} testid="size-h" disabled={lock.size} onCommit={(v) => resize("h", v)} onScrub={(v) => resize("h", v, true)} />
            </div>
          </div>
          <div class="field-row">
            <span class="label">{t("inspector.rotation")}</span>
            <UnitInput value={selected.transform.rotation} kind="angle" {locale} label={t("inspector.rotation")} testid="rotation" disabled={lock.rotation} onCommit={(v) => rotate(v)} />
          </div>
          <div class="field-row">
            <span class="label">{t("lock.label")}</span>
            <div class="segmented ed-lock" role="group" aria-label={t("lock.label")}>
              {#each LOCK_KINDS as k (k)}
                <button type="button" aria-pressed={lock[k]} data-testid="lock-{k}" onclick={() => setLock(k)}>{t(`lock.${k}`)}</button>
              {/each}
              <button type="button" aria-pressed={lockedAll} data-testid="lock-all" title={t("lock.all")} aria-label={t("lock.all")} onclick={() => setLock("all")}><Icon name={lockedAll ? "lock" : "unlock"} /></button>
            </div>
          </div>
          {#if lock.size || lock.position || lock.rotation}
            <p class="help" data-testid="lock-hint">{t("lock.hint")}</p>
          {/if}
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
          {#if restingFluidShapes(doc).includes(selected.id)}
            {@const flowing = flowingFluid(doc)}
            <p class="help" data-testid="resting-fluid">{t("inspector.restingFluid")}</p>
            {#if flowing}
              <button class="btn btn--ghost btn--sm" type="button" data-testid="make-flowing" onclick={() => selected && onCommand({ type: "updateShape", id: selected.id, changes: { material: flowing } })}>
                {t("inspector.makeFlowing", { name: doc.materials[flowing]?.name ?? flowing })}
              </button>
            {/if}
          {/if}
          {#if doc.flow && isAirMass(doc, selected)}
            <Switch checked={selected.marked === true} title={t("inspector.markAirHint")} testid="mark-air" onchange={(v) => selected && onCommand({ type: "updateShape", id: selected.id, changes: { marked: v } })}>{t("inspector.markAir")}</Switch>
            {#if doc.flow.humidity}
              {@const phi = airHumidity(selected)}
              <div class="field-row"><span class="label">{t("inspector.airHumidity")}</span>
                <UnitInput value={phi} kind="fraction" unit="%" {locale} digits={1} min={0} label={t("inspector.airHumidity")} testid="air-humidity" onCommit={(v) => selected && onCommand({ type: "updateShape", id: selected.id, changes: { initialHumidity: Math.min(1, Math.max(0, v)) } })} />
              </div>
              <p class="help" data-testid="air-humidity-state">{humidityState(selected.initialTemperature ?? doc.initialTemperature, phi)}</p>
            {/if}
          {/if}
          {#if material}
            <MaterialAppearance
              {t}
              materialKey={selected.material}
              {material}
              materials={doc.materials}
              onChange={(p) => selected && onCommand(setAppearanceCommand(doc, selected.material, p))}
            />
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
            <button type="button" aria-pressed={selected.role.kind === "fan"} data-testid="role-fan" disabled={!!selected.container} onclick={() => setRole("fan")}>{t("inspector.roleFan")}</button>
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
            <SourceProfile {t} {locale} role={selected.role} {units} onRole={setRoleObject} />
          {:else if selected.role.kind === "fixed"}
            <div class="field-row">
              <span class="label">{t("inspector.temperature")}</span>
              <UnitInput value={selected.role.temperature} kind="temperature" unit={units.temperature} {locale} label={t("inspector.temperature")} testid="fixed-temp" onCommit={(v) => roleValue(v)} />
            </div>
            <SourceProfile {t} {locale} role={selected.role} {units} onRole={setRoleObject} />
          {:else if selected.role.kind === "fan"}
            <div class="field-row">
              <span class="label">{t("inspector.fanSpeed")}</span>
              <UnitInput value={selected.role.speed} kind="velocity" {locale} digits={2} label={t("inspector.fanSpeed")} testid="fan-speed" onCommit={(v) => roleValue(v)} />
            </div>
            <div class="field-row">
              <span class="label">{t("fan.outlet")}</span>
              <Select value={outletValue} options={outletOptions} label={t("fan.outlet")} testid="fan-outlet" onchange={setOutletChoice} />
            </div>
            {#if outletValue === "angle"}
              <div class="field-row">
                <span class="label" title={t("fan.angleLong")}>{t("fan.angle")}</span>
                <UnitInput value={outletFieldAngle} kind="angle" {locale} digits={1} label={t("fan.angle")} testid="fan-outlet-angle" onCommit={setOutletFieldAngle} />
              </div>
            {/if}
            <div class="ed-outlet">
              <button class="btn btn--sm" class:is-active={outletPicking} type="button" aria-pressed={outletPicking} data-testid="fan-outlet-pick" title={t("fan.pickLong")} onclick={() => onOutletPick(!outletPicking)}>{t("fan.pick")}</button>
              <button class="btn btn--sm" type="button" data-testid="fan-reverse" onclick={reverseFan}>{t("fan.reverse")}</button>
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
      {#if selected.role.kind !== "fan"}
        {@const c = selected.container}
        <div class="section" data-testid="container-section">
          <button class="section-head" type="button" aria-expanded="true">
            <Icon name="chevDown" extra="chev" />{t("container.section")}
          </button>
          <div class="section-body">
            <div class="segmented" role="group" aria-label={t("container.section")}>
              <button type="button" aria-pressed={!c} data-testid="container-off" onclick={() => toggleContainer(false)}>{t("container.solid")}</button>
              <button type="button" aria-pressed={!!c} data-testid="container-on" onclick={() => toggleContainer(true)}>{t("container.on")}</button>
            </div>
            {#if c}
              <div class="field-row">
                <span class="label">{t("container.wall")}</span>
                <UnitInput value={typeof c.wallThickness === "number" ? c.wallThickness : Math.min(c.wallThickness.left, c.wallThickness.right, c.wallThickness.bottom, c.wallThickness.top)} kind="length" {locale} min={1e-5} label={t("container.wall")} testid="container-wall" onCommit={(v) => setContainer({ wallThickness: v })} />
              </div>
              {#if typeof c.wallThickness !== "number"}
                <p class="help">{t("container.wallSides")}</p>
              {/if}
              {#if selected.geometry.kind === "rect"}
                <div class="field-row">
                  <span class="label">{t("container.top")}</span>
                  <div class="segmented" role="group" aria-label={t("container.top")}>
                    <button type="button" aria-pressed={!c.open} data-testid="container-closed" onclick={() => c.open && setContainer({ open: false })}>{t("container.closed")}</button>
                    <button type="button" aria-pressed={!!c.open} data-testid="container-open" onclick={() => !c.open && setContainer({ open: true })}>{t("container.open")}</button>
                  </div>
                </div>
              {/if}
              <div class="field-row">
                <span class="label">{t("container.fill")}</span>
                <Select value={c.fill?.material ?? ""} options={fillOptions} label={t("container.fill")} testid="container-fill" onchange={setFillMaterial} />
              </div>
              {#if c.fill}
                {@const f = c.fill}
                <div class="field-row">
                  <span class="label">{t("container.level")}</span>
                  <NumberInput value={fillLevel(c) * 100} unit="%" {locale} digits={0} min={0} max={100} label={t("container.level")} testid="container-level" onCommit={(v) => setContainer({ fill: { ...f, level: Math.min(1, Math.max(0, v / 100)) } })} />
                </div>
                <div class="field-row">
                  <span class="label">{t("container.fillTemp")}</span>
                  <UnitInput value={f.initialTemperature ?? selected.initialTemperature ?? doc.initialTemperature} kind="temperature" unit={units.temperature} {locale} label={t("container.fillTemp")} testid="container-fill-temp" onCommit={(v) => setContainer({ fill: { ...f, initialTemperature: v } })} />
                </div>
              {/if}
              {#if !c.open && fillLevel(c) < 1}
                <div class="field-row">
                  <span class="label">{t("container.empty")}</span>
                  <Select value={c.emptyMaterial ?? ""} options={emptyOptions} label={t("container.empty")} testid="container-empty" onchange={(v) => setContainer({ emptyMaterial: v === "" ? undefined : v })} />
                </div>
              {/if}
              {#if containerRejected}
                <p class="help help--error" role="alert" data-testid="container-rejected">{t("container.tooThick")}</p>
              {/if}
              <div class="ed-outlet">
                <button class="btn btn--sm" type="button" data-testid="container-dissolve" title={t("container.dissolveLong")} onclick={dissolve}>{t("container.dissolve")}</button>
              </div>
              <p class="help">{t("container.hint")}</p>
            {/if}
          </div>
        </div>
      {/if}
      {#if doc.sun || selected.heliostat || selected.photovoltaic}
        {@const h = selected.heliostat}
        {@const pv = selected.photovoltaic}
        {@const sm = doc.materials[selected.material]}
        <div class="section" data-testid="solar-section">
          <button class="section-head" type="button" aria-expanded="true">
            <Icon name="chevDown" extra="chev" />{t("solar.section")}
          </button>
          <div class="section-body">
            <div class="field-row">
              <span class="label" title={t("solar.heliostatLong")}>{t("solar.heliostat")}</span>
              <div class="segmented" role="group" aria-label={t("solar.heliostat")}>
                <button type="button" aria-pressed={!h} data-testid="heliostat-off" onclick={() => h && setSolar({ heliostat: null })}>{t("inspector.flowOff")}</button>
                <button type="button" aria-pressed={!!h} data-testid="heliostat-on" onclick={() => !h && setSolar({ heliostat: { x: doc.domain.width / 2, y: 0.9 * doc.domain.height } })}>{t("solar.on")}</button>
              </div>
            </div>
            {#if h}
              <div class="field-row ed-solar-target">
                <span class="label">{t("solar.target")}</span>
                <UnitInput value={h.x} kind="length" {locale} prefix="x" label={`${t("solar.target")} x`} testid="heliostat-x" onCommit={(v) => setSolar({ heliostat: { x: v, y: h.y } })} />
                <UnitInput value={h.y} kind="length" {locale} prefix="y" label={`${t("solar.target")} y`} testid="heliostat-y" onCommit={(v) => setSolar({ heliostat: { x: h.x, y: v } })} />
              </div>
              {#if !sm?.solarSpecular}
                <p class="help" data-testid="heliostat-nomirror">{t("solar.noMirror")}</p>
              {/if}
            {/if}
            <div class="field-row">
              <span class="label" title={t("solar.pvLong")}>{t("solar.pv")}</span>
              <div class="segmented" role="group" aria-label={t("solar.pv")}>
                <button type="button" aria-pressed={!pv} data-testid="pv-off" onclick={() => pv && setSolar({ photovoltaic: null })}>{t("inspector.flowOff")}</button>
                <button type="button" aria-pressed={!!pv} data-testid="pv-on" onclick={() => !pv && setSolar({ photovoltaic: { efficiency: 0.18 } })}>{t("solar.on")}</button>
              </div>
            </div>
            {#if pv}
              <div class="field-row">
                <span class="label">{t("solar.efficiency")}</span>
                <NumberInput value={pv.efficiency} {locale} min={0} max={1} label={t("solar.efficiency")} testid="pv-eta" onCommit={(v) => setSolar({ photovoltaic: { efficiency: v } })} />
              </div>
            {/if}
            <p class="help">{t("solar.hint")}</p>
          </div>
        </div>
      {/if}
      <div class="section" data-testid="shape-tools">
        <button class="section-head" type="button" aria-expanded="true">
          <Icon name="chevDown" extra="chev" />{t("shape.tools")}
        </button>
        <div class="section-body">
          {#if selectionCount > 1}
            <p class="help" data-testid="combine-hint">{t("shape.combineHint", { n: selectionCount })}</p>
            <div class="ed-shape-actions">
              <button class="btn btn--sm" type="button" data-testid="shape-union" onclick={() => onShapeAction("union")}><Icon name="union" />{t("shape.union")}</button>
              <button class="btn btn--sm" type="button" data-testid="shape-subtract" onclick={() => onShapeAction("subtract")}><Icon name="subtract" />{t("shape.subtract")}</button>
              <button class="btn btn--sm" type="button" data-testid="shape-intersect" onclick={() => onShapeAction("intersect")}><Icon name="intersect" />{t("shape.intersect")}</button>
            </div>
          {/if}
          {#if g.kind === "path"}
            <div class="ed-prop"><span>{t("shape.nodeCount")}</span><b data-testid="path-nodes">{formatInteger(g.contours.reduce((a, c) => a + c.length, 0), locale)}</b></div>
            <div class="ed-prop"><span>{t("shape.contourCount")}</span><b>{formatInteger(g.contours.length, locale)}</b></div>
          {/if}
          <div class="ed-prop"><span>{t("shape.area")}</span><b data-testid="shape-area">{formatQuantity(shapeArea(selected) * 1e6, "mm²", locale, 0)}</b></div>
          <div class="ed-shape-actions">
            {#if g.kind === "polygon" || g.kind === "path"}
              <button class="btn btn--sm" type="button" aria-pressed={nodeMode} data-testid="edit-nodes" onclick={() => onShapeAction("editNodes")}><Icon name="nodes" />{nodeMode ? t("shape.editNodesDone") : t("shape.editNodes")}</button>
              <button class="btn btn--sm" type="button" data-testid="auto-smooth" onclick={() => onShapeAction("autoSmooth")}>{t("shape.autoSmooth")}</button>
            {/if}
            {#if g.kind !== "path"}
              <button class="btn btn--sm" type="button" data-testid="to-path" onclick={() => onShapeAction("toPath")}><Icon name="spline" />{t("shape.toPath")}</button>
            {/if}
            {#if g.kind === "path" && g.contours.length > 1}
              <button class="btn btn--sm" type="button" data-testid="shape-split" onclick={() => onShapeAction("split")}><Icon name="split" />{t("shape.split")}</button>
            {/if}
            <button class="btn btn--sm" type="button" data-testid="add-label" onclick={() => onCommand({ type: "addAnnotation", annotation: labelAnnotation(doc, selected.id, Math.min(doc.domain.width, doc.domain.height) / 25) })}><Icon name="text" />{t("annot.addLabel")}</button>
          </div>
          {#if g.kind === "ellipse"}<p class="help">{t("shape.toPathEllipseHint")}</p>{/if}
          {#if g.kind !== "ellipse"}
            <div class="field-row" data-testid="fillet">
              <span class="label">{t("shape.fillet")}</span>
              <div class="segmented" role="group" aria-label={t("shape.fillet")}>
                <button type="button" aria-pressed={filletMode === "round"} data-testid="fillet-round" onclick={() => (filletMode = "round")}>{t("shape.filletRound")}</button>
                <button type="button" aria-pressed={filletMode === "chamfer"} data-testid="fillet-chamfer" onclick={() => (filletMode = "chamfer")}>{t("shape.filletChamfer")}</button>
              </div>
            </div>
            <div class="field-row">
              <span class="label">{filletMode === "round" ? t("shape.filletRadius") : t("shape.filletDistance")}</span>
              <UnitInput value={filletSize} kind="length" {locale} prefix={filletMode === "round" ? "R" : "d"} showUnit label={filletMode === "round" ? t("shape.filletRadius") : t("shape.filletDistance")} min={1e-9} testid="fillet-size" onScrub={(v) => onFillet(v, filletMode, true)} onCommit={(v) => { filletSize = v; onFillet(null, filletMode, true); }} />
            </div>
            <div class="ed-shape-actions">
              <button class="btn btn--sm" type="button" data-testid="fillet-apply" onclick={() => onFillet(filletSize, filletMode, false)}>{filletNodes > 0 ? t("shape.filletNodes", { n: filletNodes }) : t("shape.filletAll")}</button>
            </div>
            <p class="help">{t("shape.filletHint")}</p>
          {/if}
          {#if g.kind === "polygon" || g.kind === "path"}
            <div class="field-row" data-testid="smooth">
              <span class="label">{t("shape.smoothTolerance")}</span>
              <UnitInput value={smoothTol} kind="length" {locale} showUnit label={t("shape.smoothTolerance")} min={1e-9} testid="smooth-tolerance" onScrub={(v) => onSmooth(v, smoothCorners, true)} onCommit={(v) => { if (selected) smoothSet = { id: selected.id, v }; onSmooth(null, smoothCorners, true); }} />
            </div>
            <Switch checked={smoothCorners} testid="smooth-corners" onchange={(v) => (smoothCorners = v)}>{t("shape.smoothCorners")}</Switch>
            <div class="ed-shape-actions">
              <button class="btn btn--sm" type="button" data-testid="smooth-apply" onclick={() => onSmooth(smoothTol, smoothCorners, false)}>{t("shape.smooth")}</button>
            </div>
            <p class="help">{t("shape.smoothHint")}</p>
          {/if}
          {#if nodeMode}
            <p class="help">{t("shape.nodesHint")}</p>
            <div class="ed-shape-actions">
              <button class="btn btn--sm" type="button" disabled={!nodeSelection.node} data-testid="delete-node" onclick={() => onShapeAction("deleteNode")}>{t("shape.deleteNode")}</button>
              <button class="btn btn--sm" type="button" disabled={!nodeSelection.node} data-testid="toggle-node" onclick={() => onShapeAction("toggleNode")}>{t("shape.toggleNode")}</button>
              <button class="btn btn--sm" type="button" disabled={!nodeSelection.segment} data-testid="toggle-segment" onclick={() => onShapeAction("toggleSegment")}>{t("shape.toggleSegment")}</button>
            </div>
          {/if}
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
  {#if tab === "object" && (selected || selectedSensor || selectedAnnotation)}
    <div class="ed-insp-foot">
      <span class="help">{t("inspector.editHint")}</span>
      <button class="btn btn--danger btn--sm" type="button" data-testid="delete-shape" onclick={onDelete}>
        <Icon name="trash" />{t("inspector.delete")}
      </button>
    </div>
  {/if}
</aside>

<style>
  .ed-shape-actions {
    display: flex;
    flex-wrap: wrap;
    gap: var(--space-1-5);
  }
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
