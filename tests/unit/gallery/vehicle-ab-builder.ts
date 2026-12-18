// Task_79: Erzeuger des Beispielprojekts „Kombi gegen Kleinbus im Windkanal“ (A/B-Vergleich, zwei Varianten). Die
// Datei `src/core/project/examples/kombi-kleinbus.heat2d-project.json` ist genau die Ausgabe von
// `vehicleProject()` (Test `vehicle-ab.test.ts`, neu schreiben mit `HEAT2D_WRITE_EXAMPLES=1`).
//
// Silhouetten: aus zwei Seitenfotos (lokal beim Nutzer, nicht im Repo) mit den Werkzeugen aus Task_77/78
// nachgezeichnet (Kantenfang mit gesetzten Ankern, KI-Maske als Gegenprobe), danach bereinigt: Dachprofil ohne
// Antenne und Außenspiegel, Unterseite als Schwellerlinie, Räder als Kreisbögen auf gemeinsamer Bodenlinie,
// vereinfacht (Douglas–Peucker 0,6 Bildpixel). Fenster und Felgen sind keine eigenen Körper. Länge und Höhe sind
// getrennt auf die Herstellermaße skaliert (die Fotos sind nicht verzerrungsfrei), dann Modellmaßstab 1:20 wie in
// einem Windkanal (Begründung im Task). Nur Bibliotheksmaterialien.
import type { Project, ProjectCase } from "../../../src/core/project/types";
import { type OutlineSegment, pathFromSegments } from "../../../src/core/scene/mixed-path";
import { mapPath, type PathGeometry, pathLocalBox } from "../../../src/core/scene/path";
import type { PathNode, SceneDocument, Shape } from "../../../src/core/scene/types";
import { lib } from "./project-example-builders";

const C = 273.15;

/** gemeinsame Einstellungen beider Varianten (SI) */
export const VEHICLE = {
  /** Modellmaßstab (Herstellermaß / Modell) */
  scale: 20,
  domain: { width: 1.2, height: 0.4 },
  grid: { nx: 960, ny: 320 },
  /** Abstand der Fahrzeugfront vom Einlass, m */
  front: 0.3,
  /** Anströmung am Einlass, m/s */
  inlet: 0.1,
  /** Lufttemperatur, °C */
  air: 20,
  /** Motorraum: Lage (m, Welt) und feste Temperatur (°C) */
  motor: { x0: 0.31, x1: 0.345, y0: 0.022, y1: 0.036, T: 80 },
  /** simulierte Dauer je Variante für „Alle rechnen“, s */
  duration: 20,
  /** Sensoren im Nachlauf: Abstand hinter der Front, m */
  wake: 0.35,
};

// Silhouetten im Modellmaßstab, lokal: x ab Front nach hinten (m), y ab Boden nach oben (m). Glatt aufgebaut aus
// wenigen Abschnitten (Pfad-Werkzeug Task_72/73): Geraden für Schweller, Heckklappe und flache Dachpartien,
// Splines für Front, Haube, Dach und Heckrundungen, Kreisbögen für die Räder. Ein Rad ist der untere Kreisbogen
// von der Schwellerhöhe hinter dem Rad durch den Aufstandspunkt (y = 0) zur Schwellerhöhe davor.

type Seg = OutlineSegment;

/** Rad: Mitte x (m) und Radius (m); die Mitte liegt auf Radiushöhe (Rad steht auf dem Boden) */
interface Wheel {
  cx: number;
  r: number;
}

interface Outline {
  /** Oberseite von der Front unten bis zum Heck unten: Abschnitte (der erste beginnt mit dem Startpunkt) */
  upper: Seg[];
  front: Wheel;
  rear: Wheel;
  /** Schwellerhöhe hinter dem Hinterrad, zwischen den Rädern (hinten, vorn) und vor dem Vorderrad, m */
  sill: { rear: number; midRear: number; midFront: number; front: number };
}

/** Punkt auf dem Radkreis in Höhe y, vor (−1) oder hinter (+1) der Radmitte */
function onWheel(w: Wheel, y: number, side: 1 | -1): [number, number] {
  return [w.cx + side * Math.sqrt(w.r * w.r - (y - w.r) ** 2), y];
}

function outline(o: Outline): PathNode[] {
  const { front, rear, sill } = o;
  return pathFromSegments([
    ...o.upper,
    { type: "line", points: [onWheel(rear, sill.rear, 1)] },
    { type: "arc", through: [rear.cx, 0], to: onWheel(rear, sill.midRear, -1) },
    { type: "line", points: [onWheel(front, sill.midFront, 1)] },
    { type: "arc", through: [front.cx, 0], to: onWheel(front, sill.front, -1) },
  ]);
}

const KOMBI: Outline = {
  upper: [
    {
      type: "spline",
      points: [
        [0.0128, 0.015],
        [0.0028, 0.0196],
        [0.0002, 0.03],
        [0.006, 0.0428],
        [0.025, 0.0482],
        [0.045, 0.051],
        [0.062, 0.0526],
      ],
    },
    { type: "line", points: [[0.09, 0.0632]] },
    {
      type: "spline",
      smooth: true,
      points: [
        [0.115, 0.0701],
        [0.14, 0.0716],
        [0.17, 0.0701],
        [0.198, 0.0665],
        [0.215, 0.0605],
        [0.227, 0.051],
        [0.2341, 0.0431],
      ],
    },
    { type: "line", points: [[0.2341, 0.0255]] },
    {
      type: "spline",
      smooth: true,
      points: [
        [0.2295, 0.0203],
        [0.2188, 0.0171],
      ],
    },
  ],
  front: { cx: 0.0345, r: 0.0181 },
  rear: { cx: 0.1879, r: 0.0186 },
  sill: { rear: 0.016, midRear: 0.0118, midFront: 0.0118, front: 0.015 },
};

const KLEINBUS: Outline = {
  upper: [
    {
      type: "spline",
      points: [
        [0.0125, 0.0183],
        [0.0035, 0.02],
        [0.0003, 0.0262],
      ],
    },
    { type: "line", smooth: true, points: [[0.0, 0.047]] },
    {
      type: "spline",
      smooth: true,
      points: [
        [0.0075, 0.0568],
        [0.0245, 0.0625],
      ],
    },
    { type: "line", points: [[0.07, 0.0905]] },
    {
      type: "spline",
      smooth: true,
      points: [
        [0.083, 0.0954],
        [0.1, 0.097],
      ],
    },
    { type: "line", smooth: true, points: [[0.234, 0.0971]] },
    {
      type: "spline",
      smooth: true,
      points: [
        [0.2415, 0.0948],
        [0.2455, 0.087],
      ],
    },
    { type: "line", smooth: true, points: [[0.2498, 0.041]] },
    {
      type: "spline",
      smooth: true,
      points: [
        [0.2522, 0.033],
        [0.252, 0.0262],
      ],
    },
    {
      type: "line",
      points: [
        [0.246, 0.0234],
        [0.233, 0.0218],
      ],
    },
  ],
  front: { cx: 0.0375, r: 0.0207 },
  rear: { cx: 0.2082, r: 0.0207 },
  sill: { rear: 0.0142, midRear: 0.0189, midFront: 0.0163, front: 0.0183 },
};

/** Fahrzeugkonturen (lokal) für Test und Auswertung */
export const OUTLINES = { kombi: () => outline(KOMBI), kleinbus: () => outline(KLEINBUS) };

function vehicleScene(contour: PathNode[]): SceneDocument {
  const { motor, front, wake } = VEHICLE;
  // Hülle exakt an Front (x = 0) und Boden (y = 0) legen
  const raw: PathGeometry = { kind: "path", contours: [contour] };
  const box = pathLocalBox(raw);
  // auf 1 µm gerundet (Zelle 1,25 mm): kurze, lesbare Zahlen in der Datei
  const um = (v: number) => Math.round(v * 1e6) / 1e6 + 0;
  const shifted = mapPath(raw, (x, y) => [x - box.x0, y - box.y0]);
  const geometry: PathGeometry = {
    kind: "path",
    contours: shifted.contours.map((c) => c.map((n) => n.map(um) as unknown as PathNode)),
  };
  const body: Shape = {
    id: "fahrzeug",
    name: "Fahrzeug",
    geometry,
    transform: { x: front, y: 0, rotation: 0 },
    material: "aluminium",
    role: { kind: "none" },
  };
  const engine: Shape = {
    id: "motor",
    name: `Motorraum ${motor.T} °C`,
    geometry: { kind: "rect", width: motor.x1 - motor.x0, height: motor.y1 - motor.y0 },
    transform: { x: (motor.x0 + motor.x1) / 2, y: (motor.y0 + motor.y1) / 2, rotation: 0 },
    material: "stainless-304",
    role: { kind: "fixed", temperature: C + motor.T },
  };
  const xw = front + wake;
  return {
    name: "Fahrzeug im Windkanal",
    domain: { ...VEHICLE.domain },
    grid: { ...VEHICLE.grid },
    initialTemperature: C + VEHICLE.air,
    background: { material: "air-dry" },
    boundary: {
      west: { type: "adiabatic" },
      east: { type: "adiabatic" },
      south: { type: "adiabatic" },
      north: { type: "adiabatic" },
    },
    materials: {
      "air-dry": lib("air-dry"),
      aluminium: lib("aluminium"),
      "stainless-304": lib("stainless-304"),
    },
    shapes: [body, engine],
    // ohne Auftrieb: auf der Straße ist Ri = gβΔT·H/U² ≈ 0; im langsamen Modell würde sonst die Motorwärme die
    // Strömung treiben (Ri ≫ 1). Wärme ist so ein mitgeführter Stoff wie im echten Fahrtwind.
    gravity: { kind: "uniform", magnitude: 0, angle: 0 },
    flow: {
      boundary: {
        west: { type: "inlet", velocity: VEHICLE.inlet },
        east: { type: "outlet" },
        south: { type: "wall" },
        north: { type: "wall" },
      },
    },
    sensors: [
      { id: "U1", name: "Über dem Dach", kind: "anemometer", x: front + 0.15, y: 0.15 },
      { id: "T1", name: "Nachlauf (Temperatur)", kind: "thermometer", x: xw, y: 0.03 },
      {
        id: "V1",
        name: "Durchsatz im Nachlauf (0–15 cm)",
        kind: "volumeFlow",
        x: xw,
        y: 0.075,
        length: 0.15,
        angle: 0,
      },
    ],
  };
}

const kase = (
  id: string,
  name: string,
  note: string,
  scene: SceneDocument,
  basedOn?: string,
): ProjectCase => ({
  id,
  name,
  note,
  ...(basedOn ? { basedOn } : {}),
  scene,
});

export function vehicleProject(): Project {
  return {
    name: "Kombi gegen Kleinbus",
    active: "C1",
    run: { kind: "duration", duration: VEHICLE.duration, mode: "interactive" },
    compare: { reference: "C1" },
    cases: [
      kase(
        "C1",
        "A Kombi",
        "Flaches, schräg abfallendes Heck; Länge 4,69 m, Höhe 1,43 m (Modell 1:20)",
        vehicleScene(outline(KOMBI)),
      ),
      kase(
        "C2",
        "B Kleinbus",
        "Hohes, steiles Heck; Länge 5,05 m, Höhe 1,96 m (Modell 1:20)",
        vehicleScene(outline(KLEINBUS)),
        "C1",
      ),
    ],
  };
}
