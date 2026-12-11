// Task_56: Erzeuger der Galerie-Beispiele für Varianten, Vergleich, Optimierer und Objektfang. Die Dateien unter
// `src/core/project/examples/` (Projekte) bzw. `src/core/scene/examples/` (Szene des Optimierer-Beispiels) sind
// genau die Ausgabe dieser Funktionen (Test `project-examples.test.ts`, neu schreiben mit
// `HEAT2D_WRITE_EXAMPLES=1`). Eigene Entwürfe, nur Bibliotheksmaterialien (Werte unverändert aus
// `materials.json`), Kanten bündig liegender Körper haben exakt denselben Zahlenwert (`shapeBounds`).
import { libraryMaterial, toSceneMaterial } from "../../../src/core/materials/library";
import type { Project, ProjectCase } from "../../../src/core/project/types";
import { shapeBounds } from "../../../src/core/scene/geometry";
import type { Material, Role, SceneDocument, Shape } from "../../../src/core/scene/types";

/** Bibliotheksmaterial unverändert (Schlüssel = Bibliotheks-ID) */
export function lib(id: string): Material {
  const m = libraryMaterial(id);
  if (!m) throw new Error(`Bibliotheksmaterial fehlt: ${id}`);
  return toSceneMaterial(m, "de");
}

const C = 273.15;
const robin = (h: number, Tc: number) => ({ type: "robin" as const, h, Tinf: C + Tc });
const adiabatic = { type: "adiabatic" as const };

/** nächste Gleitkommazahl in Richtung `dir` */
function nudge(v: number, dir: number): number {
  const b = new Float64Array([v]);
  const u = new BigInt64Array(b.buffer);
  if (v === 0) return dir > 0 ? Number.MIN_VALUE : -Number.MIN_VALUE;
  u[0] = (u[0] as bigint) + BigInt((v > 0 ? 1 : -1) * dir);
  return b[0] as number;
}

/** Seite einer Ausdehnung, die exakt getroffen werden muss (Kante eines Nachbarkörpers) */
export type Pin = "a" | "b";

/**
 * Mitte und Breite so, dass `m − w/2 === a` und `m + w/2 === b` exakt gilt (wie `placeSnapped` im Objektfang).
 * Geht beides in Gleitkomma nicht, wird die Seite `pin` exakt getroffen und die andere bis auf wenige Ulp.
 */
function exactSpan(a: number, b: number, pin: Pin): { m: number; w: number } {
  const w0 = b - a;
  const m0 = a + w0 / 2;
  let best: { m: number; w: number; err: number } | null = null;
  for (let dw = 0; dw <= 256; dw++)
    for (const sw of dw === 0 ? [0] : [1, -1]) {
      let w = w0;
      for (let k = 0; k < dw; k++) w = nudge(w, sw);
      for (let dm = 0; dm <= 8; dm++)
        for (const sm of dm === 0 ? [0] : [1, -1]) {
          let m = m0;
          for (let k = 0; k < dm; k++) m = nudge(m, sm);
          const lo = m - w / 2;
          const hi = m + w / 2;
          if (lo === a && hi === b) return { m, w };
          const exact = pin === "a" ? lo === a : hi === b;
          const err = Math.abs(pin === "a" ? hi - b : lo - a);
          if (exact && (!best || err < best.err)) best = { m, w, err };
        }
    }
  if (!best || best.err > 1e-15) throw new Error(`keine exakte Darstellung für [${a}, ${b}]`);
  return best;
}

/**
 * Rechteck aus seinen Kanten (Welt, m). Gemeinsame Kanten mit Nachbarn als deren tatsächliche Kantenwerte
 * (`shapeBounds`) übergeben und mit `pin` als exakt markieren.
 */
export function box(
  id: string,
  name: string,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  material: string,
  role: Role = { kind: "none" },
  pin: { x?: Pin; y?: Pin } = {},
): Shape {
  const x = exactSpan(x0, x1, pin.x ?? "a");
  const y = exactSpan(y0, y1, pin.y ?? "a");
  const s: Shape = {
    id,
    name,
    geometry: { kind: "rect", width: x.w, height: y.w },
    transform: { x: x.m, y: y.m, rotation: 0 },
    material,
    role,
  };
  return s;
}

/** Kanten einer Form (wie Objektfang und Rasterung sie sehen) */
export const edges = (s: Shape) => shapeBounds(s);

const kase = (
  id: string,
  name: string,
  note: string,
  scene: SceneDocument,
  basedOn?: string,
): ProjectCase => ({ id, name, note, ...(basedOn ? { basedOn } : {}), scene });

// ---------------------------------------------------------------------------------------------------------------
// 1 Dämmung vergleichen: Außenwand aus Vollziegel 240 mm, außen ohne / mit 60 mm / mit 160 mm EPS.
// Innen h_i = 7,7 W/(m²·K) an 20 °C (R_si = 0,13), außen h_e = 25 W/(m²·K) an −5 °C (R_se = 0,04). Ein 1 m hohes
// Wandstück: der Wärmestromsensor über die ganze Höhe zeigt W/m = W je m² Wand. Δx = Δy = 5 mm.
// ---------------------------------------------------------------------------------------------------------------
export const WALL = {
  brick: 0.24,
  eps: [0, 0.06, 0.16] as const,
  height: 1.0,
  dx: 0.005,
  hi: 7.7,
  Ti: 20,
  he: 25,
  Te: -5,
  /** Lage des Wärmestromsensors (Mitte des Mauerwerks) */
  qx: 0.12,
  /** Thermometer in der ersten Zellmitte hinter der Innenoberfläche */
  tx: 0.0025,
};

function wallScene(eps: number): SceneDocument {
  const W = WALL.brick + eps;
  const brick = box("ziegel", "Mauerwerk (Vollziegel)", 0, 0, WALL.brick, WALL.height, "clay-brick");
  const shapes: Shape[] = [brick];
  if (eps > 0) shapes.push(box("daemmung", "Dämmung (EPS)", edges(brick).x1, 0, W, WALL.height, "eps"));
  return {
    name: "Außenwand",
    domain: { width: W, height: WALL.height },
    grid: { nx: Math.round(W / WALL.dx), ny: Math.round(WALL.height / WALL.dx) },
    initialTemperature: C + 10,
    background: { material: "clay-brick" },
    boundary: {
      west: robin(WALL.hi, WALL.Ti),
      east: robin(WALL.he, WALL.Te),
      south: adiabatic,
      north: adiabatic,
    },
    materials: { "clay-brick": lib("clay-brick"), eps: lib("eps") },
    shapes,
    sensors: [
      {
        id: "Q1",
        name: "Wärmestrom durch die Wand",
        kind: "heatFlux",
        x: WALL.qx,
        y: WALL.height / 2,
        length: WALL.height,
        angle: 0,
      },
      { id: "T1", name: "Innenoberfläche", kind: "thermometer", x: WALL.tx, y: WALL.height / 2 },
    ],
  };
}

export function wallProject(): Project {
  return {
    name: "Dämmung vergleichen",
    active: "C1",
    run: { kind: "steady", mode: "interactive" },
    compare: { reference: "C1", directions: { "sensor.Q1": "min", "sensor.T1": "max" } },
    cases: [
      kase("C1", "ohne Dämmung", "Vollziegel 24 cm, ungedämmt", wallScene(0)),
      kase("C2", "EPS 6 cm", "Vollziegel 24 cm + 6 cm EPS außen", wallScene(0.06), "C1"),
      kase("C3", "EPS 16 cm", "Vollziegel 24 cm + 16 cm EPS außen", wallScene(0.16), "C1"),
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// 2 Kühlkörper-Varianten: Chip (Silizium, 20 W/m) unter einer Aluminium-Grundplatte, ruhende Luft (nur Leitung),
// Robin-Rand h = 10 W/(m²·K) an 25 °C auf allen Seiten. Gleiche Grundplatte, gleiche Aluminiummenge in den Rippen:
// A vier dicke Rippen (5 mm), B acht dünne Rippen (2,5 mm), C acht dünne, längere Rippen (gleiche Rippenhöhe wie
// A + 10 mm, mehr Aluminium). Δx = Δy = 0,25 mm.
// ---------------------------------------------------------------------------------------------------------------
export const SINK = {
  width: 0.08,
  height: 0.05,
  dx: 0.00025,
  chip: { x0: 0.035, x1: 0.045, y0: 0.004, y1: 0.0065, power: 20 },
  base: { x0: 0.015, x1: 0.065, y0: 0.0065, y1: 0.0105 },
  finTop: 0.0355,
  finTopLong: 0.0405,
  h: 10,
  T: 25,
};

const sinkBase = () =>
  box(
    "grundplatte",
    "Grundplatte (Aluminium)",
    SINK.base.x0,
    SINK.base.y0,
    SINK.base.x1,
    SINK.base.y1,
    "aluminium",
  );

function fins(n: number, w: number, top: number): Shape[] {
  const { x0, x1 } = SINK.base;
  const y1 = edges(sinkBase()).y1;
  const pitch = (x1 - x0) / n;
  const out: Shape[] = [];
  for (let k = 0; k < n; k++) {
    const c = x0 + pitch * (k + 0.5);
    out.push(box(`rippe${k + 1}`, `Rippe ${k + 1}`, c - w / 2, y1, c + w / 2, top, "aluminium"));
  }
  return out;
}

function sinkScene(finShapes: Shape[]): SceneDocument {
  const { chip } = SINK;
  const base = sinkBase();
  return {
    name: "Kühlkörper",
    domain: { width: SINK.width, height: SINK.height },
    grid: { nx: Math.round(SINK.width / SINK.dx), ny: Math.round(SINK.height / SINK.dx) },
    initialTemperature: C + SINK.T,
    background: { material: "air-dry" },
    boundary: {
      west: robin(SINK.h, SINK.T),
      east: robin(SINK.h, SINK.T),
      south: robin(SINK.h, SINK.T),
      north: robin(SINK.h, SINK.T),
    },
    materials: { "air-dry": lib("air-dry"), aluminium: lib("aluminium"), silicon: lib("silicon") },
    shapes: [
      box(
        "chip",
        "Chip (Silizium)",
        chip.x0,
        chip.y0,
        chip.x1,
        edges(base).y0,
        "silicon",
        { kind: "heater", power: chip.power },
        { y: "b" },
      ),
      base,
      ...finShapes,
    ],
    sensors: [
      { id: "T1", name: "Chip", kind: "thermometer", x: (chip.x0 + chip.x1) / 2, y: (chip.y0 + chip.y1) / 2 },
    ],
  };
}

export function sinkProject(): Project {
  return {
    name: "Kühlkörper-Varianten",
    active: "C1",
    // „Genau“: der stationäre f64-Löser (CPU-Modus, kopflos) bricht im Modus „Interaktiv“ bei Metall in Luft zu
    // früh ab (Rückwärtsfehler-Kriterium, siehe Task_56 „Erkenntnisse“); die GPU ist nicht betroffen
    run: { kind: "steady", mode: "accurate" },
    compare: { reference: "C1", directions: { "body.chip.max": "min", "sensor.T1": "min" } },
    cases: [
      kase("C1", "4 dicke Rippen", "4 Rippen × 5 mm, 25 mm hoch", sinkScene(fins(4, 0.005, SINK.finTop))),
      kase(
        "C2",
        "8 dünne Rippen",
        "8 Rippen × 2,5 mm, 25 mm hoch – gleiche Aluminiummenge wie A",
        sinkScene(fins(8, 0.0025, SINK.finTop)),
        "C1",
      ),
      kase(
        "C3",
        "8 dünne, lange Rippen",
        "8 Rippen × 2,5 mm, 30 mm hoch",
        sinkScene(fins(8, 0.0025, SINK.finTopLong)),
        "C1",
      ),
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// 3 Optimierer: Dämmkern einer 40 cm dicken Wand (Vollziegel mit EPS-Kern) für einen Soll-Wärmestrom
// (Orakel A der Aufarbeitung Task_55 mit Bibliotheksstoffen und Robin-Rand innen). Stellgröße: Breite des
// Dämmkerns 50…300 mm (≥ 10 Zellen bei Δx = 5 mm); Ziel: Wärmestrom Q1 = U·ΔT·H mit U = 0,25 W/(m²·K).
// ---------------------------------------------------------------------------------------------------------------
export const CORE = {
  wall: 0.4,
  height: 1.0,
  dx: 0.005,
  start: 0.1,
  lo: 0.05,
  hi: 0.3,
  U: 0.25,
  hi_: 7.7,
  Ti: 20,
  he: 25,
  Te: -5,
};

export function coreScene(): SceneDocument {
  const m = CORE.wall / 2;
  return {
    name: "Optimierer: Dämmkern für einen Soll-Wärmestrom",
    domain: { width: CORE.wall, height: CORE.height },
    grid: { nx: Math.round(CORE.wall / CORE.dx), ny: Math.round(CORE.height / CORE.dx) },
    initialTemperature: C + 10,
    background: { material: "clay-brick" },
    boundary: {
      west: robin(CORE.hi_, CORE.Ti),
      east: robin(CORE.he, CORE.Te),
      south: adiabatic,
      north: adiabatic,
    },
    materials: { "clay-brick": lib("clay-brick"), eps: lib("eps") },
    shapes: [box("kern", "Dämmkern (EPS)", m - CORE.start / 2, 0, m + CORE.start / 2, CORE.height, "eps")],
    sensors: [
      {
        id: "Q1",
        name: "Wärmestrom durch die Wand",
        kind: "heatFlux",
        x: 0.05,
        y: CORE.height / 2,
        length: CORE.height,
        angle: 0,
      },
    ],
  };
}

// ---------------------------------------------------------------------------------------------------------------
// 4 Bündig gebaut: Ausschnitt (2 m hoch) einer 30 cm dicken Ziegelwand mit Stahlbetonstütze, alle Körper Kante an Kante
// (exakt gleiche Kantenwerte). B: Stütze außen 6 cm kürzer, in der Lücke ein bündiges EPS-Stück.
// ---------------------------------------------------------------------------------------------------------------
export const POST = {
  wall: 0.3,
  height: 2.0,
  dx: 0.005,
  post: { y0: 0.9, y1: 1.1 },
  cut: 0.06,
  hi: 7.7,
  Ti: 20,
  he: 25,
  Te: -5,
};

function postScene(variant: "A" | "B"): SceneDocument {
  const { wall: W, height: H, post } = POST;
  // Reihenfolge des Aufbaus: Kante des Nachbarn übernehmen (exakt), wie beim Zeichnen mit Objektfang
  const below = box("ziegel-unten", "Mauerwerk unten", 0, 0, W, post.y0, "clay-brick");
  const y0 = edges(below).y1;
  const full = box("stuetze", "Stütze (Beton)", 0, y0, W, post.y1, "concrete");
  const y1 = edges(full).y1;
  const above = box("ziegel-oben", "Mauerwerk oben", 0, y1, W, H, "clay-brick");
  const shapes: Shape[] = [below, above];
  if (variant === "A") shapes.push(full);
  else {
    const cut = box(
      "stuetze",
      "Stütze (Beton)",
      0,
      y0,
      W - POST.cut,
      y1,
      "concrete",
      { kind: "none" },
      { y: "a" },
    );
    shapes.push(cut);
    shapes.push(box("daemmung", "Dämmung vor der Stütze (EPS)", edges(cut).x1, y0, W, y1, "eps"));
  }
  return {
    name: "Bündig gebaut: Wand mit Stütze",
    domain: { width: W, height: H },
    grid: { nx: Math.round(W / POST.dx), ny: Math.round(H / POST.dx) },
    initialTemperature: C + 10,
    background: { material: "clay-brick" },
    boundary: {
      west: robin(POST.hi, POST.Ti),
      east: robin(POST.he, POST.Te),
      south: adiabatic,
      north: adiabatic,
    },
    materials: { "clay-brick": lib("clay-brick"), concrete: lib("concrete"), eps: lib("eps") },
    shapes,
    sensors: [
      { id: "Q1", name: "Wärmestrom gesamt", kind: "heatFlux", x: 0.15, y: H / 2, length: H, angle: 0 },
      {
        id: "T1",
        name: "Innenoberfläche an der Stütze",
        kind: "thermometer",
        x: 0.0025,
        y: (post.y0 + post.y1) / 2,
      },
      {
        id: "Q2",
        name: "Wärmestrom ungestörte Wand",
        kind: "heatFlux",
        x: 0.15,
        y: 0.05,
        length: 0.1,
        angle: 0,
      },
    ],
  };
}

export function postProject(): Project {
  return {
    name: "Bündig gebaut",
    active: "C1",
    run: { kind: "steady", mode: "interactive" },
    compare: { reference: "C1", directions: { "sensor.Q1": "min", "sensor.T1": "max" } },
    cases: [
      kase("C1", "Stütze durchgehend", "Betonstütze über die ganze Wanddicke", postScene("A")),
      kase("C2", "Stütze gedämmt", "Stütze außen 6 cm kürzer, davor bündig 6 cm EPS", postScene("B"), "C1"),
    ],
  };
}
