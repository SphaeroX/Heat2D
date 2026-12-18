// Zeiger-Gesten des Editors (Maus, Stift, Touch) als Zustandsautomat ohne DOM. Eingaben sind
// Bildschirmpunkte im Feld-Viewport; Ausgaben gehen an den Host: Live-Vorschau des Dokuments während
// einer Geste (ohne Historie), genau ein Kommando beim Loslassen, Auswahl und Ansicht.

import { addAirMass, airMassFluid } from "../../core/scene/air-mass";
import {
  annotationBox,
  nextAnnotationId,
  scaleImageToReference,
  sceneAnnotations,
} from "../../core/scene/annotations";
import { MAX_ARC_SWEEP } from "../../core/scene/arc";
import { BooleanError, knifeShapes } from "../../core/scene/boolean";
import { type AnnotationChanges, applyCommand, type Command } from "../../core/scene/commands";
import { pathFromWorldContours } from "../../core/scene/create";
import { FilletError, type FilletMode, type FilletReport, filletGeometry } from "../../core/scene/fillet";
import { strokeToPath } from "../../core/scene/fit";
import type { FitPoint } from "../../core/scene/fit-spline";
import { isSimplePolygon, localToWorld, type Point } from "../../core/scene/geometry";
import { lockViolation, shapeLock } from "../../core/scene/lock";
import {
  buildMixedContour,
  type ContourReport,
  type MixedPoint,
  type SegmentKind,
} from "../../core/scene/mixed-path";
import { edgeSegment, fanDirection, pickOutlet } from "../../core/scene/outlet";
import { cubicPoint, type PathGeometry, segmentsOf, toPath, validatePath } from "../../core/scene/path";
import { flipShape, pivotSnapPoints, rotateAbout, selectionPivot, snapAngle } from "../../core/scene/rotate";
import { nextSensorId, sceneSensors } from "../../core/scene/sensors";
import type {
  Annotation,
  Geometry,
  PathNode,
  SceneDocument,
  Sensor,
  SensorGeometry,
  SensorKind,
  Shape,
  ShapeLock,
} from "../../core/scene/types";
import {
  defaultWallThickness,
  type WallAlign,
  type WallCap,
  WallError,
  wallFromOutline,
  wallTolerance,
} from "../../core/scene/wall";
import { EdgeSnapper, type ImageBox, imageToWorld, worldToImage } from "../../core/trace/edge-snap";
import { SmoothError, smoothGeometry } from "../../core/trace/smooth";
import type { RgbaImage } from "../../core/trace/trace";
import {
  type AnchorOutline,
  anchorPoints,
  type DraftPoint,
  insertAnchor,
  moveAnchor,
  deleteAnchor as removeAnchor,
  toSections,
} from "./anchors";
import {
  autoNodes,
  deleteFitNode,
  insertFitNode,
  moveFitHandle,
  moveFitNode,
  toggleNodeCorner,
  toggleSegment,
} from "./node-ops";
import {
  type PointSnap,
  placeSnapped,
  type SnapGuide,
  type SnapPin,
  type SnapTarget,
  shapeTarget,
  snapMove,
  snapPoint,
  snapTargets,
} from "./object-snap";
import {
  containsPoint,
  HANDLES,
  type Handle,
  handlePoints,
  hitShape,
  moveShape,
  nextShapeId,
  type Placement,
  polygonFromPoints,
  resizeShape,
  type ShapeKind,
  shapeFromDrag,
  worldToLocal,
} from "./shape-ops";
import { snap, snapStep } from "./units";
import { panBy, screenToWorld, type View, worldToScreen, zoomAt } from "./viewport";

export type Tool =
  | "select"
  | "rect"
  | "ellipse"
  | "polygon"
  | "spline"
  | "freehand"
  | "knife"
  /** Luftmasse (Task_59): Rechteck aus dem strömenden Fluid unter allen Körpern */
  | "airMass"
  | SensorKind
  | "heat"
  | "text"
  | "hand"
  | "zoom";
export const TOOLS: readonly Tool[] = [
  "select",
  "rect",
  "ellipse",
  "polygon",
  "spline",
  "freehand",
  "knife",
  "airMass",
  "thermometer",
  "heatFlux",
  "areaMean",
  "anemometer",
  "volumeFlow",
  "markerMean",
  "hygrometer",
  "heat",
  "text",
  "hand",
  "zoom",
];
export const SENSOR_TOOLS: readonly SensorKind[] = [
  "thermometer",
  "heatFlux",
  "areaMean",
  "anemometer",
  "volumeFlow",
  "markerMean",
  "hygrometer",
];
export const isSensorTool = (t: Tool): t is SensorKind => (SENSOR_TOOLS as readonly string[]).includes(t);

export interface PointerInput {
  /** pointerId */
  id: number;
  /** Bildschirm-Pixel im Feld-Viewport */
  x: number;
  y: number;
  type: "mouse" | "pen" | "touch";
  shift?: boolean;
  /** Alt: Fangraster und Objektfang aus (Zoom-Werkzeug: herauszoomen) */
  alt?: boolean;
  /** Strg bzw. Cmd: Rechteck/Ellipse aus der Mitte aufziehen (Task_49) */
  ctrl?: boolean;
}

export interface EditorHost {
  /** aktuelles (festgeschriebenes) Dokument */
  doc(): SceneDocument;
  view(): View;
  /** eingepasste Ansicht (Bezug für Zoomgrenzen) */
  fitView(): View;
  setView(v: View): void;
  /** Zwischenstand während einer Geste (null = Geste beendet, wieder das Dokument zeigen) */
  preview(doc: SceneDocument | null): void;
  /** ein Schritt der Historie */
  commit(cmd: Command): void;
  selected(): string | null;
  select(id: string | null): void;
  /** Name (sprachabhängig) und Material neuer Formen */
  newShapeDefaults(kind: ShapeKind): { name: string; material: string };
  /** ausgewählter Sensor (Task_09; Formauswahl und Sensorauswahl schließen sich aus) */
  selectedSensor?(): string | null;
  selectSensor?(id: string | null): void;
  /** Name (sprachabhängig) eines neuen Sensors */
  newSensorName?(kind: SensorKind, id: string): string;
  /** ausgewähltes Feldobjekt (Task_34; schließt Form- und Sensorauswahl aus) */
  selectedAnnotation?(): string | null;
  selectAnnotation?(id: string | null): void;
  /** Vorgabetext (sprachabhängig) eines neuen Textfelds */
  newText?(): string;
  /** Wärmetropfer (Task_35): Weltposition, Umschalt = kühlen; null = losgelassen */
  heatBrush?(b: { at: Point; cool: boolean } | null): void;
  /** Radius des Wärmetropfers, m (für den Kreis im Overlay) */
  brushRadius?(): number;
  /** Mehrfachauswahl (Task_23): alle ausgewählten Formen, die primäre zuletzt */
  selection?(): readonly string[];
  setSelection?(ids: readonly string[]): void;
  /** Hinweis an den Nutzer (i18n-Schlüssel ohne Präfix, z. B. "freehand.selfIntersection") */
  notify?(key: string): void;
  /** Name einer neuen Luftmasse (Task_59), z. B. „Luftmasse 2“; fehlt: die ID */
  airMassName?(): string;
  /**
   * Formen der Ursprungs- bzw. Vergleichsvariante, die als Geisterkonturen überlagert sind (Task_51; leer, wenn
   * die Überlagerung aus ist). Sie sind Fangziele; ein verschobener Körper rastet exakt auf seiner Ursprungslage
   * ein. Dieselbe Liste (gleiches Array) solange sich nichts ändert – sie wird je Array zwischengespeichert.
   */
  ghosts?(): readonly Shape[];
  /**
   * Pixel eines Bilds (Quelle `src` einer Bild-Anmerkung) für den Kantenfang (Task_77); null, solange das Bild
   * nicht dekodiert ist (die App dekodiert beim ersten Aufruf im Hintergrund). Dasselbe Objekt je Quelle.
   */
  imagePixels?(src: string): RgbaImage | null;
}

/** Knoten im Bildschirm: Lage und (falls gekrümmt) Griffenden. */
export interface OverlayNode {
  at: [number, number];
  in: [number, number] | null;
  out: [number, number] | null;
  /** Spline-Entwurf (Task_57): Eckpunkt (Quadrat) statt glatter Passpunkt (Kreis) */
  corner?: boolean;
}

/** Overlay-Zustand für die Darstellung (Bildschirm-Pixel bzw. m für Maße). */
export interface EditorOverlay {
  /** Maße der Form während Zeichnen/Skalieren, m; `at` = Bildschirmposition des Maß-Chips */
  dims: { w: number; h: number; at: [number, number] } | null;
  /** offenes Polygon: gesetzte Punkte und Gummiband zum Zeiger (Bildschirm) */
  polygon: { points: [number, number][]; rubber: [number, number] | null; canClose: boolean } | null;
  /**
   * offener Spline (Task_57: Passpunkte): SVG-Pfad (Bildschirm) der ganzen Kurve, wie sie mit dem nächsten Klick
   * würde; `closed`, wenn der Zeiger auf dem Startpunkt liegt (Klick schließt). Knoten = gesetzte Passpunkte,
   * Griffe nur bei vorgegebener Tangente.
   */
  spline: {
    d: string;
    nodes: OverlayNode[];
    canClose: boolean;
    closed: boolean;
    /** Bogen über drei Punkte (Task_73): gesetzter Durchgangspunkt (Bildschirm) */
    via?: [number, number] | null;
    /** Radius-Chip des Bogens bis zum Zeiger (r in m, `at` Bildschirm) */
    radius?: { r: number; at: [number, number] } | null;
  } | null;
  /** laufender Freihandstrich (Bildschirm) */
  stroke: [number, number][] | null;
  /** Messer (Task_48): Schnittlinie während des Ziehens (Bildschirm) */
  knife: { a: [number, number]; b: [number, number] } | null;
  /** Knotenmodus: Knoten der Form (Bildschirm), aktiver Knoten bzw. aktive Kante */
  nodes: {
    points: OverlayNode[];
    active: number | null;
    activeSegment: number | null;
    /** Mehrfachauswahl (Task_74): fortlaufende Indizes in `points` */
    selected: number[];
  } | null;
  /** Drehpunkt der Auswahl (Bildschirm); null, wenn nichts drehbar ausgewählt ist (Task_27) */
  pivot: [number, number] | null;
  /** Winkel-Chip beim Drehen: resultierende Drehung der primären Form (°) an der Zeigerposition */
  angle: { deg: number; at: [number, number] } | null;
  /** Sperrstufen der primären Form (null ohne Auswahl) */
  locked: Required<ShapeLock> | null;
  /**
   * Modus „Austrittsfläche wählen“ (Task_30): Kante unter dem Zeiger (Bildschirm) bzw. bei Ellipse/Kurve
   * Randpunkt und Richtung (Bildschirmwinkel, rad, y nach unten); null außerhalb des Modus.
   */
  outlet: {
    edge: [[number, number], [number, number]] | null;
    at: [number, number] | null;
    dir: number | null;
  } | null;
  /** Wärmetropfer (Task_35): Mittelpunkt und Radius (Bildschirm), kühlen; null ohne gedrückten Tropfer */
  brush: { at: [number, number]; r: number; cool: boolean } | null;
  /** Objektfang (Task_49): Hilfslinien und Fangpunkt (Bildschirm); null ohne Fang */
  snap: { lines: [[number, number], [number, number]][]; point: [number, number] | null } | null;
  /** Versatz beim Verschieben (m) am Zeiger (Task_49) */
  offset: { dx: number; dy: number; at: [number, number] } | null;
  /** Vorschau „Als Wand beenden“ (Task_75): Umriss der Wand (SVG-Pfad, Bildschirm); null ohne Vorschau */
  wall?: { d: string } | null;
  /**
   * Maßstab über Bezugsmaß (Task_76): gesetzte Bezugspunkte (Bildschirm) und Zeiger für das Gummiband nach dem
   * ersten Punkt; null außerhalb des Modus.
   */
  imageRef?: { points: [number, number][]; pointer: [number, number] | null } | null;
  /**
   * Kantenfang (Task_77): Live-Wire-Vorschau im Linien-Modus vom letzten Punkt bis zum Zeiger (Bildschirm);
   * null ohne Kantenfang bzw. außerhalb eines Bilds.
   */
  wire?: [number, number][] | null;
  /**
   * Anker des Pfad-Entwurfs (Task_82, mit Kantenfang bzw. im Entwurf nach dem Schließen): Lage (Bildschirm), Anker
   * unter dem Zeiger, gewählter Anker; `closed` + `d` (SVG-Pfad, Bildschirm) im Entwurf nach dem Schließen.
   */
  anchors?: {
    points: [number, number][];
    hover: number | null;
    selected: number | null;
    closed: boolean;
    d: string | null;
  } | null;
}

/** Einstellungen der Wand des Pfad-Werkzeugs (Task_75): Dicke (m), Lage zur Linie, Enden. */
export interface WallSettings {
  thickness: number;
  align: WallAlign;
  cap: WallCap;
}

type Gesture =
  | {
      kind: "pending";
      start: [number, number];
      target: "move" | "draw" | "pan" | "zoom" | "sensor" | "moveSensor" | "text" | "moveAnnot";
      id?: string;
    }
  | { kind: "sensorDraw"; sensor: SensorKind; a: Point }
  | { kind: "sensorMove"; id: string; start: Point; orig: Sensor }
  | { kind: "annotMove"; id: string; start: Point; orig: Annotation }
  | { kind: "draw"; shape: "rect" | "ellipse"; a: Point; as: PointSnap | null; airMass?: boolean }
  | { kind: "move"; id: string; start: Point; orig: Shape }
  | { kind: "resize"; id: string; handle: Handle; orig: Shape }
  | { kind: "rotate"; origs: Shape[]; pivot: Point; start: Point }
  | { kind: "twist"; origs: Shape[]; pivot: Point; a0: number }
  | { kind: "pivot"; id: string }
  | { kind: "pan"; last: [number, number] }
  | { kind: "pinch" }
  | { kind: "splineNode"; at: Point; start: [number, number]; out: Point | null; corner: boolean }
  | { kind: "freehand"; pts: [number, number][]; type: PointerInput["type"] }
  | {
      kind: "knife";
      a: [number, number];
      b: [number, number];
      type: PointerInput["type"];
      /** Endpunkte vom Objektfang gefangen (Task_49) */
      aSnap: boolean;
      bSnap: boolean;
    }
  | { kind: "brush"; at: [number, number]; cool: boolean }
  | { kind: "nodePending"; start: [number, number]; target: NodeTarget }
  /** Anker des Pfad-Entwurfs (Task_82): angefasst, ab DRAG_PX gezogen; `before` = Umriss vor dem Ziehen */
  | { kind: "anchor"; index: number; input: PointerInput; moved: boolean; before: AnchorOutline }
  | { kind: "nodeDrag"; target: NodeTarget; orig: Shape; valid: Geometry | null };

/** Ziel im Knotenmodus: Kontur ci, Knoten ni, Knoten selbst oder einer seiner Griffe. */
type NodeTarget = { ci: number; ni: number; part: "node" | "in" | "out" };

/** Bewegung (px), ab der aus einem Klick eine Ziehgeste wird. */
const DRAG_PX = { mouse: 3, pen: 3, touch: 6 } as const;
/** Trefferradius der Griffe (px): Maus ≈ halbe --hit-min, Touch halbe --touch-target. */
const HANDLE_PX = { mouse: 6, pen: 8, touch: 22 } as const;
/** Ring außerhalb der Ecken für Drehen (px, zusätzlich zum Griffradius). */
const ROTATE_PX = { mouse: 14, pen: 16, touch: 22 } as const;
/** Abstand zum Startpunkt, ab dem ein Klick das Polygon schließt (px). */
const CLOSE_PX = { mouse: 8, pen: 10, touch: 22 } as const;
/** Drehung mit Umschalt rastet auf 15°. */
const ROTATE_STEP = Math.PI / 12;
/** Abstand des Drehgriffs über der oberen Kante der Auswahl (px, Design „Drehen und Sperren“). */
export const ROTATE_HANDLE_PX = 24;
/** Trefferradius des Drehpunkt-Markers (px); Touch kleiner als ein Griff, damit Verschieben möglich bleibt. */
const PIVOT_PX = { mouse: 6, pen: 8, touch: 12 } as const;
/** Fangweite des Objektfangs (px, Task_49): wie der Drehpunkt-Marker, Touch etwas größer als die Maus. */
const OBJECT_SNAP_PX = { mouse: 6, pen: 8, touch: 12 } as const;
/** Verlängerung gefangener Messer-Endpunkte über den Rand hinaus (Anteil der Gebietsgröße, > Streifenbreite). */
/**
 * Liegt der Zeiger (bzw. beim Verschieben der Versatz) bis auf diesen Bruchteil eines Pixels genau auf dem
 * Fangraster, gewinnt das Raster vor dem Objektfang: so bleiben Eingaben exakt auf Rasterpunkten (Tests,
 * Skripte, Tastatur) unverändert; echte Zeigerlagen treffen das praktisch nie.
 */
const GRID_EXACT_PX = 1e-3;
/** keine Überlagerung (Task_51): gleiches Array, damit der Zwischenspeicher der Fangziele greift */
const NO_GHOSTS: readonly Shape[] = [];
const KNIFE_EXTEND = 4e-6;
const WHEEL_ZOOM = 0.0015;
/** Trefferradius eines Sensor-Pins (px): Pin 14 px; Touch halbe --touch-target. */
const SENSOR_PX = { mouse: 8, pen: 10, touch: 22 } as const;
/** Standardgrößen per Klick gesetzter Sensoren (Bildschirm-px): Linienlänge, Rechteckkante. */
const SENSOR_DEFAULT_PX = { heatFlux: 60, areaMean: 40 } as const;
/** Texthöhe eines per Klick gesetzten Textfelds (Bildschirm-px) und Trefferzugabe um Feldobjekte (px). */
const TEXT_DEFAULT_PX = 16;
const ANNOT_PX = { mouse: 2, pen: 4, touch: 12 } as const;
/** Fangweite des Kantenfangs (Task_77), Bildschirmpixel */
const MAGNET_PX = { mouse: 6, pen: 8, touch: 12 } as const;
/** Toleranz der Glättung des Live-Wire-Wegs (Task_80, `smoothPath`), Bildpixel */
const WIRE_TOL = 1.5;
/** Zwischengespeicherte Kantenfang-Vorbereitungen (je Bildquelle) */
const MAGNET_CACHE = 2;

const CLICK_ZOOM = 2;

/**
 * Umschalt beim Setzen eines Spline-Punkts (Eckpunkt, Task_57) bedeutet an einem Übergang Linie ↔ Spline das
 * Gegenteil des Standards Knick: glatter, tangentialer Übergang (Nutzerentscheidung 2026-12-17).
 */
function junctions(pts: readonly MixedPoint[], segs: readonly SegmentKind[], closed: boolean): MixedPoint[] {
  const n = pts.length;
  const m = closed && n >= 3 ? n : n - 1;
  return pts.map((p, i) => {
    const a = i > 0 ? segs[i - 1] : m === n ? segs[n - 1] : undefined;
    const b = i < m ? segs[i] : undefined;
    if (!p.corner || !a || !b || a === b) return p;
    const { corner: _c, ...rest } = p;
    return { ...rest, smooth: true };
  });
}

/** Zwischenpunkt eines Live-Wire-Abschnitts (Task_77) */
const wirePoint = (q: Point): DraftPoint => ({ x: q[0], y: q[1], wire: true });

/** Offener Zug ohne Selbstüberschneidung der Kanten ab Index `from` (mit allen früheren, nicht benachbarten)? */
function chainOk(pts: readonly Point[], from: number): boolean {
  for (let j = Math.max(1, from); j < pts.length; j++) {
    const a = pts[j - 1] as Point;
    const b = pts[j] as Point;
    for (let i = 0; i + 1 < j - 1; i++)
      if (segmentsCross(pts[i] as Point, pts[i + 1] as Point, a, b)) return false;
  }
  return true;
}

/** Werkzeuge mit offenem Umriss (Pfad-Werkzeug: Polygon P und Spline B, Task_72). */
const isPathTool = (t: Tool) => t === "polygon" || t === "spline";

const dist = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] as number) - (b[0] as number), (a[1] as number) - (b[1] as number));

/** Knotenfolge (Welt) → SVG-Pfad aus Kubiken (Bildschirm) */
function nodesPath(
  nodes: readonly PathNode[],
  closed: boolean,
  toS: (x: number, y: number) => [number, number],
): string {
  let d = "";
  const m = nodes.length;
  for (let i = 0; i < (closed ? m + 1 : m); i++) {
    const n = nodes[i % m] as PathNode;
    const [x, y] = toS(n[0], n[1]);
    if (i === 0) {
      d = `M${x} ${y}`;
      continue;
    }
    const a = nodes[i - 1] as PathNode;
    const c1 = toS(a[0] + (a[4] ?? 0), a[1] + (a[5] ?? 0));
    const c2 = toS(n[0] + (n[2] ?? 0), n[1] + (n[3] ?? 0));
    d += ` C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${x} ${y}`;
  }
  return closed && m > 0 ? `${d} Z` : d;
}

export class EditorController {
  private _tool: Tool = "select";
  private gesture: Gesture | null = null;
  /**
   * offener Umriss des Pfad-Werkzeugs (Polygon P / Spline B, Task_72): Punkte in Welt, Typ je Abschnitt
   * (`segs[i]`: Kante i → i + 1) und Modus des nächsten Abschnitts
   */
  private pts: DraftPoint[] = [];
  private segs: SegmentKind[] = [];
  private segMode: SegmentKind = "line";
  /** Bogen-Modus (Task_73): tangential statt über drei Punkte */
  private arcTangent = false;
  /** gesetzter Durchgangspunkt des Bogens über drei Punkte (Welt), bis der Endpunkt folgt */
  private arcVia: Point | null = null;
  /** Wand (Task_75): Dicke (null = Standard aus der Zellgröße), Lage, Enden; Vorschau an/aus */
  private wall: { thickness: number | null; align: WallAlign; cap: WallCap } = {
    thickness: null,
    align: "center",
    cap: "butt",
  };
  private wallShown = false;
  private wallCache: { key: unknown[]; contours: PathNode[][] | null } | null = null;
  /** Zeiger als nächster Punkt (Welt; Linie: mit 15°-Rastung, Spline: Fang) */
  private pathPointer: Point | null = null;
  /** Kantenfang (Task_77): an/aus, Vorbereitungen je Bildquelle, Live-Wire-Vorschau (Welt, bis zum Zeiger) */
  private magnetOn = false;
  private readonly snappers = new Map<string, EdgeSnapper>();
  private wirePts: Point[] | null = null;
  /**
   * Nachbearbeitung nach dem Schließen mit Kantenfang (Task_82): angelegte Form, geschlossener Umriss mit Ankern,
   * geändert seit dem Schließen; Werkzeug bleibt das Pfad-Werkzeug, bis übernommen oder verworfen wird.
   */
  private draft: { id: string; outline: AnchorOutline; changed: boolean } | null = null;
  /** gewählter bzw. überfahrener Anker (Index in der Ankerfolge), Rückgängig-Stapel der Ankeroperationen */
  private anchorSel: number | null = null;
  private anchorHover: number | null = null;
  private anchorUndo: AnchorOutline[] = [];
  private anchorRedo: AnchorOutline[] = [];
  private polyPointer: [number, number] | null = null;
  private polyType: PointerInput["type"] = "mouse";
  private dims: EditorOverlay["dims"] = null;
  private lastDoc: SceneDocument | null = null;
  /** aktive Zeiger (für Zwei-Finger-Gesten) */
  private readonly pointers = new Map<number, [number, number]>();
  /** Auswahl beim Aufsetzen des ersten Fingers (Zwei-Finger-Drehen nur für eine schon gewählte Form) */
  private selectedAtFirstDown: string | null = null;
  private pinchStart: { d: number; mid: [number, number]; view: View } | null = null;
  private readonly listeners = new Set<() => void>();
  /** Knotenmodus: Form-ID, aktiver Knoten bzw. aktive Kante (Kontur, Index) */
  private nodeId: string | null = null;
  private activeNode: [number, number] | null = null;
  private activeSeg: [number, number] | null = null;
  /** gewählte Knoten im Knotenmodus (Umschalt-Klick, Task_74); enthält den aktiven Knoten */
  private nodeSel: [number, number][] = [];
  /** eigener Drehpunkt (Welt) der ausgewählten Form; gilt, solange sie allein ausgewählt ist */
  private pivotAt: { id: string; at: Point } | null = null;
  /** Winkel-Chip während einer Drehgeste */
  private angleChip: EditorOverlay["angle"] = null;
  /** Modus „Austrittsfläche wählen“ (Task_30): Form-ID und Hervorhebung unter dem Zeiger */
  private outletId: string | null = null;
  /** Modus „Maßstab über Bezugsmaß“ (Task_76): Bild-ID, Bezugspunkte (Welt, ohne Fang), Zeiger (Bildschirm) */
  private refScale: { id: string; points: Point[]; pointer: [number, number] | null } | null = null;
  private outletHover: {
    edge: [[number, number], [number, number]] | null;
    at: [number, number] | null;
    dir: number | null;
  } = {
    edge: null,
    at: null,
    dir: null,
  };

  /** Objektfang an/aus (Task_49; Editoreinstellung, Standard an) */
  objectSnap = true;
  /** Hilfslinien und Fangpunkt der laufenden Geste bzw. des Zeigers (Welt) */
  private snapShown: { guides: SnapGuide[]; marker: Point | null } | null = null;
  private targetCache: {
    doc: SceneDocument;
    ghosts: readonly Shape[];
    key: string;
    targets: SnapTarget[];
  } | null = null;
  /** Versatz-Chip beim Verschieben */
  private offsetChip: EditorOverlay["offset"] = null;
  /** automatische Knoten je Geometrie (Task_57) */
  private readonly autoCache = new WeakMap<Geometry, boolean[][]>();

  constructor(private readonly host: EditorHost) {}

  get tool(): Tool {
    return this._tool;
  }

  setTool(t: Tool): void {
    // Entwurf nach dem Schließen (Task_82): ein anderes Werkzeug übernimmt ihn
    if (this.draft) this.commitDraft();
    // P ↔ B während des Zeichnens: Umriss behalten, nur den Modus des nächsten Abschnitts wechseln (Task_72)
    if (this.pts.length > 0 && isPathTool(this._tool) && isPathTool(t)) {
      this._tool = t;
      this.segMode = t === "spline" ? "spline" : "line";
      this.arcVia = null;
      this.pathPointer = null;
      this.polyPointer = null;
      this.changed();
      return;
    }
    this.cancel();
    this._tool = t;
    this.segMode = t === "spline" ? "spline" : "line";
    this.changed();
  }

  /** Modus des nächsten Abschnitts (Pfad-Werkzeug, Task_72). */
  get segmentMode(): SegmentKind {
    return this.segMode;
  }

  /** Bogen-Modus tangential (statt über drei Punkte, Task_73)? */
  get arcTangential(): boolean {
    return this.arcTangent;
  }

  /** Ist gerade ein Umriss des Pfad-Werkzeugs offen? */
  get drawingPath(): boolean {
    return this.pts.length > 0;
  }

  /**
   * Setzt den Modus des nächsten Abschnitts (L/S, Umschalter). Am Übergang Linie ↔ Spline liegt standardmäßig ein
   * Knick; `smooth` (Umschalt+S, Umschalt-Klick) macht den letzten Punkt zu einem glatten, tangentialen Übergang
   * (Nutzerentscheidung 2026-12-17). Bogen (A, Task_73): zuerst über drei Punkte, erneut gewählt im Wechsel
   * tangential bzw. wieder über drei Punkte.
   */
  setSegmentMode(mode: SegmentKind, smooth = false): void {
    if (!isPathTool(this._tool)) return;
    const lastP = this.pts[this.pts.length - 1];
    if (smooth && lastP) this.pts[this.pts.length - 1] = { ...lastP, smooth: true };
    if (mode === "arc") {
      this.arcTangent = this.segMode === "arc" ? !this.arcTangent : false;
      this.arcVia = null;
      this.segMode = "arc";
      this.pathPointer = null;
      this.changed();
      return;
    }
    if (mode === this.segMode && !smooth) return;
    this.arcVia = null;
    this.segMode = mode;
    this.polyPointer = null;
    this.pathPointer = null;
    this.changed();
  }

  /** Kann der offene Umriss als Wand beendet werden (Pfad-Werkzeug, ≥ 2 Punkte)? */
  get wallReady(): boolean {
    return isPathTool(this._tool) && this.pts.length >= 2;
  }

  /** Einstellungen der Wand (Task_75); Dicke ohne eigene Wahl: zwei Zellen (`defaultWallThickness`). */
  wallSettings(): WallSettings {
    return {
      thickness: this.wall.thickness ?? defaultWallThickness(this.host.doc()),
      align: this.wall.align,
      cap: this.wall.cap,
    };
  }

  /** Ändert Dicke (m, > 0), Lage bzw. Enden der Wand; gilt für „Als Wand beenden“ und die Vorschau. */
  setWall(p: Partial<WallSettings>): void {
    const t = p.thickness;
    this.wall = {
      thickness: t !== undefined && t > 0 && Number.isFinite(t) ? t : this.wall.thickness,
      align: p.align ?? this.wall.align,
      cap: p.cap ?? this.wall.cap,
    };
    this.changed();
  }

  /** Vorschau der Wand ein/aus (Umschalt gehalten bzw. Zeiger/Fokus im Wand-Bereich der Werkzeugleiste). */
  setWallPreview(on: boolean): void {
    if (this.wallShown === on) return;
    this.wallShown = on;
    // geschlossene Polygon-Vorschau ausblenden, solange die Wand gezeigt wird (kehrt mit der nächsten Bewegung zurück)
    if (on && this.pts.length > 0) this.host.preview(null);
    this.changed();
  }

  /**
   * Beendet den offenen Umriss als Wand (Umschalt+Enter, Umschalt-Doppelklick, Knopf „Als Wand beenden“): ohne
   * Schließkante, mit Dicke, Lage und Enden aus `wallSettings()` → Pfadform, eine Undo-Stufe. Hinweise:
   * `wall.tooFew` (< 2 Punkte), `wall.thin` (dünner als eine Zelle), `wall.overlap` (Selbstüberschneidung
   * zusammengefasst), `wall.invalid`, `arc.tooLarge`. @returns true, wenn eine Form entstanden ist
   */
  finishWall(): boolean {
    if (!isPathTool(this._tool) || this.pts.length === 0) return false;
    if (this.pts.length < 2) {
      this.host.notify?.("wall.tooFew");
      this.changed();
      return false;
    }
    const doc = this.host.doc();
    const ws = this.wallSettings();
    let res: ReturnType<typeof wallFromOutline>;
    try {
      res = wallFromOutline(junctions(this.pts, this.segs, false), this.segs, {
        ...ws,
        tolerance: wallTolerance(doc),
      });
    } catch (e) {
      this.host.notify?.(e instanceof WallError && e.code === "tooLarge" ? "arc.tooLarge" : "wall.invalid");
      this.changed();
      return false;
    }
    const pl = pathFromWorldContours(res.contours);
    if (validatePath(pl.geometry) !== null) {
      this.host.notify?.("wall.invalid");
      this.changed();
      return false;
    }
    if (!this.commitNewShape("path", pl, () => this.clearOutline())) return false;
    if (ws.thickness < Math.min(doc.domain.width / doc.grid.nx, doc.domain.height / doc.grid.ny))
      this.host.notify?.("wall.thin");
    if (res.overlap) this.host.notify?.("wall.overlap");
    return true;
  }

  /** Umriss der Wand-Vorschau (Welt), zwischengespeichert je Punktfolge und Einstellung; null bei Fehler. */
  private wallPreviewContours(): PathNode[][] | null {
    const doc = this.host.doc();
    const ws = this.wallSettings();
    const tol = wallTolerance(doc);
    const key: unknown[] = [this.pts, this.segs, ws.thickness, ws.align, ws.cap, tol];
    const c = this.wallCache;
    if (c && c.key.length === key.length && c.key.every((k, i) => k === key[i])) return c.contours;
    let contours: PathNode[][] | null = null;
    try {
      contours = wallFromOutline(junctions(this.pts, this.segs, false), this.segs, {
        ...ws,
        tolerance: tol,
      }).contours;
    } catch {
      contours = null;
    }
    this.wallCache = { key, contours };
    return contours;
  }

  private wallOverlay(): EditorOverlay["wall"] {
    if (!this.wallShown || !isPathTool(this._tool) || this.pts.length < 2) return null;
    const cs = this.wallPreviewContours();
    if (!cs) return null;
    const v = this.host.view();
    let d = "";
    for (const c of cs) {
      c.forEach((n, i) => {
        const [x, y] = worldToScreen(v, [n[0], n[1]]);
        d += `${i === 0 ? "M" : " L"}${x} ${y}`;
      });
      d += " Z";
    }
    return { d };
  }

  /** Tab: Modus des nächsten Abschnitts umschalten (Linie ↔ Spline, Bogen → Linie). */
  toggleSegmentMode(): void {
    this.setSegmentMode(this.segMode === "line" ? "spline" : "line");
  }

  /** Benachrichtigung bei Änderungen des Overlays bzw. Werkzeugs. */
  subscribe(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private changed(): void {
    for (const fn of this.listeners) fn();
  }

  overlay(): EditorOverlay {
    const v = this.host.view();
    const polygon =
      this.pts.length > 0 && this.linesOnly()
        ? {
            points: this.pts.map((p) => worldToScreen(v, [p.x, p.y])),
            rubber: this.polyPointer,
            canClose: this.pts.length >= 3,
          }
        : null;
    const g = this.gesture;
    return {
      dims: this.dims,
      polygon,
      spline: this.splineOverlay(),
      wall: this.wallOverlay(),
      stroke: g?.kind === "freehand" ? g.pts.slice() : null,
      knife: g?.kind === "knife" ? { a: [g.a[0], g.a[1]], b: [g.b[0], g.b[1]] } : null,
      nodes: this.nodesOverlay(),
      pivot: this.pivotScreen(),
      angle: this.angleChip,
      locked: this.selectedShape() ? shapeLock(this.selectedShape() as Shape) : null,
      outlet: this.outletId ? { ...this.outletHover } : null,
      brush:
        g?.kind === "brush"
          ? { at: [g.at[0], g.at[1]], r: (this.host.brushRadius?.() ?? 0) * v.scale, cool: g.cool }
          : null,
      snap: this.snapShown
        ? {
            lines: this.snapShown.guides.map((q) => [worldToScreen(v, q.a), worldToScreen(v, q.b)]),
            point: this.snapShown.marker ? worldToScreen(v, this.snapShown.marker) : null,
          }
        : null,
      offset: this.offsetChip,
      wire:
        this.wirePts && this.pts.length > 0 && this.segMode === "line"
          ? [this.pts[this.pts.length - 1] as DraftPoint, ...this.wirePts.map(([x, y]) => ({ x, y }))].map(
              (q) => worldToScreen(v, [q.x, q.y]),
            )
          : null,
      anchors: this.anchorsOverlay(),
      imageRef: this.refScale
        ? {
            points: this.refScale.points.map((q) => worldToScreen(v, q)),
            pointer: this.refScale.points.length === 1 ? this.refScale.pointer : null,
          }
        : null,
    };
  }

  // ---- Maßstab über Bezugsmaß (Task_76) ----

  /**
   * Modus „Maßstab über Bezugsmaß“ für ein Bild starten: die nächsten zwei Klicks im Feld setzen die Bezugspunkte
   * (ohne Fang, auch über gesperrten Bildern; ein dritter Klick beginnt neu). @returns false bei unbekanntem Bild
   */
  startImageScale(id: string): boolean {
    if (!sceneAnnotations(this.host.doc()).some((a) => a.id === id && a.kind === "image")) return false;
    this.cancel();
    this.refScale = { id, points: [], pointer: null };
    this.changed();
    return true;
  }

  /** Laufender Modus „Maßstab über Bezugsmaß“: Bild und gesetzte Bezugspunkte (Welt, m); sonst null. */
  get imageScale(): { id: string; points: Point[] } | null {
    return this.refScale ? { id: this.refScale.id, points: this.refScale.points.slice() } : null;
  }

  /**
   * Wahre Länge der Bezugsstrecke (m) übernehmen: Bild um den Mittelpunkt der Bezugspunkte strecken (ein Kommando,
   * eine Undo-Stufe), Modus beenden. @returns false ohne zwei Punkte, bei ungültiger Länge oder fehlendem Bild
   */
  applyImageScale(length: number): boolean {
    const r = this.refScale;
    if (!r || r.points.length < 2) return false;
    const a = sceneAnnotations(this.host.doc()).find((x) => x.id === r.id);
    if (a?.kind !== "image") return false;
    const c = scaleImageToReference(a, r.points[0] as Point, r.points[1] as Point, length);
    if (!c) return false;
    this.refScale = null;
    this.host.commit({ type: "updateAnnotation", id: a.id, changes: c });
    this.changed();
    return true;
  }

  // ---- Objektfang (Task_49) ----

  /**
   * Fangziele des aktuellen Dokuments ohne `exclude`, dazu die Geisterkonturen der Überlagerung (Task_51; auch
   * die des gezogenen Körpers selbst) – zwischengespeichert je Dokumentstand und Geisterliste.
   */
  private targets(exclude: readonly string[] = []): SnapTarget[] {
    const doc = this.host.doc();
    const ghosts = this.ghostShapes();
    const key = exclude.join("\u0000");
    const c = this.targetCache;
    if (c && c.doc === doc && c.ghosts === ghosts && c.key === key) return c.targets;
    const targets = [...snapTargets(doc, exclude), ...ghosts.map((g) => ({ ...shapeTarget(g), id: null }))];
    this.targetCache = { doc, ghosts, key, targets };
    return targets;
  }

  private ghostShapes(): readonly Shape[] {
    return this.host.ghosts?.() ?? NO_GHOSTS;
  }

  /**
   * Fang an der Ursprungslage (Task_51): Hat der gezogene Körper eine Geisterkontur mit gleicher Geometrie und
   * Drehung und liegt der Versatz innerhalb der Fangweite, übernimmt er deren Lage exakt (gleiche Zahlen).
   */
  private originSnap(orig: Shape, dx: number, dy: number, p: PointerInput): { x: number; y: number } | null {
    const g = this.ghostShapes().find((s) => s.id === orig.id);
    if (!g || g.transform.rotation !== orig.transform.rotation) return null;
    if (JSON.stringify(g.geometry) !== JSON.stringify(orig.geometry)) return null;
    const ox = g.transform.x - orig.transform.x;
    const oy = g.transform.y - orig.transform.y;
    const tol = this.snapTol(p);
    if (Math.hypot(dx - ox, dy - oy) * tol.scale > tol.px) return null;
    return { x: g.transform.x, y: g.transform.y };
  }

  /**
   * Je Achse: liegt das Ziel neben dem Fangraster? Nur dann darf `placeSnapped` die Ausdehnung um Rundungsreste
   * variieren – auf dem Raster bleiben Maße wie bisher glatt (z. B. 0,1 statt 0,10000000000000002).
   */
  private offGrid(x: SnapPin | null, y: SnapPin | null): [boolean, boolean] {
    const st = snapStep(this.host.view().scale);
    return [!!x && snap(x.value, st) !== x.value, !!y && snap(y.value, st) !== y.value];
  }

  private snapTol(p: PointerInput) {
    return { px: OBJECT_SNAP_PX[p.type], scale: this.host.view().scale };
  }

  /**
   * Weltpunkt unter dem Zeiger mit Objektfang (Vorrang) und Fangraster für die nicht gefangenen Achsen; Alt
   * schaltet beides aus. `axesOnly`: nur Rahmenlinien (Skalieren). Setzt die Hilfslinien des Overlays.
   */
  private snapAt(
    p: { x: number; y: number; type: PointerInput["type"]; alt?: boolean },
    opts: { exclude?: readonly string[]; axesOnly?: boolean; show?: boolean; grid?: boolean } = {},
  ): { point: Point; snap: PointSnap | null } {
    const v = this.host.view();
    const w = screenToWorld(v, [p.x, p.y]);
    if (p.alt) return { point: w, snap: null };
    let os: PointSnap | null = null;
    if (this.objectSnap) {
      let ts = this.targets(opts.exclude);
      if (opts.axesOnly) ts = ts.map((t) => ({ ...t, nodes: [], edges: [] }));
      os = snapPoint(w, ts, { px: OBJECT_SNAP_PX[p.type], scale: v.scale });
      if (!os.x && !os.y) os = null;
    }
    const st = snapStep(v.scale);
    const g = (x: number) => (opts.grid === false ? x : snap(x, st));
    if (os && opts.grid !== false) {
      const exact = (x: number) => Math.abs(snap(x, st) - x) * v.scale < GRID_EXACT_PX;
      const ex = exact(w[0]);
      const ey = exact(w[1]);
      if (ex || ey) os = ex && ey ? null : { ...os, x: !ex && os.x, y: !ey && os.y };
      if (os && !os.x && !os.y) os = null;
    }
    const point: Point = [os?.x ? os.point[0] : g(w[0]), os?.y ? os.point[1] : g(w[1])];
    if (opts.show !== false) this.showSnap(os);
    return { point, snap: os };
  }

  private showSnap(s: { guides: SnapGuide[]; marker: Point | null } | null, extra: SnapGuide[] = []): void {
    const guides = [...extra, ...(s?.guides ?? [])];
    this.snapShown = guides.length > 0 || s?.marker ? { guides, marker: s?.marker ?? null } : null;
  }

  /** Verschiebt die Auswahl um (dx, dy) Fangweiten (Pfeiltasten); gesperrte Formen bleiben. Ein Kommando. */
  nudgeSelection(dx: number, dy: number): boolean {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return false;
    const st = snapStep(this.host.view().scale);
    const free = shapes.filter((s) => !shapeLock(s).position);
    if (free.length < shapes.length) this.host.notify?.("lock.locked");
    const cmds: Command[] = free.map((s) => ({
      type: "transformShape",
      id: s.id,
      transform: { x: s.transform.x + dx * st, y: s.transform.y + dy * st },
    }));
    if (cmds.length === 0) return false;
    this.host.commit(cmds.length === 1 ? (cmds[0] as Command) : { type: "batch", commands: cmds });
    this.changed();
    return true;
  }

  // ---- Austrittsfläche (Task_30) ----

  /** Modus „Austrittsfläche wählen“ für den ausgewählten Ventilator an/aus. @returns true, wenn aktiv */
  setOutletPick(on: boolean): boolean {
    const s = this.selectedShape();
    const next = on && s?.role.kind === "fan" ? s.id : null;
    if (next) this.cancel();
    this.outletId = next;
    this.outletHover = { edge: null, at: null, dir: null };
    this.changed();
    return next !== null;
  }

  get outletPickActive(): boolean {
    return this.outletId !== null;
  }

  private outletShape(): Shape | null {
    const id = this.outletId;
    return id ? (this.host.doc().shapes.find((s) => s.id === id) ?? null) : null;
  }

  /** Austrittsfläche unter dem Zeiger (Kante oder Richtung); `inside`: Klick im Inneren zählt */
  private outletAt(s: Shape, p: PointerInput, inside: boolean) {
    const v = this.host.view();
    return pickOutlet(s, screenToWorld(v, [p.x, p.y]), HANDLE_PX[p.type] / v.scale, {
      inside,
      snap: p.shift ? "step15" : "axes",
    });
  }

  private setOutlet(s: Shape, p: PointerInput, inside: boolean): boolean {
    const o = this.outletAt(s, p, inside);
    if (!o || s.role.kind !== "fan") return false;
    this.host.commit({ type: "updateShape", id: s.id, changes: { role: { ...s.role, outlet: o } } });
    return true;
  }

  private outletHoverAt(p: PointerInput): void {
    const s = this.outletShape();
    const v = this.host.view();
    const o = s ? this.outletAt(s, p, true) : null;
    if (!s || !o) this.outletHover = { edge: null, at: null, dir: null };
    else if ("edge" in o) {
      const seg = edgeSegment(s.geometry, o.edge);
      this.outletHover = {
        edge: seg
          ? [
              worldToScreen(v, localToWorld(s.transform, seg[0])),
              worldToScreen(v, localToWorld(s.transform, seg[1])),
            ]
          : null,
        at: null,
        dir: null,
      };
    } else {
      const probe: Shape = s.role.kind === "fan" ? { ...s, role: { ...s.role, outlet: o } } : s;
      this.outletHover = { edge: null, at: [p.x, p.y], dir: -fanDirection(probe) };
    }
    this.changed();
  }

  // ---- Drehen und Sperren (Task_27) ----

  /** ausgewählte Formen (primäre zuletzt) */
  private selectedShapes(): Shape[] {
    const doc = this.host.doc();
    const ids = this.host.selection?.() ?? (this.host.selected() ? [this.host.selected() as string] : []);
    return ids.map((id) => doc.shapes.find((s) => s.id === id)).filter((s): s is Shape => !!s);
  }

  /** Drehpunkt der Auswahl (Welt): eigener Marker bei Einzelauswahl, sonst Position bzw. Hüllenmitte */
  pivot(): Point | null {
    const shapes = this.selectedShapes();
    if (shapes.length === 0) return null;
    const s = shapes[0] as Shape;
    if (shapes.length === 1 && this.pivotAt?.id === s.id && !shapeLock(s).position) return this.pivotAt.at;
    return selectionPivot(shapes);
  }

  private pivotScreen(): [number, number] | null {
    if (this.nodeId) return null;
    const shapes = this.selectedShapes();
    if (shapes.length === 0 || shapes.some((s) => shapeLock(s).rotation)) return null;
    const p = this.pivot();
    return p ? worldToScreen(this.host.view(), p) : null;
  }

  /** Sperre verletzt? Dann Hinweis und true. */
  private blocked(shape: Shape, next: Placement): boolean {
    const v = lockViolation(shape, next);
    if (!v) return false;
    this.host.notify?.("lock.locked");
    return true;
  }

  /** Kommando für neue Lagen mehrerer Formen (eine Form: ein Kommando, sonst ein Stapel). */
  private placementsCommand(items: { shape: Shape; pl: Placement }[]): Command | null {
    const cmds: Command[] = [];
    for (const { shape: s, pl } of items) {
      const geo = pl.geometry !== s.geometry;
      const t = pl.transform;
      const o = s.transform;
      const moved = t.x !== o.x || t.y !== o.y || t.rotation !== o.rotation;
      if (geo || pl.role)
        cmds.push({
          type: "updateShape",
          id: s.id,
          changes: { ...(geo ? { geometry: pl.geometry } : {}), ...(pl.role ? { role: pl.role } : {}) },
        });
      if (moved) cmds.push({ type: "transformShape", id: s.id, transform: { ...t } });
    }
    if (cmds.length === 0) return null;
    return cmds.length === 1 ? (cmds[0] as Command) : { type: "batch", commands: cmds };
  }

  /** Dreht die Auswahl um den Drehpunkt (Tastatur, Menü). @returns true bei einer Änderung */
  rotateSelection(angle: number): boolean {
    const shapes = this.selectedShapes();
    const pivot = this.pivot();
    if (shapes.length === 0 || !pivot || this.nodeId) return false;
    const items = shapes.map((s) => ({ shape: s, pl: rotateAbout(s, pivot, angle) }));
    if (items.some((it) => this.blocked(it.shape, it.pl))) return false;
    const cmd = this.placementsCommand(items);
    if (!cmd) return false;
    this.host.commit(cmd);
    this.changed();
    return true;
  }

  /** Spiegelt die Auswahl an der Achse durch den Drehpunkt („h“ links ↔ rechts, „v“ oben ↔ unten). */
  flipSelection(axis: "h" | "v"): boolean {
    const shapes = this.selectedShapes();
    const pivot = this.pivot();
    if (shapes.length === 0 || !pivot || this.nodeId) return false;
    const items = shapes.map((s) => ({ shape: s, pl: flipShape(s, axis, pivot) }));
    // Spiegeln ändert Umriss und Drehung: Größe und Drehung dürfen nicht gesperrt sein
    if (
      shapes.some((s) => shapeLock(s).size || shapeLock(s).rotation) ||
      items.some((it) => this.blocked(it.shape, it.pl))
    ) {
      this.host.notify?.("lock.locked");
      return false;
    }
    const cmd = this.placementsCommand(items);
    if (!cmd) return false;
    this.host.commit(cmd);
    this.changed();
    return true;
  }

  /** Drehpunkt-Marker unter dem Zeiger? */
  /**
   * Drehpunkt-Marker unter dem Zeiger? Am Standardort (Lage der Form) nur mit Alt – sonst verschiebt Ziehen
   * an der Mitte die Form wie bisher; ein schon versetzter Marker lässt sich direkt ziehen.
   */
  private pivotHit(p: PointerInput): boolean {
    const ps = this.pivotScreen();
    if (!ps || this.selectedShapes().length !== 1) return false;
    const s = this.selectedShapes()[0] as Shape;
    if (shapeLock(s).position) return false;
    if (this.pivotAt?.id !== s.id && !p.alt) return false;
    return dist(ps, [p.x, p.y]) <= PIVOT_PX[p.type];
  }

  /** Drehgriff (Stiel über der oberen Kante) unter dem Zeiger? */
  private rotateHandleHit(p: PointerInput): boolean {
    const s = this.selectedShape();
    if (!s || this.nodeId || shapeLock(s).rotation) return false;
    const v = this.host.view();
    const t = handlePoints(s).t;
    const up: Point = [-Math.sin(s.transform.rotation), Math.cos(s.transform.rotation)];
    const k = ROTATE_HANDLE_PX / v.scale;
    const hp = worldToScreen(v, [t[0] + up[0] * k, t[1] + up[1] * k]);
    return dist(hp, [p.x, p.y]) <= HANDLE_PX[p.type];
  }

  private startRotate(start: Point): void {
    const origs = this.selectedShapes();
    const pivot = this.pivot();
    if (origs.length === 0 || !pivot) return;
    this.gesture = { kind: "rotate", origs, pivot, start };
  }

  /** Vorschau einer Drehung der Auswahl um `delta` (rad); Umschalt rastet die primäre Drehung auf 15°. */
  private previewRotation(
    origs: Shape[],
    pivot: Point,
    delta: number,
    shift: boolean,
    at: [number, number],
  ): void {
    const prim = origs.at(-1) as Shape;
    let d = delta;
    if (shift) d = snapAngle(prim.transform.rotation + delta, ROTATE_STEP) - prim.transform.rotation;
    const items = origs.map((s) => ({ shape: s, pl: rotateAbout(s, pivot, d) }));
    if (items.some((it) => lockViolation(it.shape, it.pl))) return;
    const cmd = this.placementsCommand(items);
    const r = (items.at(-1) as { pl: Placement }).pl.transform.rotation;
    this.angleChip = { deg: (r * 180) / Math.PI, at };
    if (cmd) this.showPreview(cmd);
    else {
      this.lastDoc = this.host.doc();
      this.host.preview(this.lastDoc);
    }
    this.changed();
  }

  /** Läuft gerade eine Geste, ein offenes Polygon/Spline oder der Knotenmodus? */
  get busy(): boolean {
    return (
      this.gesture !== null ||
      this.pts.length > 0 ||
      this.draft !== null ||
      this.nodeId !== null ||
      this.outletId !== null ||
      this.refScale !== null
    );
  }

  private world(p: { x: number; y: number }, snapOn: boolean): [number, number] {
    const v = this.host.view();
    const w = screenToWorld(v, [p.x, p.y]);
    if (!snapOn) return w;
    const st = snapStep(v.scale);
    return [snap(w[0], st), snap(w[1], st)];
  }

  private selectedShape(): Shape | null {
    const id = this.host.selected();
    return id ? (this.host.doc().shapes.find((s) => s.id === id) ?? null) : null;
  }

  /** Griff bzw. Drehzone der ausgewählten Form unter dem Zeiger. */
  private handleAt(p: PointerInput): { handle: Handle; rotate: boolean } | null {
    const s = this.selectedShape();
    if (!s) return null;
    const lock = shapeLock(s);
    if (this.rotateHandleHit(p)) return { handle: "t", rotate: true };
    const v = this.host.view();
    const hp = handlePoints(s);
    const r = HANDLE_PX[p.type];
    let best: { handle: Handle; d: number } | null = null;
    for (const h of lock.size ? [] : HANDLES) {
      const d = dist(worldToScreen(v, hp[h]), [p.x, p.y]);
      if (d <= r && (!best || d < best.d)) best = { handle: h, d };
    }
    if (best) return { handle: best.handle, rotate: false };
    const inside = containsPoint(s, screenToWorld(v, [p.x, p.y]));
    if (inside || lock.rotation) return null;
    for (const h of ["tl", "tr", "br", "bl"] as const) {
      if (dist(worldToScreen(v, hp[h]), [p.x, p.y]) <= r + ROTATE_PX[p.type])
        return { handle: h, rotate: true };
    }
    return null;
  }

  /** CSS-Cursor für die Zeigerposition (Hover). */
  cursorAt(p: PointerInput): string {
    if (this.outletId || this.refScale) return "crosshair";
    switch (this._tool) {
      case "hand":
        return this.gesture?.kind === "pan" ? "grabbing" : "grab";
      case "zoom":
        return p.alt ? "zoom-out" : "zoom-in";
      case "polygon":
      case "spline":
        // Ziehgriff über einem Anker (Task_82)
        if (this.gesture?.kind === "anchor") return this.gesture.moved ? "grabbing" : "grab";
        return this.anchorAt(p) !== null ? "grab" : "crosshair";
      case "rect":
      case "ellipse":
      case "freehand":
      case "knife":
      case "airMass":
      case "thermometer":
      case "heatFlux":
      case "areaMean":
      case "anemometer":
      case "volumeFlow":
      case "markerMean":
      case "hygrometer":
      case "heat":
        return "crosshair";
      case "text":
        return "text";
      case "select": {
        if (this.nodeId) return this.nodeTargetAt(p) ? "move" : this.segmentAt(p) ? "copy" : "default";
        if (this.sensorAt(p) || this.annotationAt(p, false)) return "move";
        if (this.pivotHit(p)) return "crosshair";
        const h = this.handleAt(p);
        if (h?.rotate) return "grab";
        if (h) {
          const s = this.selectedShape() as Shape;
          const deg =
            ((({ r: 0, tr: 45, t: 90, tl: 135, l: 180, bl: 225, b: 270, br: 315 }[h.handle] +
              (s.transform.rotation * 180) / Math.PI) %
              180) +
              180) %
            180;
          return ["ew-resize", "nesw-resize", "ns-resize", "nwse-resize"][Math.round(deg / 45) % 4] as string;
        }
        const w = screenToWorld(this.host.view(), [p.x, p.y]);
        return hitShape(this.host.doc(), w) ? "move" : "default";
      }
    }
  }

  private showPreview(cmd: Command): void {
    try {
      const d = applyCommand(this.host.doc(), cmd).doc;
      this.lastDoc = d;
      this.host.preview(d);
    } catch {
      // ungültiger Zwischenstand (z. B. entartete Form): vorigen behalten
    }
  }

  down(p: PointerInput): void {
    this.trackAnchors(() => this.downImpl(p));
  }

  private downImpl(p: PointerInput): void {
    if (this.pointers.size === 0) this.selectedAtFirstDown = this.host.selected();
    this.pointers.set(p.id, [p.x, p.y]);
    if (this.pointers.size === 2 && p.type === "touch") {
      // zweiter Finger: laufende Geste verwerfen, Pinch/Schwenken beginnen
      this.abortGesture();
      const [a, b] = [...this.pointers.values()] as [[number, number], [number, number]];
      // beide Finger auf der ausgewählten Form: Form drehen statt Ansicht zoomen (Task_27)
      const twist = this.twistStart(a, b);
      if (twist) {
        this.gesture = twist;
        return;
      }
      this.pinchStart = {
        d: Math.max(1, dist(a, b)),
        mid: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
        view: this.host.view(),
      };
      this.gesture = { kind: "pinch" };
      return;
    }
    if (this.pointers.size > 1) return;
    const start: [number, number] = [p.x, p.y];
    if (this.refScale) {
      // Bezugspunkte setzen (Task_76): exakt unter dem Zeiger, kein Fang; der dritte Klick beginnt neu
      const r = this.refScale;
      if (r.points.length >= 2) r.points = [];
      r.points.push(screenToWorld(this.host.view(), start));
      r.pointer = start;
      this.changed();
      return;
    }
    if (this.outletId) {
      // Modus „Austrittsfläche wählen“: ein Klick setzt die Fläche (oder bricht außerhalb ab), dann Ende
      const s = this.outletShape();
      if (s) this.setOutlet(s, p, true);
      this.outletId = null;
      this.outletHover = { edge: null, at: null, dir: null };
      this.changed();
      return;
    }
    switch (this._tool) {
      case "hand":
        this.gesture = { kind: "pan", last: start };
        return;
      case "zoom":
        this.gesture = { kind: "pending", start, target: "zoom" };
        return;
      case "rect":
      case "ellipse":
      case "airMass":
        this.gesture = { kind: "pending", start, target: "draw" };
        return;
      case "polygon":
      case "spline": {
        // Anker anfassen bzw. Strg+Klick einfügen (Task_82); im Entwurf nach dem Schließen setzt ein Klick nichts
        if (this.anchorsActive()) {
          if (this.anchorDown(p)) return;
          if (this.draft) {
            this.anchorSel = null;
            this.changed();
            return;
          }
        }
        this.anchorSel = null;
        this.pathDown(p);
        return;
      }
      case "freehand":
        this.gesture = { kind: "freehand", pts: [start], type: p.type };
        this.changed();
        return;
      case "knife": {
        const a = this.knifePoint(p);
        this.gesture = { kind: "knife", a: a.at, b: a.at, type: p.type, aSnap: a.snapped, bSnap: false };
        this.changed();
        return;
      }
      case "thermometer":
      case "heatFlux":
      case "areaMean":
      case "anemometer":
      case "volumeFlow":
      case "markerMean":
      case "hygrometer":
        this.gesture = { kind: "pending", start, target: "sensor" };
        return;
      case "text":
        this.gesture = { kind: "pending", start, target: "text" };
        return;
      case "heat":
        this.gesture = { kind: "brush", at: start, cool: !!p.shift };
        this.host.heatBrush?.({ at: screenToWorld(this.host.view(), start), cool: !!p.shift });
        this.changed();
        return;
      case "select": {
        if (this.nodeId) {
          if (this.nodeDown(p)) return;
        }
        const hitS = this.sensorAt(p);
        if (hitS) {
          this.clearAnnotation();
          if (hitS !== this.host.selectedSensor?.()) {
            this.host.selectSensor?.(hitS);
            this.changed();
          }
          this.gesture = { kind: "pending", start, target: "moveSensor", id: hitS };
          return;
        }
        if (this.pivotHit(p)) {
          const s = this.selectedShape() as Shape;
          this.gesture = { kind: "pivot", id: s.id };
          return;
        }
        // Alt-Klick auf eine Kante des ausgewählten Ventilators: Austrittsfläche direkt setzen (Task_30)
        if (p.alt) {
          const s = this.selectedShape();
          if (s?.role.kind === "fan" && this.setOutlet(s, p, false)) {
            this.changed();
            return;
          }
        }
        const h = this.handleAt(p);
        const s = this.selectedShape();
        if (h && s) {
          if (h.rotate) this.startRotate(screenToWorld(this.host.view(), start));
          else this.gesture = { kind: "resize", id: s.id, handle: h.handle, orig: s };
          return;
        }
        const front = this.annotationAt(p, false);
        if (front) {
          this.pickAnnotation(front, start);
          return;
        }
        const tol = HANDLE_PX[p.type] / 4 / this.host.view().scale;
        const id = hitShape(this.host.doc(), screenToWorld(this.host.view(), start), tol);
        // Hintergrundbilder verdecken die Formen nicht: nur ohne Formtreffer
        const back = id ? null : this.annotationAt(p, true);
        if (back) {
          this.pickAnnotation(back, start);
          return;
        }
        this.clearAnnotation();
        if (this.host.selectedSensor?.()) {
          this.host.selectSensor?.(null);
          this.changed();
        }
        if (p.shift && id && this.host.setSelection) {
          const cur =
            this.host.selection?.() ?? (this.host.selected() ? [this.host.selected() as string] : []);
          const next = cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id];
          this.host.setSelection(next);
          this.gesture = null;
          this.changed();
          return;
        }
        if (id !== this.host.selected() || (this.host.selection?.().length ?? 1) > 1) {
          this.host.select(id);
          this.changed();
        }
        this.gesture = id ? { kind: "pending", start, target: "move", id } : null;
        return;
      }
    }
  }

  /** Klick des Pfad-Werkzeugs: der Modus des nächsten Abschnitts entscheidet (Task_72) */
  private pathDown(p: PointerInput): void {
    // Linie = Klick setzt Punkt, Bogen = Durchgangs-/Endpunkt, Spline = Passpunkt-Geste
    if (this.segMode === "line") {
      this.polygonClick(p);
      return;
    }
    if (this.segMode === "arc") {
      this.arcClick(p);
      return;
    }
    const at = this.magnetPoint(p) ?? this.snapAt(p).point;
    this.polyType = p.type;
    this.gesture = { kind: "splineNode", at, start: [p.x, p.y], out: null, corner: !!p.shift };
  }

  move(p: PointerInput): void {
    if (this.pointers.has(p.id)) this.pointers.set(p.id, [p.x, p.y]);
    const g = this.gesture;
    if (this.refScale && !g) {
      this.refScale.pointer = [p.x, p.y];
      if (this.refScale.points.length === 1) this.changed();
      return;
    }
    if (this.outletId && !g) {
      this.outletHoverAt(p);
      return;
    }
    if (isPathTool(this._tool) && !g && this.anchorsActive()) {
      // Anker unter dem Zeiger hervorheben (Task_82); im Entwurf nach dem Schließen keine Vorschau des nächsten Punkts
      const h = this.anchorAt(p);
      const was = this.anchorHover;
      this.anchorHover = h;
      if (this.draft) {
        if (h !== was) this.changed();
        return;
      }
    }
    if (isPathTool(this._tool) && !g && this.segMode === "line") {
      this.polyType = p.type;
      const w = this.polyPoint(p);
      const lp = this.pts[this.pts.length - 1];
      this.wirePts = lp && !p.shift ? this.magnetWire([lp.x, lp.y], w, p.alt) : null;
      // Gummiband zum gefangenen bzw. eingerasteten Punkt, sonst zum Zeiger
      this.polyPointer =
        this.snapShown || (p.shift && this.pts.length > 0) || (this.magnetOn && !p.alt)
          ? worldToScreen(this.host.view(), w)
          : [p.x, p.y];
      this.pathPointer = w;
      if (this.linesOnly()) this.polygonPreview(w, this.wirePts?.slice(0, -1));
      this.changed();
      return;
    }
    if (isPathTool(this._tool) && !g) {
      this.polyType = p.type;
      this.wirePts = null;
      this.pathPointer = this.magnetPoint(p) ?? this.snapAt(p).point;
      this.changed();
      return;
    }
    if (!g) return;
    if (g.kind === "anchor") {
      this.anchorMove(g, p);
      return;
    }
    if (g.kind === "freehand") {
      g.pts.push([p.x, p.y]);
      this.changed();
      return;
    }
    if (g.kind === "knife") {
      const e = this.knifeEnd(g.a, p);
      g.b = e.at;
      g.bSnap = e.snapped;
      this.changed();
      return;
    }
    if (g.kind === "brush") {
      g.at = [p.x, p.y];
      this.host.heatBrush?.({ at: screenToWorld(this.host.view(), g.at), cool: g.cool });
      this.changed();
      return;
    }
    if (g.kind === "splineNode") {
      if (!g.out && dist(g.start, [p.x, p.y]) < DRAG_PX[p.type]) return;
      const w = this.world(p, false);
      g.out = [w[0] - g.at[0], w[1] - g.at[1]];
      this.pathPointer = null;
      this.changed();
      return;
    }
    if (g.kind === "nodePending") {
      if (dist(g.start, [p.x, p.y]) < DRAG_PX[p.type]) return;
      const s = this.nodeShape();
      if (!s) return;
      this.gesture = { kind: "nodeDrag", target: g.target, orig: s, valid: null };
    }
    const ng = this.gesture;
    if (ng?.kind === "nodeDrag") {
      this.nodeDragMove(ng, p);
      return;
    }
    if (g.kind === "pinch") {
      this.pinchMove();
      return;
    }
    if (g.kind === "twist") {
      if (this.pointers.size < 2) return;
      const [a, b] = [...this.pointers.values()] as [[number, number], [number, number]];
      // Bildschirm y nach unten: Weltwinkel = −Bildschirmwinkel
      const delta = -(Math.atan2(b[1] - a[1], b[0] - a[0]) - g.a0);
      this.previewRotation(g.origs, g.pivot, delta, false, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
      return;
    }
    if (g.kind === "pivot") {
      this.pivotMove(g.id, p);
      return;
    }
    if (g.kind === "pending") {
      if (dist(g.start, [p.x, p.y]) < DRAG_PX[p.type]) return;
      this.startDrag(g, p);
    }
    const cur = this.gesture;
    if (!cur) return;
    const snapOn = !p.alt;
    switch (cur.kind) {
      case "pan": {
        this.host.setView(panBy(this.host.view(), p.x - cur.last[0], p.y - cur.last[1]));
        cur.last = [p.x, p.y];
        return;
      }
      case "draw": {
        const b = this.snapAt(p, { show: false });
        const a = cur.a;
        const center = !!p.ctrl;
        let pl = shapeFromDrag(cur.shape, a, b.point, { square: p.shift, minSize: this.minSize(), center });
        if (snapOn) {
          // gefangene Seite exakt auf den Zielwert (b vor a; aus der Mitte: a ist die Mitte)
          const pin = (axis: 0 | 1): SnapPin | null => {
            const hi = (b.point[axis] as number) >= (a[axis] as number);
            if (axis === 0 ? b.snap?.x : b.snap?.y)
              return { feature: hi ? "max" : "min", value: b.point[axis] as number };
            if (axis === 0 ? cur.as?.x : cur.as?.y)
              return { feature: center ? "mid" : hi ? "min" : "max", value: a[axis] as number };
            return null;
          };
          pl = placeSnapped(pl, { x: pin(0), y: pin(1) }, { resize: this.offGrid(pin(0), pin(1)) });
        }
        this.showSnap(snapOn ? b.snap : null, snapOn ? (cur.as?.guides ?? []) : []);
        this.showPreview(cur.airMass ? this.airMassCommand(pl) : this.addCommand(cur.shape, pl));
        this.setDims(pl, p);
        return;
      }
      case "move": {
        const w = screenToWorld(this.host.view(), [p.x, p.y]);
        let dx = w[0] - cur.start[0];
        let dy = w[1] - cur.start[1];
        let lockX = false;
        let lockY = false;
        if (p.shift) {
          if (Math.abs(dx) > Math.abs(dy)) {
            dy = 0;
            lockY = true;
          } else {
            dx = 0;
            lockX = true;
          }
        }
        let pins: { x: SnapPin | null; y: SnapPin | null } = { x: null, y: null };
        const home = snapOn && this.objectSnap ? this.originSnap(cur.orig, dx, dy, p) : null;
        if (home) {
          // Ursprungslage (Task_51): exakt dieselben Zahlen, keine weitere Rasterung
          this.showSnap({ guides: [], marker: [home.x, home.y] });
          this.offsetChip = {
            dx: home.x - cur.orig.transform.x,
            dy: home.y - cur.orig.transform.y,
            at: [p.x, p.y],
          };
          this.showPreview({ type: "transformShape", id: cur.id, transform: home });
          this.changed();
          return;
        }
        if (snapOn) {
          if (this.objectSnap) {
            const v = this.host.view();
            const st0 = snapStep(v.scale);
            const exact = (d: number) => Math.abs(snap(d, st0) - d) * v.scale < GRID_EXACT_PX;
            const r = snapMove(cur.orig, dx, dy, this.targets([cur.id]), this.snapTol(p), {
              lockX: lockX || exact(dx),
              lockY: lockY || exact(dy),
            });
            pins = r;
            if (r.x) dx = r.dx;
            if (r.y) dy = r.dy;
            this.showSnap(r);
          }
          const st = snapStep(this.host.view().scale);
          if (!pins.x) dx = snap(dx, st);
          if (!pins.y) dy = snap(dy, st);
        } else this.showSnap(null);
        const pl = placeSnapped(moveShape(cur.orig, dx, dy), pins);
        this.offsetChip = {
          dx: pl.transform.x - cur.orig.transform.x,
          dy: pl.transform.y - cur.orig.transform.y,
          at: [p.x, p.y],
        };
        this.showPreview({
          type: "transformShape",
          id: cur.id,
          transform: { x: pl.transform.x, y: pl.transform.y },
        });
        this.changed();
        return;
      }
      case "resize": {
        // Objektfang nur an Rahmenlinien und nur ungedreht (dann sind lokale Kanten Weltkanten)
        const flat = cur.orig.transform.rotation === 0;
        const q = flat
          ? this.snapAt(p, { exclude: [cur.id], axesOnly: true, show: false })
          : { point: this.world(p, snapOn), snap: null };
        const pl0 = resizeShape(cur.orig, cur.handle, q.point, {
          keepAspect: p.shift,
          minSize: this.minSize(),
        });
        const mu = { l: -1, r: 1, tl: -1, bl: -1, tr: 1, br: 1, t: 0, b: 0 }[cur.handle];
        const mv = { t: 1, b: -1, tl: 1, tr: 1, bl: -1, br: -1, l: 0, r: 0 }[cur.handle];
        const xs = mu !== 0 && !!q.snap?.x;
        const ys = mv !== 0 && !!q.snap?.y;
        const px: SnapPin | null = xs ? { feature: mu > 0 ? "max" : "min", value: q.point[0] } : null;
        const py: SnapPin | null = ys ? { feature: mv > 0 ? "max" : "min", value: q.point[1] } : null;
        const pl = placeSnapped(pl0, { x: px, y: py }, { resize: this.offGrid(px, py) });
        // nur die Hilfslinien der bewegten Achsen
        this.showSnap(
          q.snap
            ? {
                guides: q.snap.guides.filter((g) =>
                  g.a[0] === g.b[0] ? xs : g.a[1] === g.b[1] ? ys : false,
                ),
                marker: null,
              }
            : null,
        );
        this.showPreview(this.placeCommand(cur.id, pl));
        this.setDims(pl, p);
        return;
      }
      case "sensorDraw": {
        const b = this.world(p, snapOn);
        const s = sensorFromDrag(cur.sensor, cur.a, b, this.minSize());
        this.showPreview(this.addSensorCommand(cur.sensor, s));
        return;
      }
      case "sensorMove": {
        const w = screenToWorld(this.host.view(), [p.x, p.y]);
        let dx = w[0] - cur.start[0];
        let dy = w[1] - cur.start[1];
        if (snapOn) {
          const st = snapStep(this.host.view().scale);
          dx = snap(dx, st);
          dy = snap(dy, st);
        }
        this.showPreview({
          type: "updateSensor",
          id: cur.id,
          changes: { x: cur.orig.x + dx, y: cur.orig.y + dy },
        });
        return;
      }
      case "annotMove": {
        const w = screenToWorld(this.host.view(), [p.x, p.y]);
        let dx = w[0] - cur.start[0];
        let dy = w[1] - cur.start[1];
        if (snapOn) {
          const st = snapStep(this.host.view().scale);
          dx = snap(dx, st);
          dy = snap(dy, st);
        }
        this.showPreview({
          type: "updateAnnotation",
          id: cur.id,
          changes: annotationOffset(cur.orig, dx, dy),
        });
        return;
      }
      case "rotate": {
        const w = screenToWorld(this.host.view(), [p.x, p.y]);
        const a0 = Math.atan2(cur.start[1] - cur.pivot[1], cur.start[0] - cur.pivot[0]);
        const a1 = Math.atan2(w[1] - cur.pivot[1], w[0] - cur.pivot[0]);
        this.previewRotation(cur.origs, cur.pivot, a1 - a0, !!p.shift, [p.x, p.y]);
        return;
      }
    }
  }

  up(p: PointerInput): void {
    this.trackAnchors(() => this.upImpl(p));
  }

  private upImpl(p: PointerInput): void {
    this.pointers.delete(p.id);
    const g = this.gesture;
    if (!g) return;
    this.snapShown = null;
    this.offsetChip = null;
    if (g.kind === "anchor") {
      this.gesture = null;
      this.anchorUp(g);
      return;
    }
    if (g.kind === "brush") {
      this.gesture = null;
      this.host.heatBrush?.(null);
      this.changed();
      return;
    }
    if (g.kind === "pinch") {
      if (this.pointers.size === 0) {
        this.gesture = null;
        this.pinchStart = null;
      }
      return;
    }
    if (g.kind === "twist") {
      if (this.pointers.size > 0) return;
      this.gesture = null;
      this.angleChip = null;
      this.host.preview(null);
      const last = this.lastDoc;
      this.lastDoc = null;
      const cmd = last ? this.rotationCommand(g.origs, last) : null;
      if (cmd) this.host.commit(cmd);
      this.changed();
      return;
    }
    if (g.kind === "pivot") {
      this.gesture = null;
      this.changed();
      return;
    }
    if (g.kind === "splineNode") {
      this.gesture = null;
      this.splineUp(g, p);
      return;
    }
    if (g.kind === "freehand") {
      this.gesture = null;
      g.pts.push([p.x, p.y]);
      this.finishFreehand(g.pts, g.type);
      return;
    }
    if (g.kind === "knife") {
      this.gesture = null;
      const e = this.knifeEnd(g.a, p);
      this.snapShown = null;
      if (dist(g.a, e.at) >= DRAG_PX[g.type]) this.finishKnife(g.a, e.at, g.aSnap, e.snapped);
      this.changed();
      return;
    }
    if (g.kind === "nodePending") {
      this.gesture = null;
      this.changed();
      return;
    }
    if (g.kind === "nodeDrag") {
      this.gesture = null;
      this.host.preview(null);
      if (g.valid) this.commitNodeGeometry(g.orig, g.valid);
      this.changed();
      return;
    }
    if (g.kind === "pending" && g.target === "sensor" && isSensorTool(this._tool)) {
      this.gesture = null;
      this.placeSensor(this._tool, this.world(p, !p.alt));
      return;
    }
    if (g.kind === "pending" && g.target === "text") {
      this.gesture = null;
      this.placeText(this.world(p, !p.alt));
      return;
    }
    if (g.kind === "pending" && g.target === "zoom") {
      const f = p.alt ? 1 / CLICK_ZOOM : CLICK_ZOOM;
      this.host.setView(zoomAt(this.host.view(), f, [p.x, p.y], this.host.fitView()));
    }
    this.gesture = null;
    const last = this.lastDoc;
    this.lastDoc = null;
    this.dims = null;
    this.angleChip = null;
    if (g.kind === "pending" || g.kind === "pan") {
      this.changed();
      return;
    }
    this.host.preview(null);
    if (last) {
      const cmd = this.finalCommand(g, last);
      if (cmd) {
        this.host.commit(cmd);
        if (g.kind === "draw") {
          this.host.select((g.airMass ? last.shapes[0] : last.shapes[last.shapes.length - 1])?.id ?? null);
          this._tool = "select";
        }
        if (g.kind === "sensorDraw" && cmd.type === "addSensor") {
          this.host.selectSensor?.(cmd.sensor.id);
          this._tool = "select";
        }
      }
    }
    this.changed();
  }

  /** Bricht die laufende Geste bzw. das offene Polygon ab. @returns true, wenn etwas abgebrochen wurde */
  cancel(): boolean {
    const had = this.busy;
    if (this.draft) {
      // Entwurf nach dem Schließen verwerfen (Task_82): Form bleibt wie geschlossen
      this.draft = null;
      this.host.preview(null);
      this._tool = "select";
    }
    this.anchorSel = null;
    this.anchorHover = null;
    this.anchorUndo = [];
    this.anchorRedo = [];
    this.outletId = null;
    this.refScale = null;
    this.outletHover = { edge: null, at: null, dir: null };
    this.abortGesture();
    this.pts = [];
    this.segs = [];
    this.arcVia = null;
    this.arcTangent = false;
    this.pathPointer = null;
    this.polyPointer = null;
    this.wirePts = null;
    if (isPathTool(this._tool)) this.segMode = this._tool === "spline" ? "spline" : "line";
    this.nodeId = null;
    this.activeNode = null;
    this.activeSeg = null;
    this.nodeSel = [];
    this.pointers.clear();
    this.pinchStart = null;
    if (had) this.changed();
    return had;
  }

  private abortGesture(): void {
    const g = this.gesture;
    this.gesture = null;
    if (g?.kind === "brush") this.host.heatBrush?.(null);
    this.dims = null;
    this.angleChip = null;
    this.snapShown = null;
    this.offsetChip = null;
    if (
      this.lastDoc ||
      this.pts.length > 0 ||
      (g &&
        g.kind !== "pending" &&
        g.kind !== "pan" &&
        g.kind !== "freehand" &&
        g.kind !== "splineNode" &&
        g.kind !== "brush")
    ) {
      this.host.preview(null);
    }
    this.lastDoc = null;
  }

  /** Mausrad/Trackpad: zoomt am Zeiger (negatives deltaY = hinein). */
  wheel(x: number, y: number, deltaY: number): void {
    this.host.setView(zoomAt(this.host.view(), Math.exp(-deltaY * WHEEL_ZOOM), [x, y], this.host.fitView()));
  }

  /** Doppelklick/Doppeltipp: Polygon schließen bzw. Form auswählen. @returns ID der Form unter dem Zeiger */
  doubleClick(p: PointerInput): string | null {
    return this.trackAnchors(() => this.doubleClickImpl(p));
  }

  private doubleClickImpl(p: PointerInput): string | null {
    if (this.refScale) return null;
    // Entwurf nach dem Schließen (Task_82): Doppelklick auf einen Abschnitt fügt einen Anker ein
    if (this.draft) {
      if (this.anchorAt(p) === null) this.insertAt(p);
      return null;
    }
    if (isPathTool(this._tool)) {
      // Umschalt-Doppelklick: offen als Wand übernehmen (Task_75)
      if (p.shift) this.finishWall();
      else this.finishPolygon();
      return null;
    }
    if (this._tool === "select" && this.nodeId) {
      if (this.nodeTargetAt(p)) return this.nodeId;
      const seg = this.segmentAt(p);
      if (seg) {
        const s = this.nodeShape() as Shape;
        const g = insertFitNode(toPath(s.geometry), seg.ci, seg.si, seg.t);
        this.commitNodeGeometry(s, g);
        this.activeNode = [seg.ci, seg.si + 1];
        this.nodeSel = [[seg.ci, seg.si + 1]];
        this.activeSeg = null;
        this.changed();
        return this.nodeId;
      }
    }
    const id = hitShape(this.host.doc(), screenToWorld(this.host.view(), [p.x, p.y]));
    if (id) this.host.select(id);
    if (id && this._tool === "select") {
      const s = this.host.doc().shapes.find((x) => x.id === id);
      if (s && (s.geometry.kind === "polygon" || s.geometry.kind === "path")) this.editNodes(id);
    }
    return id;
  }

  /**
   * Schließt den offenen Umriss (Enter); die Schließkante hat den aktuellen Modus. Nur Linien → Polygon, sonst
   * Pfadform (Task_72). @returns true, wenn eine Form entstanden ist
   */
  finishPolygon(): boolean {
    if (this.draft) return this.commitDraft();
    if (!isPathTool(this._tool)) return false;
    const close = this.closingKind();
    const segs = [...this.segs, close];
    const pts = this.closingPoints(close);
    // mit Kantenfang bleibt der geschlossene Umriss als Entwurf bearbeitbar (Task_82)
    const keep: AnchorOutline | null = this.magnetOn
      ? { pts: pts.slice(), segs: this.segs.slice(), closed: true, close }
      : null;
    const tool = this._tool;
    const ok = this.finishOutline(close, segs, pts);
    if (ok && keep) this.enterDraft(keep, tool);
    return ok;
  }

  private finishOutline(close: SegmentKind, segs: SegmentKind[], pts: MixedPoint[]): boolean {
    if (segs.every((k) => k === "line")) return this.finishLines();
    if (!this.canClose(close)) {
      this.host.notify?.("spline.tooFew");
      return false;
    }
    const report: ContourReport = { arcs: new Map() };
    const contour = buildMixedContour(junctions(pts, segs, true), segs, true, report);
    if ([...report.arcs.values()].some((a) => a && Math.abs(a.sweep) > MAX_ARC_SWEEP)) {
      this.host.notify?.("arc.tooLarge");
      return false;
    }
    const pl = pathFromWorldContours([contour]);
    if (validatePath(pl.geometry as PathGeometry) !== null) {
      this.host.notify?.("spline.invalid");
      return false;
    }
    return this.commitNewShape("path", pl, () => this.clearOutline());
  }

  private finishLines(): boolean {
    const pts = this.pts.map((p): Point => [p.x, p.y]);
    if (pts.length < 3 || !isSimplePolygon(pts)) return false;
    const pl = polygonFromPoints(pts);
    const cmd = this.addCommand("polygon", pl);
    this.clearOutline();
    this.host.preview(null);
    try {
      applyCommand(this.host.doc(), cmd);
    } catch {
      this.changed();
      return false;
    }
    this.host.commit(cmd);
    if (cmd.type === "addShape") this.host.select(cmd.shape.id);
    this._tool = "select";
    this.changed();
    return true;
  }

  /**
   * Typ der Schließkante: der aktuelle Modus; Bogen über drei Punkte ohne gesetzten Durchgangspunkt schließt mit
   * einer Linie (Task_73).
   */
  private closingKind(): SegmentKind {
    return this.segMode === "arc" && !this.arcTangent && !this.arcVia ? "line" : this.segMode;
  }

  /** Punkte für das Schließen: der Durchgangspunkt eines schließenden Bogens liegt am Startpunkt. */
  private closingPoints(close: SegmentKind): MixedPoint[] {
    const f = this.pts[0];
    if (close !== "arc" || !f) return this.pts;
    const { through: _t, ...rest } = f;
    const first: MixedPoint = this.arcVia && !this.arcTangent ? { ...rest, through: this.arcVia } : rest;
    return [first, ...this.pts.slice(1)];
  }

  /** Reicht der Umriss zum Schließen? Drei Punkte, mit einem Bogen auch zwei (Linie + Bogen). */
  private canClose(close: SegmentKind): boolean {
    const n = this.pts.length;
    return n >= 3 || (n === 2 && (this.segs[0] === "arc" || close === "arc"));
  }

  private clearOutline(): void {
    this.anchorSel = null;
    this.anchorHover = null;
    this.anchorUndo = [];
    this.anchorRedo = [];
    this.arcVia = null;
    this.arcTangent = false;
    this.pts = [];
    this.segs = [];
    this.pathPointer = null;
    this.polyPointer = null;
    this.wirePts = null;
  }

  /** Nur Linienabschnitte und Modus Linie (Darstellung und Vorschau wie das Polygon)? */
  private linesOnly(): boolean {
    return this.segMode === "line" && this.segs.every((k) => k === "line");
  }

  /**
   * Entfernt den letzten Punkt des offenen Umrisses (Rücktaste), auch über einen Moduswechsel hinweg. Bogenpunkte
   * einzeln (Task_73): erst der Endpunkt (sein Durchgangspunkt bleibt gesetzt), dann der Durchgangspunkt.
   */
  removeLastPoint(): boolean {
    return this.trackAnchors(() => this.removeLastPointImpl());
  }

  private removeLastPointImpl(): boolean {
    this.anchorSel = null;
    if (this.arcVia) {
      this.arcVia = null;
      this.changed();
      return true;
    }
    if (this.pts.length === 0) return false;
    const gone = this.pts[this.pts.length - 1] as MixedPoint;
    if (gone.through && this.pts.length > 1) {
      this.arcVia = [gone.through[0], gone.through[1]];
      this.arcTangent = false;
      this.segMode = "arc";
    }
    this.pts = this.pts.slice(0, -1);
    // Live-Wire-Abschnitt (Task_77) ganz zurücknehmen
    while (this.pts[this.pts.length - 1]?.wire) this.pts = this.pts.slice(0, -1);
    this.segs = this.segs.slice(0, Math.max(0, this.pts.length - 1));
    this.wirePts = null;
    if (this.pts.length === 0) this.host.preview(null);
    this.changed();
    return true;
  }

  /**
   * Nächster Polygonpunkt: Umschalt rastet die Richtung ab dem letzten Punkt auf 15° (Länge aufs Fangraster,
   * Task_49), sonst Objektfang und Fangraster.
   */
  private polyPoint(p: PointerInput): Point {
    const lp = this.pts[this.pts.length - 1];
    const last: Point | undefined = lp ? [lp.x, lp.y] : undefined;
    if (!p.shift || !last) {
      // Kantenfang (Task_77) vor Objektfang und Raster
      const m = this.magnetPoint(p);
      if (m) {
        this.snapShown = null;
        return m;
      }
      return this.snapAt(p).point;
    }
    this.snapShown = null;
    const v = this.host.view();
    const w = screenToWorld(v, [p.x, p.y]);
    const ang = snapAngle(Math.atan2(w[1] - last[1], w[0] - last[0]), ROTATE_STEP);
    let len = Math.hypot(w[0] - last[0], w[1] - last[1]);
    if (!p.alt) len = snap(len, snapStep(v.scale));
    return [last[0] + len * Math.cos(ang), last[1] + len * Math.sin(ang)];
  }

  private polygonClick(p: PointerInput): void {
    this.polyType = p.type;
    const w = this.polyPoint(p);
    const v = this.host.view();
    const r = CLOSE_PX[p.type];
    const f0 = this.pts[0];
    const l0 = this.pts[this.pts.length - 1];
    const first: Point | undefined = f0 ? [f0.x, f0.y] : undefined;
    const last: Point | undefined = l0 ? [l0.x, l0.y] : undefined;
    // Umschalt-Klick auf den letzten Punkt (Umschalt-Doppelklick): offen als Wand übernehmen (Task_75)
    if (p.shift && last && this.pts.length >= 2 && dist(worldToScreen(v, last), [p.x, p.y]) <= r) {
      if (this.finishWall()) return;
    }
    if (this.canClose("line")) {
      if (first && last && dist(worldToScreen(v, first), [p.x, p.y]) <= r) {
        // Schließkante mit Kantenfang (Task_77): Live-Wire-Weg vom letzten zum ersten Punkt
        const back = p.shift ? null : this.magnetWire(last, first, p.alt);
        const keep = this.pts;
        if (back) {
          // Startpunkt merkt sich, dass die Schließkante der Bildkante folgt (Task_82: neu suchen beim Verschieben)
          const [f, ...rest] = this.pts as [DraftPoint, ...DraftPoint[]];
          this.pts = [{ ...f, edge: true }, ...rest, ...back.slice(0, -1).map((q) => wirePoint(q))];
        }
        this.segs = this.segs.concat(new Array<SegmentKind>(this.pts.length - keep.length).fill("line"));
        if (this.finishPolygon()) return;
        this.pts = keep;
        this.segs = this.segs.slice(0, Math.max(0, keep.length - 1));
      } else if (last && dist(worldToScreen(v, last), [p.x, p.y]) <= r) {
        if (this.finishPolygon()) return;
      }
    }
    if (last && dist(worldToScreen(v, last), worldToScreen(v, w)) < 1) return;
    const lines = this.linesOnly();
    const base = this.pts.map((q): Point => [q.x, q.y]);
    const wired = last && !p.shift ? this.magnetWire(last, w, p.alt) : null;
    let via = wired?.slice(0, -1) ?? [];
    let edge = wired !== null;
    // Live-Wire-Weg nur, wenn der offene Zug damit einfach bleibt; sonst gerade Strecke
    if (via.length > 0 && !chainOk([...base, ...via, w], base.length)) {
      via = [];
      edge = false;
    }
    const next: Point[] = [...base, ...via, w];
    // nur Punkte zulassen, die das Polygon einfach lassen (Kanten kreuzen sich nicht)
    if (lines && next.length >= 3 && !isSimplePolygon(next) && !this.openChainOk(next)) return;
    for (const q of via) this.pushPoint(wirePoint(q), "line");
    this.wirePts = null;
    this.pushPoint(edge ? { x: w[0], y: w[1], edge: true } : { x: w[0], y: w[1] }, "line");
    this.polyPointer = [p.x, p.y];
    this.pathPointer = null;
    if (lines) this.polygonPreview(w);
    this.changed();
  }

  // ---------- Anker des Pfad-Entwurfs (Task_82): verschieben, einfügen, löschen, Entwurf nach dem Schließen ----------

  /** Entwurf nach dem Schließen mit Kantenfang offen (Anker verschiebbar, Enter übernimmt, Esc verwirft)? */
  get anchorDraft(): boolean {
    return this.draft !== null;
  }

  /** Gewählter Anker (Index in der Ankerfolge) bzw. null */
  get selectedAnchor(): number | null {
    return this.anchorSel;
  }

  /** Anker wählen (Kontextmenü), null hebt die Wahl auf */
  selectAnchor(i: number | null): void {
    if (i !== null && !this.anchorsActive()) return;
    this.anchorSel = i;
    this.changed();
  }

  /** Anker bearbeitbar: offener Umriss mit Kantenfang oder Entwurf nach dem Schließen */
  private anchorsActive(): boolean {
    return isPathTool(this._tool) && (this.draft !== null || (this.magnetOn && this.pts.length > 0));
  }

  private outline(): AnchorOutline {
    return this.draft ? this.draft.outline : { pts: this.pts, segs: this.segs, closed: false, close: "line" };
  }

  private setOutline(o: AnchorOutline): void {
    if (this.draft) {
      this.draft.outline = o;
      this.draft.changed = true;
    } else {
      this.pts = o.pts;
      this.segs = o.segs;
    }
  }

  /** Nach einer Ankeroperation: Entwurf als Vorschau der Form, offener Umriss ohne veraltete Polygon-Vorschau */
  private afterAnchorEdit(): void {
    const n = anchorPoints(this.outline()).length;
    if (this.anchorHover !== null && this.anchorHover >= n) this.anchorHover = null;
    if (this.anchorSel !== null && this.anchorSel >= n) this.anchorSel = null;
    this.wirePts = null;
    if (this.draft) {
      const r = this.outlinePlacement(this.draft.outline);
      if (r) this.showPreview(this.placeCommand(this.draft.id, r));
    } else this.host.preview(null);
  }

  /** Anker unter dem Zeiger (Fangweite wie der Kantenfang: Maus 6, Stift 8, Touch 12 px), nächster zuerst */
  anchorAt(p: PointerInput): number | null {
    if (!this.anchorsActive()) return null;
    const v = this.host.view();
    const o = this.outline();
    let best: number | null = null;
    let bestD: number = MAGNET_PX[p.type];
    anchorPoints(o).forEach((i, j) => {
      const q = o.pts[i] as DraftPoint;
      const d = dist(worldToScreen(v, [q.x, q.y]), [p.x, p.y]);
      if (d <= bestD) {
        bestD = d;
        best = j;
      }
    });
    return best;
  }

  /** Linien-Abschnitt unter dem Zeiger (Abstand zum gezeichneten Weg ≤ Fangweite) */
  private sectionAt(p: PointerInput): number | null {
    const v = this.host.view();
    const { anchors, sections } = toSections(this.outline());
    const n = anchors.length;
    let best: number | null = null;
    let bestD: number = MAGNET_PX[p.type];
    sections.forEach((s, si) => {
      if (s.kind !== "line") return;
      const poly = [anchors[si] as DraftPoint, ...s.via, anchors[(si + 1) % n] as DraftPoint].map((q) =>
        worldToScreen(v, [q.x, q.y]),
      );
      for (let j = 0; j + 1 < poly.length; j++) {
        const [ax, ay] = poly[j] as [number, number];
        const [bx, by] = poly[j + 1] as [number, number];
        const dx = bx - ax;
        const dy = by - ay;
        const l2 = dx * dx + dy * dy;
        const t = l2 > 0 ? Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.y - ay) * dy) / l2)) : 0;
        const d = Math.hypot(p.x - ax - t * dx, p.y - ay - t * dy);
        if (d <= bestD) {
          bestD = d;
          best = si;
        }
      }
    });
    return best;
  }

  /** Zeiger gedrückt: Anker anfassen bzw. Strg+Klick auf einen Abschnitt fügt ein. @returns true, wenn behandelt */
  private anchorDown(p: PointerInput): boolean {
    const k = this.anchorAt(p);
    if (k !== null) {
      this.gesture = { kind: "anchor", index: k, input: { ...p }, moved: false, before: this.outline() };
      return true;
    }
    return !!p.ctrl && this.insertAt(p);
  }

  /** Anker auf dem Linien-Abschnitt unter dem Zeiger einfügen (Lage des Wegs bleibt), neuer Anker gewählt */
  private insertAt(p: PointerInput): boolean {
    const si = this.sectionAt(p);
    if (si === null) return false;
    const r = insertAnchor(this.outline(), si, screenToWorld(this.host.view(), [p.x, p.y]));
    if (!r) return false;
    this.setOutline(r.outline);
    this.anchorSel = r.index;
    this.afterAnchorEdit();
    this.changed();
    return true;
  }

  /** Anker ziehen: Zielpunkt rastet per Kantenfang (Alt = frei), Nachbarabschnitte live neu */
  private anchorMove(g: Extract<Gesture, { kind: "anchor" }>, p: PointerInput): void {
    if (!g.moved && dist([g.input.x, g.input.y], [p.x, p.y]) < DRAG_PX[p.type]) return;
    g.moved = true;
    this.anchorSel = g.index;
    const v = this.host.view();
    const o = g.before;
    const a = o.pts[anchorPoints(o)[g.index] as number] as DraftPoint;
    // Griffversatz beibehalten: der Anker springt nicht unter den Zeiger
    const s0 = worldToScreen(v, [a.x, a.y]);
    const q: PointerInput = { ...p, x: p.x + s0[0] - g.input.x, y: p.y + s0[1] - g.input.y };
    const w = this.magnetPoint(q) ?? this.snapAt(q).point;
    this.setOutline(moveAnchor(o, g.index, w, this.edgeWire));
    this.afterAnchorEdit();
    this.changed();
  }

  private anchorUp(g: Extract<Gesture, { kind: "anchor" }>): void {
    if (g.moved) {
      if (this.outline().pts !== g.before.pts) {
        this.anchorUndo.push(g.before);
        this.anchorRedo = [];
      }
      this.changed();
      return;
    }
    // Klick ohne Ziehen: Start- und Endpunkt des offenen Umrisses wie bisher (schließen, Wand), sonst Anker wählen
    const n = anchorPoints(g.before).length;
    if (!this.draft && (g.index === 0 || g.index === n - 1)) {
      this.anchorSel = null;
      this.pathDown(g.input);
      const sg = this.gesture as Gesture | null;
      if (sg?.kind === "splineNode") {
        this.gesture = null;
        this.splineUp(sg, g.input);
      }
      this.changed();
      return;
    }
    this.anchorSel = g.index;
    this.changed();
  }

  /**
   * Anker löschen (Entf, Kontextmenü; Standard: der gewählte): Nachbarabschnitte werden verbunden und neu gesucht.
   * Geschlossen bleiben mindestens drei Anker (Hinweis `anchor.tooFew`). @returns true, wenn gelöscht
   */
  deleteAnchor(i: number | null = this.anchorSel): boolean {
    if (i === null || !this.anchorsActive()) return false;
    return this.trackAnchors(() => {
      const o = removeAnchor(this.outline(), i, this.edgeWire);
      if (!o) {
        this.host.notify?.("anchor.tooFew");
        this.changed();
        return false;
      }
      this.setOutline(o);
      this.anchorSel = null;
      this.afterAnchorEdit();
      this.changed();
      return true;
    });
  }

  /** Strg+Z für Ankeroperationen bzw. Punkte, solange der Umriss nicht übernommen ist. @returns true, wenn behandelt */
  undoAnchor(): boolean {
    return this.stepAnchors(this.anchorUndo, this.anchorRedo);
  }

  /** Strg+Y bzw. Strg+Umschalt+Z, Gegenstück zu `undoAnchor` */
  redoAnchor(): boolean {
    return this.stepAnchors(this.anchorRedo, this.anchorUndo);
  }

  private stepAnchors(from: AnchorOutline[], to: AnchorOutline[]): boolean {
    const o = from.pop();
    if (!o || !isPathTool(this._tool)) return false;
    to.push(this.outline());
    this.setOutline(o);
    this.anchorSel = null;
    this.arcVia = null;
    this.afterAnchorEdit();
    this.changed();
    return true;
  }

  /**
   * Führt eine Eingabe aus und merkt sich den Umriss davor für Strg+Z, wenn sie ihn geändert hat (Pfad-Werkzeug mit
   * Kantenfang bzw. im Entwurf; nicht beim Übergang offen → Entwurf).
   */
  private trackAnchors<T>(fn: () => T): T {
    if (!isPathTool(this._tool) || !(this.magnetOn || this.draft)) return fn();
    const draft = this.draft;
    const before = this.outline();
    const r = fn();
    if (this.draft === draft && this.outline().pts !== before.pts && (draft || isPathTool(this._tool))) {
      this.anchorUndo.push(before);
      this.anchorRedo = [];
    }
    return r;
  }

  /** Nach dem Schließen mit Kantenfang: Anker der angelegten Form bleiben als Entwurf bearbeitbar */
  private enterDraft(outline: AnchorOutline, tool: Tool): void {
    const id = this.host.selected();
    if (!id) return;
    this.draft = { id, outline, changed: false };
    this._tool = tool;
    this.anchorSel = null;
    this.anchorHover = null;
    this.anchorUndo = [];
    this.anchorRedo = [];
    this.changed();
  }

  /**
   * Entwurf übernehmen (Enter, Knopf „Übernehmen“, Werkzeugwechsel): geändert → eine Undo-Stufe (Geometrie und Lage
   * der angelegten Form), danach Auswahl-Werkzeug. Ungültiger Umriss (Kanten kreuzen sich) → Hinweis, Entwurf bleibt.
   */
  commitDraft(): boolean {
    const d = this.draft;
    if (!d) return false;
    if (d.changed) {
      const pl = this.outlinePlacement(d.outline);
      const cmd = pl ? this.placeCommand(d.id, pl) : null;
      let ok = false;
      if (cmd) {
        try {
          applyCommand(this.host.doc(), cmd);
          ok = true;
        } catch {
          ok = false;
        }
      }
      if (!cmd || !ok) {
        this.host.notify?.("anchor.invalid");
        this.changed();
        return false;
      }
      this.host.preview(null);
      this.host.commit(cmd);
    }
    this.draft = null;
    this.anchorSel = null;
    this.anchorHover = null;
    this.anchorUndo = [];
    this.anchorRedo = [];
    this._tool = "select";
    this.changed();
    return true;
  }

  /** Geschlossener Umriss → Lage der Form (nur Linien: Polygon, sonst Pfadform); null, wenn ungültig */
  private outlinePlacement(o: AnchorOutline): Placement | null {
    const segs = [...o.segs, o.close];
    if (segs.every((k) => k === "line")) {
      const pts = o.pts.map((q): Point => [q.x, q.y]);
      return pts.length >= 3 && isSimplePolygon(pts) ? polygonFromPoints(pts) : null;
    }
    const report: ContourReport = { arcs: new Map() };
    const contour = buildMixedContour(junctions(o.pts, segs, true), segs, true, report);
    if ([...report.arcs.values()].some((a) => a && Math.abs(a.sweep) > MAX_ARC_SWEEP)) return null;
    const pl = pathFromWorldContours([contour]);
    return validatePath(pl.geometry as PathGeometry) === null ? pl : null;
  }

  private anchorsOverlay(): EditorOverlay["anchors"] {
    if (!this.anchorsActive()) return null;
    const v = this.host.view();
    const o = this.outline();
    const points = anchorPoints(o).map((i) => {
      const q = o.pts[i] as DraftPoint;
      return worldToScreen(v, [q.x, q.y]);
    });
    let d: string | null = null;
    if (this.draft) {
      const segs = [...o.segs, o.close];
      const nodes = buildMixedContour(junctions(o.pts, segs, true), segs, true, { arcs: new Map() });
      d = nodesPath(nodes, true, (x, y) => worldToScreen(v, [x, y]));
    }
    return { points, hover: this.anchorHover, selected: this.anchorSel, closed: this.draft !== null, d };
  }

  // ---------- Kantenfang über Bildern (Task_77) ----------

  /** Kantenfang an (Punkte rasten über Bildern an die Bildkante, Linien folgen ihr); Standard aus */
  get magnet(): boolean {
    return this.magnetOn;
  }

  setMagnet(on: boolean): void {
    if (on === this.magnetOn) return;
    this.magnetOn = on;
    this.wirePts = null;
    this.changed();
  }

  toggleMagnet(): void {
    this.setMagnet(!this.magnetOn);
  }

  /** Vorbereitung je Bildquelle (zwischengespeichert, höchstens MAGNET_CACHE); null, solange keine Pixel da sind */
  private snapperFor(src: string): EdgeSnapper | null {
    const hit = this.snappers.get(src);
    if (hit) return hit;
    const px = this.host.imagePixels?.(src) ?? null;
    if (!px) return null;
    const sn = new EdgeSnapper(px);
    if (this.snappers.size >= MAGNET_CACHE) this.snappers.delete(this.snappers.keys().next().value as string);
    this.snappers.set(src, sn);
    return sn;
  }

  /** Oberstes Bild (hinten oder vorn, gesperrt oder frei) unter dem Weltpunkt mit verfügbaren Pixeln */
  private magnetImage(w: Point): { box: ImageBox; snapper: EdgeSnapper } | null {
    if (!this.host.imagePixels) return null;
    const doc = this.host.doc();
    const list = sceneAnnotations(doc);
    for (let k = list.length - 1; k >= 0; k--) {
      const a = list[k] as Annotation;
      if (a.kind !== "image") continue;
      if (w[0] < a.x - a.width / 2 || w[0] > a.x + a.width / 2) continue;
      if (w[1] < a.y - a.height / 2 || w[1] > a.y + a.height / 2) continue;
      const snapper = this.snapperFor(a.src);
      return snapper ? { box: { x: a.x, y: a.y, width: a.width, height: a.height }, snapper } : null;
    }
    return null;
  }

  /** Punkt (Welt) an der nächsten Bildkante im Umkreis MAGNET_PX; null bei aus, Alt, ohne Bild oder Kante */
  private magnetPoint(p: PointerInput): Point | null {
    if (!this.magnetOn || p.alt) return null;
    const v = this.host.view();
    const w = screenToWorld(v, [p.x, p.y]);
    const m = this.magnetImage(w);
    if (!m) return null;
    const { box, snapper } = m;
    const r = MAGNET_PX[p.type] / ((v.scale * box.width) / snapper.width);
    const s = snapper.snap(worldToImage(box, snapper.width, snapper.height, w), r);
    return s ? imageToWorld(box, snapper.width, snapper.height, s) : null;
  }

  /**
   * Live-Wire-Weg (Welt) von a nach b entlang der Bildkante, ohne a, mit b als letztem Punkt; null bei aus, Alt
   * oder wenn a und b nicht über demselben Bild liegen.
   */
  private magnetWire(a: Point, b: Point, alt?: boolean): Point[] | null {
    if (!this.magnetOn || alt) return null;
    return this.edgeWire(a, b);
  }

  /** Live-Wire-Weg wie `magnetWire`, unabhängig vom Schalter (Neuberechnung verschobener Anker, Task_82) */
  private readonly edgeWire = (a: Point, b: Point): Point[] | null => {
    const ma = this.magnetImage(a);
    const mb = this.magnetImage(b);
    if (!ma || !mb || ma.snapper !== mb.snapper) return null;
    const { box, snapper } = ma;
    const W = snapper.width;
    const H = snapper.height;
    const path = snapper.smoothPath(worldToImage(box, W, H, a), worldToImage(box, W, H, b), WIRE_TOL);
    const out = path.slice(1).map((q) => imageToWorld(box, W, H, q));
    out[out.length - 1] = [b[0], b[1]];
    return out;
  };

  /**
   * Klick im Bogen-Modus (Task_73): über drei Punkte erst der Durchgangspunkt, dann der Endpunkt; tangential nur der
   * Endpunkt. Klick auf den Start schließt (Schließkante siehe `closingKind`). Kollineare Punkte bzw. tangential ohne
   * Vorgänger → Strecke mit Hinweis; Bogen über 359° wird abgewiesen.
   */
  private arcClick(p: PointerInput): void {
    this.polyType = p.type;
    const w = this.magnetPoint(p) ?? this.snapAt(p).point;
    const v = this.host.view();
    const f0 = this.pts[0];
    const l0 = this.pts[this.pts.length - 1];
    if (!f0 || !l0) {
      this.pushPoint({ x: w[0], y: w[1] }, "arc");
      this.pathPointer = null;
      this.changed();
      return;
    }
    const close = this.closingKind();
    if (this.canClose(close) && dist(worldToScreen(v, [f0.x, f0.y]), [p.x, p.y]) <= CLOSE_PX[p.type]) {
      if (!this.finishPolygon()) this.changed();
      return;
    }
    if (dist(worldToScreen(v, [l0.x, l0.y]), worldToScreen(v, w)) < 1) return;
    if (!this.arcTangent && !this.arcVia) {
      this.arcVia = w;
      this.pathPointer = null;
      this.changed();
      return;
    }
    const via = this.arcTangent ? null : this.arcVia;
    if (via && dist(worldToScreen(v, via), worldToScreen(v, w)) < 1) return;
    const q: MixedPoint = via ? { x: w[0], y: w[1], through: via } : { x: w[0], y: w[1] };
    const pts = [...this.pts, q];
    const segs: SegmentKind[] = [...this.segs, "arc"];
    const report: ContourReport = { arcs: new Map() };
    buildMixedContour(junctions(pts, segs, false), segs, false, report);
    const arc = report.arcs.get(segs.length - 1);
    if (arc && Math.abs(arc.sweep) > MAX_ARC_SWEEP) {
      this.host.notify?.("arc.tooLarge");
      this.changed();
      return;
    }
    if (arc) this.pushPoint(q, "arc");
    else {
      this.host.notify?.("arc.straight");
      this.pushPoint({ x: w[0], y: w[1] }, "line");
    }
    this.arcVia = null;
    this.pathPointer = null;
    this.changed();
  }

  /** Offener Linienzug ohne Selbstüberschneidung (Schließkante darf noch kreuzen)? */
  private openChainOk(pts: Point[]): boolean {
    const n = pts.length;
    const a = pts[n - 2] as Point;
    const b = pts[n - 1] as Point;
    for (let i = 0; i + 1 < n - 2; i++) {
      if (segmentsCross(pts[i] as Point, pts[i + 1] as Point, a, b)) return false;
    }
    return true;
  }

  /** Hängt einen Punkt an; der Abschnitt dorthin hat den Typ `kind`. */
  private pushPoint(q: DraftPoint, kind: SegmentKind): void {
    if (this.pts.length > 0) this.segs = [...this.segs, kind];
    this.pts = [...this.pts, q];
  }

  private polygonPreview(cur: Point, via: readonly Point[] = []): void {
    if (this.pts.length + via.length < 2) return;
    // Wand-Vorschau (Task_75) statt geschlossenem Polygon
    if (this.wallShown) {
      this.host.preview(null);
      return;
    }
    const pts: Point[] = [...this.pts.map((q): Point => [q.x, q.y]), ...via, cur];
    if (!isSimplePolygon(pts)) return;
    this.showPreview(this.addCommand("polygon", polygonFromPoints(pts), "preview"));
  }

  private startDrag(g: Extract<Gesture, { kind: "pending" }>, p: PointerInput): void {
    const v = this.host.view();
    switch (g.target) {
      case "draw": {
        const kind = this._tool === "ellipse" ? "ellipse" : "rect";
        const a = this.snapAt({ x: g.start[0], y: g.start[1], type: p.type, alt: p.alt });
        if (this._tool === "airMass") {
          if (airMassFluid(this.host.doc()) === undefined) {
            this.host.notify?.("airMass.noFluid");
            this.gesture = null;
            return;
          }
          this.gesture = { kind: "draw", shape: "rect", a: a.point, as: a.snap, airMass: true };
          return;
        }
        this.gesture = { kind: "draw", shape: kind, a: a.point, as: a.snap };
        return;
      }
      case "move": {
        const s = this.host.doc().shapes.find((x) => x.id === g.id);
        if (s && shapeLock(s).position) {
          this.host.notify?.("lock.locked");
          this.gesture = null;
          return;
        }
        this.gesture = s ? { kind: "move", id: s.id, start: screenToWorld(v, g.start), orig: s } : null;
        return;
      }
      case "sensor": {
        const kind = isSensorTool(this._tool) ? this._tool : "thermometer";
        const a = screenToWorld(v, g.start);
        const st = snapStep(v.scale);
        const a2: Point = p.alt ? a : [snap(a[0], st), snap(a[1], st)];
        // Thermometer: Ziehen verschiebt nur den Setzpunkt (gesetzt beim Loslassen)
        this.gesture = { kind: "sensorDraw", sensor: kind, a: a2 };
        return;
      }
      case "moveSensor": {
        const s = sceneSensors(this.host.doc()).find((x) => x.id === g.id);
        this.gesture = s ? { kind: "sensorMove", id: s.id, start: screenToWorld(v, g.start), orig: s } : null;
        return;
      }
      case "moveAnnot": {
        const a = sceneAnnotations(this.host.doc()).find((x) => x.id === g.id);
        this.gesture = a ? { kind: "annotMove", id: a.id, start: screenToWorld(v, g.start), orig: a } : null;
        return;
      }
      case "text":
        // Ziehen mit dem Text-Werkzeug: Setzpunkt beim Loslassen
        return;
      case "pan":
        this.gesture = { kind: "pan", last: g.start };
        return;
      case "zoom":
        // Ziehen mit dem Zoom-Werkzeug schwenkt
        this.gesture = { kind: "pan", last: g.start };
        return;
    }
  }

  /** Kommando für die Drehung aus dem letzten Vorschaustand (eine Undo-Stufe). */
  private rotationCommand(origs: Shape[], last: SceneDocument): Command | null {
    const items = origs.flatMap((o) => {
      const s = last.shapes.find((x) => x.id === o.id);
      return s ? [{ shape: o, pl: { geometry: o.geometry, transform: s.transform } }] : [];
    });
    return this.placementsCommand(items);
  }

  /** Zwei Finger auf der (schon vor der Geste) ausgewählten, drehbaren Form → Drehgeste. */
  private twistStart(a: [number, number], b: [number, number]): Extract<Gesture, { kind: "twist" }> | null {
    if (this._tool !== "select" || this.nodeId) return null;
    const s = this.selectedShape();
    const pivot = this.pivot();
    if (!s || !pivot || shapeLock(s).rotation) return null;
    // erst der erste Finger hat die Form gewählt: Pinch-Zoom statt Drehen (docs/design.md, Touch)
    if (s.id !== this.selectedAtFirstDown) return null;
    const v = this.host.view();
    const tol = HANDLE_PX.touch / v.scale;
    if (!containsPoint(s, screenToWorld(v, a), tol) || !containsPoint(s, screenToWorld(v, b), tol))
      return null;
    return { kind: "twist", origs: this.selectedShapes(), pivot, a0: Math.atan2(b[1] - a[1], b[0] - a[0]) };
  }

  /** Drehpunkt-Marker ziehen: rastet auf Mitte, Ecken, Kantenmitten (Griffradius), sonst aufs Gitter. */
  private pivotMove(id: string, p: PointerInput): void {
    const s = this.host.doc().shapes.find((x) => x.id === id);
    if (!s) return;
    const v = this.host.view();
    let at: Point = screenToWorld(v, [p.x, p.y]);
    let best: number = HANDLE_PX[p.type];
    let snapped = false;
    // Mitte, Ecken und Kantenmitten rasten immer (Alt greift den Marker, Task_27); Alt schaltet nur das
    // Fangraster aus
    for (const q of pivotSnapPoints(s)) {
      const d = dist(worldToScreen(v, q), [p.x, p.y]);
      if (d <= best) {
        best = d;
        at = q;
        snapped = true;
      }
    }
    if (!snapped && !p.alt) at = this.world(p, true);
    this.pivotAt = { id, at };
    this.changed();
  }

  private pinchMove(): void {
    const s = this.pinchStart;
    if (!s || this.pointers.size < 2) return;
    const [a, b] = [...this.pointers.values()] as [[number, number], [number, number]];
    const d = Math.max(1, dist(a, b));
    const mid: [number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const zoomed = zoomAt(s.view, d / s.d, s.mid, this.host.fitView());
    this.host.setView(panBy(zoomed, mid[0] - s.mid[0], mid[1] - s.mid[1]));
  }

  private minSize(): number {
    // eine Bildschirm-Fangweite, aber nie kleiner als ein Pixel
    return Math.max(1 / this.host.view().scale, snapStep(this.host.view().scale) / 2);
  }

  private setDims(pl: Placement, p: PointerInput): void {
    const g = pl.geometry;
    if (g.kind === "polygon" || g.kind === "path") return;
    this.dims = { w: g.width, h: g.height, at: [p.x, p.y] };
    this.changed();
  }

  private addCommand(kind: ShapeKind, pl: Placement, idHint?: string): Command {
    const doc = this.host.doc();
    const def = this.host.newShapeDefaults(kind);
    const id = idHint === "preview" ? `${nextShapeId(doc, kind)}` : nextShapeId(doc, kind);
    return {
      type: "addShape",
      shape: {
        id,
        name: def.name,
        geometry: pl.geometry,
        transform: pl.transform,
        material: def.material,
        role: { kind: "none" },
      },
    };
  }

  /** Luftmasse (Task_59): Rechteck aus dem strömenden Fluid an Position 0, Anfangstemperatur der Szene. */
  private airMassCommand(pl: Placement): Command {
    const doc = this.host.doc();
    const id = nextShapeId(doc, "L");
    return addAirMass(doc, {
      id,
      name: this.host.airMassName?.() ?? id,
      geometry: pl.geometry,
      transform: pl.transform,
      temperature: doc.initialTemperature,
    });
  }

  private placeCommand(id: string, pl: Placement): Command {
    return {
      type: "batch",
      commands: [
        { type: "updateShape", id, changes: { geometry: pl.geometry } },
        { type: "transformShape", id, transform: { x: pl.transform.x, y: pl.transform.y } },
      ],
    };
  }

  /** Kommando, das das Dokument in den letzten Vorschaustand überführt. */
  private finalCommand(g: Gesture, last: SceneDocument): Command | null {
    switch (g.kind) {
      case "draw": {
        if (g.airMass) {
          const s = last.shapes[0];
          return s ? { type: "addShape", shape: s, index: 0 } : null;
        }
        const s = last.shapes[last.shapes.length - 1];
        return s ? { type: "addShape", shape: s } : null;
      }
      case "rotate":
        return this.rotationCommand(g.origs, last);
      case "move": {
        const s = last.shapes.find((x) => x.id === g.id);
        if (!s) return null;
        const t = s.transform;
        const o = g.orig.transform;
        if (t.x === o.x && t.y === o.y && t.rotation === o.rotation) return null;
        return { type: "transformShape", id: g.id, transform: { ...t } };
      }
      case "resize": {
        const s = last.shapes.find((x) => x.id === g.id);
        return s ? this.placeCommand(g.id, { geometry: s.geometry, transform: s.transform }) : null;
      }
      case "sensorDraw": {
        const s = sceneSensors(last).at(-1);
        return s ? { type: "addSensor", sensor: s } : null;
      }
      case "sensorMove": {
        const s = sceneSensors(last).find((x) => x.id === g.id);
        if (!s || (s.x === g.orig.x && s.y === g.orig.y)) return null;
        return { type: "updateSensor", id: g.id, changes: { x: s.x, y: s.y } };
      }
      case "annotMove": {
        const a = sceneAnnotations(last).find((x) => x.id === g.id);
        if (!a) return null;
        const changes =
          a.kind === "label" && g.orig.kind === "label"
            ? { dx: a.dx ?? 0, dy: a.dy ?? 0 }
            : a.kind !== "label"
              ? { x: a.x, y: a.y }
              : null;
        if (!changes || JSON.stringify(a) === JSON.stringify(g.orig)) return null;
        return { type: "updateAnnotation", id: g.id, changes };
      }
      default:
        return null;
    }
  }

  /**
   * Feldobjekt unter dem Zeiger (das zuletzt angelegte gewinnt): `back` = nur Hintergrundbilder, sonst alle
   * übrigen; Beschriftungen ohne Form zählen nicht.
   */
  annotationAt(p: PointerInput, back: boolean): string | null {
    const doc = this.host.doc();
    const w = screenToWorld(this.host.view(), [p.x, p.y]);
    const tol = ANNOT_PX[p.type] / this.host.view().scale;
    const list = sceneAnnotations(doc);
    for (let k = list.length - 1; k >= 0; k--) {
      const a = list[k] as Annotation;
      if ((a.kind === "image" && a.layer === "back") !== back) continue;
      // als Vorlage gesperrte Bilder sind im Feld nicht anklickbar (Task_76)
      if (a.kind === "image" && a.locked) continue;
      const b = annotationBox(doc, a);
      if (b && w[0] >= b.x0 - tol && w[0] <= b.x1 + tol && w[1] >= b.y0 - tol && w[1] <= b.y1 + tol)
        return a.id;
    }
    return null;
  }

  private pickAnnotation(id: string, start: [number, number]): void {
    if (this.host.selectedSensor?.()) this.host.selectSensor?.(null);
    if (this.host.selected()) this.host.select(null);
    if (id !== this.host.selectedAnnotation?.()) {
      this.host.selectAnnotation?.(id);
      this.changed();
    }
    this.gesture = { kind: "pending", start, target: "moveAnnot", id };
  }

  private clearAnnotation(): void {
    if (this.host.selectedAnnotation?.()) {
      this.host.selectAnnotation?.(null);
      this.changed();
    }
  }

  /** Klick mit dem Werkzeug „Text“: Textfeld (16 px hoch) am Punkt setzen und auswählen. */
  private placeText(at: Point): void {
    const doc = this.host.doc();
    const annotation: Annotation = {
      id: nextAnnotationId(doc),
      kind: "text",
      text: this.host.newText?.() ?? "Text",
      x: at[0],
      y: at[1],
      size: TEXT_DEFAULT_PX / this.host.view().scale,
    };
    this.host.preview(null);
    this.lastDoc = null;
    this.host.commit({ type: "addAnnotation", annotation });
    if (this.host.selected()) this.host.select(null);
    if (this.host.selectedSensor?.()) this.host.selectSensor?.(null);
    this.host.selectAnnotation?.(annotation.id);
    this._tool = "select";
    this.changed();
  }

  /** Sensor, dessen Pin unter dem Zeiger liegt (der zuletzt gezeichnete gewinnt), sonst null. */
  sensorAt(p: PointerInput): string | null {
    const v = this.host.view();
    const r = SENSOR_PX[p.type];
    let best: { id: string; d: number } | null = null;
    for (const s of sceneSensors(this.host.doc())) {
      const d = dist(worldToScreen(v, [s.x, s.y]), [p.x, p.y]);
      if (d <= r && (!best || d <= best.d)) best = { id: s.id, d };
    }
    return best?.id ?? null;
  }

  private addSensorCommand(kind: SensorKind, geo: SensorGeometry): Command {
    const doc = this.host.doc();
    const id = nextSensorId(doc, kind);
    const name = this.host.newSensorName?.(kind, id) ?? id;
    return { type: "addSensor", sensor: { id, name, ...geo } as Sensor };
  }

  /** Klick mit einem Sensor-Werkzeug: Sensor mit Standardgröße am Punkt setzen. */
  private placeSensor(kind: SensorKind, at: Point): void {
    const px = 1 / this.host.view().scale;
    const geo: SensorGeometry =
      kind === "thermometer" || kind === "anemometer"
        ? { kind, x: at[0], y: at[1] }
        : kind === "heatFlux" || kind === "volumeFlow"
          ? { kind, x: at[0], y: at[1], length: SENSOR_DEFAULT_PX.heatFlux * px, angle: 0 }
          : {
              kind,
              x: at[0],
              y: at[1],
              width: SENSOR_DEFAULT_PX.areaMean * px,
              height: SENSOR_DEFAULT_PX.areaMean * px,
            };
    const cmd = this.addSensorCommand(kind, geo);
    this.host.preview(null);
    this.lastDoc = null;
    this.host.commit(cmd);
    if (cmd.type === "addSensor") this.host.selectSensor?.(cmd.sensor.id);
    this._tool = "select";
    this.changed();
  }

  // ---------- Spline durch Passpunkte (Task_57): Klick = Passpunkt, Umschalt = Ecke, Ziehen = Tangente ----------

  private splineUp(g: Extract<Gesture, { kind: "splineNode" }>, p: PointerInput): void {
    const v = this.host.view();
    if (!g.out && this.nearSplineStart([p.x, p.y], p.type)) {
      if (this.canClose("spline")) {
        if (this.finishPolygon()) return;
      } else if (this.pts.length > 0) {
        this.host.notify?.("spline.tooFew");
        this.changed();
        return;
      }
    }
    const lastN = this.pts[this.pts.length - 1];
    if (!g.out && lastN && dist(worldToScreen(v, [lastN.x, lastN.y]), worldToScreen(v, g.at)) < 1) return;
    this.pushPoint(this.splinePoint(g), "spline");
    this.pathPointer = null;
    this.changed();
  }

  private splinePoint(g: Extract<Gesture, { kind: "splineNode" }>): FitPoint {
    const q: FitPoint = { x: g.at[0], y: g.at[1] };
    if (g.corner) q.corner = true;
    if (g.out) q.tangent = [g.out[0], g.out[1]];
    return q;
  }

  /** Liegt der Bildschirmpunkt auf dem Startpunkt des offenen Splines? */
  private nearSplineStart(at: [number, number], type: PointerInput["type"]): boolean {
    const first = this.pts[0];
    return !!first && dist(worldToScreen(this.host.view(), [first.x, first.y]), at) <= CLOSE_PX[type];
  }

  private commitNewShape(kind: ShapeKind, pl: Placement, reset: () => void): boolean {
    const cmd = this.addCommand(kind, pl);
    try {
      applyCommand(this.host.doc(), cmd);
    } catch {
      return false;
    }
    reset();
    this.host.preview(null);
    this.host.commit(cmd);
    if (cmd.type === "addShape") this.host.select(cmd.shape.id);
    this._tool = "select";
    this.changed();
    return true;
  }

  /** Entwurf des Umrisses als Kurve (sobald Spline-Abschnitte oder der Modus Spline im Spiel sind, Task_72). */
  private splineOverlay(): EditorOverlay["spline"] {
    if (this.pts.length === 0 || this.linesOnly()) return null;
    const v = this.host.view();
    const g = this.gesture;
    const pts = this.pts.slice();
    const segs = this.segs.slice();
    let closed = false;
    if (g?.kind === "splineNode") {
      pts.push(this.splinePoint(g));
      segs.push("spline");
    } else if (this.pathPointer) {
      const ps = worldToScreen(v, this.pathPointer);
      const close = this.closingKind();
      closed = this.canClose(close) && this.nearSplineStart(ps, this.polyType);
      if (closed) {
        segs.push(close);
        pts[0] = this.closingPoints(close)[0] as MixedPoint;
      } else {
        const [x, y] = this.pathPointer;
        const via = this.segMode === "arc" && !this.arcTangent ? this.arcVia : null;
        pts.push(via ? { x, y, through: via } : { x, y });
        segs.push(this.segMode === "arc" && !this.arcTangent && !via ? "line" : this.segMode);
      }
    }
    const report: ContourReport = { arcs: new Map() };
    const nodes = buildMixedContour(junctions(pts, segs, closed), segs, closed, report);
    // Radius-Chip: Bogen bis zum Zeiger (Task_73)
    const arc =
      this.segMode === "arc" && this.pathPointer && g?.kind !== "splineNode"
        ? report.arcs.get(segs.length - 1)
        : null;
    const radius = arc && this.pathPointer ? { r: arc.r, at: worldToScreen(v, this.pathPointer) } : null;
    const toS = (x: number, y: number) => worldToScreen(v, [x, y]);
    let d = "";
    const m = nodes.length;
    for (let i = 0; i < (closed ? m + 1 : m); i++) {
      const n = nodes[i % m] as PathNode;
      const [x, y] = toS(n[0], n[1]);
      if (i === 0) {
        d = `M${x} ${y}`;
        continue;
      }
      const a = nodes[i - 1] as PathNode;
      const c1 = toS(a[0] + (a[4] ?? 0), a[1] + (a[5] ?? 0));
      const c2 = toS(n[0] + (n[2] ?? 0), n[1] + (n[3] ?? 0));
      d += ` C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${x} ${y}`;
    }
    if (closed) d += " Z";
    const shown = g?.kind === "splineNode" ? pts.length : this.pts.length;
    // Linien- und Bogenpunkte (an eine Strecke bzw. einen Bogen grenzend) eckig, reine Spline-Punkte rund
    const hard = (k: SegmentKind | undefined) => k === "line" || k === "arc";
    const lineAt = (i: number) => hard(segs[i - 1]) || (i < this.pts.length - 1 && hard(segs[i]));
    const ov = pts.slice(0, shown).map((q, i): OverlayNode => {
      const at = toS(q.x, q.y);
      const t = q.tangent;
      return {
        at,
        in: t ? toS(q.x - t[0], q.y - t[1]) : null,
        out: t ? toS(q.x + t[0], q.y + t[1]) : null,
        corner: q.corner === true || lineAt(i),
      };
    });
    const via =
      this.segMode === "arc" && !this.arcTangent && this.arcVia ? worldToScreen(v, this.arcVia) : null;
    return { d, nodes: ov, canClose: this.canClose(this.closingKind()), closed, via, radius };
  }

  // ---------- Freihand ----------

  private finishFreehand(pts: [number, number][], type: PointerInput["type"]): void {
    const v = this.host.view();
    const res = strokeToPath(pts, { toWorld: (q) => screenToWorld(v, q), closePx: CLOSE_PX[type] * 1.5 });
    if ("error" in res) {
      this.host.notify?.(`freehand.${res.error}`);
      this.changed();
      return;
    }
    if (!this.commitNewShape("path", res, () => {})) this.changed();
  }

  // ---------- Messer (Task_48) ----------

  /** Messerpunkt (Bildschirm) mit Objektfang, ohne Fangraster (Task_49). */
  private knifePoint(p: PointerInput): { at: [number, number]; snapped: boolean } {
    const s = this.snapAt(p, { grid: false });
    return s.snap
      ? { at: worldToScreen(this.host.view(), s.point), snapped: true }
      : { at: [p.x, p.y], snapped: false };
  }

  /** Endpunkt der Schnittlinie; Umschalt rastet die Richtung auf 15°, sonst Objektfang. */
  private knifeEnd(a: [number, number], p: PointerInput): { at: [number, number]; snapped: boolean } {
    if (!p.shift) return this.knifePoint(p);
    this.snapShown = null;
    const L = Math.hypot(p.x - a[0], p.y - a[1]);
    const ang = Math.round(Math.atan2(p.y - a[1], p.x - a[0]) / ROTATE_STEP) * ROTATE_STEP;
    return { at: [a[0] + L * Math.cos(ang), a[1] + L * Math.sin(ang)], snapped: false };
  }

  /**
   * Schneidet die ausgewählten Körper (ohne Auswahl: alle) entlang a–b; Teile danach ausgewählt. Gefangene
   * Endpunkte liegen genau auf einer Kontur: die Linie läuft dort minimal darüber hinaus, damit der Schnitt
   * durchtrennt (Task_49).
   */
  private finishKnife(a: [number, number], b: [number, number], aSnap = false, bSnap = false): void {
    const v = this.host.view();
    const doc = this.host.doc();
    const sel = (this.host.selection?.() ?? []).filter((id) => doc.shapes.some((s) => s.id === id));
    const wa = screenToWorld(v, a);
    const wb = screenToWorld(v, b);
    const L = Math.hypot(wb[0] - wa[0], wb[1] - wa[1]);
    if (L > 0 && (aSnap || bSnap)) {
      const e = (KNIFE_EXTEND * Math.max(doc.domain.width, doc.domain.height)) / L;
      const ex = (wb[0] - wa[0]) * e;
      const ey = (wb[1] - wa[1]) * e;
      if (aSnap) {
        wa[0] -= ex;
        wa[1] -= ey;
      }
      if (bSnap) {
        wb[0] += ex;
        wb[1] += ey;
      }
    }
    const line = [...wa, ...wb];
    const info = { locked: 0 };
    try {
      const cmd = knifeShapes(doc, line, sel.length > 0 ? sel : undefined, info);
      this.host.commit(cmd);
      const ids =
        cmd.type === "batch" ? cmd.commands.flatMap((c) => (c.type === "addShape" ? [c.shape.id] : [])) : [];
      if (this.host.setSelection) this.host.setSelection(ids);
      else this.host.select(ids[ids.length - 1] ?? null);
      if (info.locked > 0) this.host.notify?.("knife.locked");
    } catch (e) {
      if (!(e instanceof BooleanError)) throw e;
      this.host.notify?.(info.locked > 0 ? "knife.locked" : "knife.noCut");
    }
  }

  // ---------- Knotenmodus ----------

  /** ID der Form im Knotenmodus (null = aus). */
  get nodeEditId(): string | null {
    return this.nodeId;
  }

  /** Knotenmodus für ein Polygon bzw. eine Pfadform öffnen. */
  editNodes(id: string): boolean {
    const s = this.host.doc().shapes.find((x) => x.id === id);
    if (!s || (s.geometry.kind !== "polygon" && s.geometry.kind !== "path")) return false;
    // Knotenbearbeitung ändert den Umriss: nicht bei gesperrter Größe (Task_27)
    if (shapeLock(s).size) {
      this.host.notify?.("lock.locked");
      return false;
    }
    if (this._tool !== "select") this.setTool("select");
    this.nodeId = id;
    this.activeNode = null;
    this.activeSeg = null;
    this.nodeSel = [];
    if (this.host.selected() !== id) this.host.select(id);
    this.changed();
    return true;
  }

  private nodeShape(): Shape | null {
    const id = this.nodeId;
    const s = id ? this.host.doc().shapes.find((x) => x.id === id) : undefined;
    if (!s || (s.geometry.kind !== "polygon" && s.geometry.kind !== "path")) {
      this.nodeId = null;
      return null;
    }
    return s;
  }

  private nodesOverlay(): EditorOverlay["nodes"] {
    const s0 = this.nodeShape();
    if (!s0) return null;
    // während des Ziehens zeigt das Overlay den Vorschaustand
    const g = this.gesture;
    const s = g?.kind === "nodeDrag" && g.valid ? { ...s0, geometry: g.valid } : s0;
    const v = this.host.view();
    const toS = (x: number, y: number) => worldToScreen(v, localToWorld(s.transform, [x, y]));
    const pg = toPath(s.geometry);
    const points: OverlayNode[] = [];
    let active: number | null = null;
    let activeSegment: number | null = null;
    const selected: number[] = [];
    pg.contours.forEach((c, ci) => {
      c.forEach((n, ni) => {
        if (this.activeNode?.[0] === ci && this.activeNode[1] === ni) active = points.length;
        if (this.nodeSel.some((q) => q[0] === ci && q[1] === ni)) selected.push(points.length);
        if (this.activeSeg?.[0] === ci && this.activeSeg[1] === ni) activeSegment = points.length;
        const ov = overlayNode(n, toS);
        points.push(this.handlesShown(s0.geometry, ci, ni) ? ov : { ...ov, in: null, out: null });
      });
    });
    return { points, active, activeSegment, selected };
  }

  /** Knoten bzw. Griff unter dem Zeiger (Griffe zuerst). */
  private nodeTargetAt(p: PointerInput): NodeTarget | null {
    const s = this.nodeShape();
    if (!s) return null;
    const v = this.host.view();
    const r = HANDLE_PX[p.type];
    const toS = (x: number, y: number) => worldToScreen(v, localToWorld(s.transform, [x, y]));
    let best: { t: NodeTarget; d: number } | null = null;
    const pg = toPath(s.geometry);
    for (const part of ["in", "out", "node"] as const) {
      pg.contours.forEach((c, ci) => {
        c.forEach((n, ni) => {
          const ov = overlayNode(n, toS);
          if (part !== "node" && !this.handlesShown(s.geometry, ci, ni)) return;
          const q = part === "node" ? ov.at : ov[part];
          if (!q) return;
          const d = dist(q, [p.x, p.y]);
          if (d <= r && (!best || d < best.d)) best = { t: { ci, ni, part }, d };
        });
      });
      if (best) return (best as { t: NodeTarget }).t;
    }
    return null;
  }

  /** Kante unter dem Zeiger: Kontur, Segment, Parameter t des nächsten Punkts. */
  private segmentAt(p: PointerInput): { ci: number; si: number; t: number } | null {
    const s = this.nodeShape();
    if (!s) return null;
    const v = this.host.view();
    const r = HANDLE_PX[p.type];
    let best: { ci: number; si: number; t: number; d: number } | null = null;
    toPath(s.geometry).contours.forEach((c, ci) => {
      segmentsOf(c).forEach((seg, si) => {
        for (let k = 0; k <= 64; k++) {
          const t = k / 64;
          const q = worldToScreen(v, localToWorld(s.transform, cubicPoint(seg, t)));
          const d = dist(q, [p.x, p.y]);
          if (d <= r && (!best || d < best.d)) best = { ci, si, t, d };
        }
      });
    });
    if (!best) return null;
    const b = best as { ci: number; si: number; t: number };
    // Endpunkte gehören zum Knoten, nicht zur Kante
    return b.t > 0 && b.t < 1 ? { ci: b.ci, si: b.si, t: b.t } : null;
  }

  /** Zeiger-Druck im Knotenmodus. @returns true, wenn er dort verarbeitet wurde */
  private nodeDown(p: PointerInput): boolean {
    const start: [number, number] = [p.x, p.y];
    const t = this.nodeTargetAt(p);
    if (t && t.part === "node" && p.shift) {
      // Umschalt-Klick (Task_74): Knoten zur Auswahl hinzufügen bzw. herausnehmen, ohne Ziehen
      const i = this.nodeSel.findIndex((q) => q[0] === t.ci && q[1] === t.ni);
      if (i >= 0) this.nodeSel.splice(i, 1);
      else this.nodeSel.push([t.ci, t.ni]);
      this.nodeSel.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      this.activeNode = i >= 0 ? (this.nodeSel[this.nodeSel.length - 1] ?? null) : [t.ci, t.ni];
      this.activeSeg = null;
      this.gesture = null;
      this.changed();
      return true;
    }
    if (t) {
      this.activeNode = [t.ci, t.ni];
      if (!this.nodeSel.some((q) => q[0] === t.ci && q[1] === t.ni) || t.part === "node")
        this.nodeSel = [[t.ci, t.ni]];
      this.activeSeg = null;
      this.gesture = { kind: "nodePending", start, target: t };
      this.changed();
      return true;
    }
    const seg = this.segmentAt(p);
    if (seg) {
      this.activeSeg = [seg.ci, seg.si];
      this.activeNode = null;
      this.nodeSel = [];
      this.gesture = null;
      this.changed();
      return true;
    }
    const s = this.nodeShape();
    if (s && containsPoint(s, screenToWorld(this.host.view(), start))) {
      this.activeNode = null;
      this.activeSeg = null;
      this.nodeSel = [];
      return false;
    }
    // Klick daneben beendet den Knotenmodus
    this.nodeId = null;
    this.activeNode = null;
    this.activeSeg = null;
    this.nodeSel = [];
    this.changed();
    return false;
  }

  private nodeDragMove(g: Extract<Gesture, { kind: "nodeDrag" }>, p: PointerInput): void {
    const w = this.world(p, !p.alt && g.target.part === "node");
    const local = worldToLocal(g.orig.transform, w);
    const pg = toPath(g.orig.geometry);
    const { ci, ni, part } = g.target;
    // Passpunkt-Splines (Task_57): automatische Knoten rechnen neu, feste behalten ihre Griffe
    const next =
      part === "node"
        ? moveFitNode(pg, ci, ni, local)
        : moveFitHandle(pg, ci, ni, part, local, { free: p.alt === true });
    if (validatePath(next) !== null) return; // letzter gültiger Stand bleibt
    const geo = fromPath(next, g.orig.geometry);
    g.valid = geo;
    this.showPreview({ type: "updateShape", id: g.orig.id, changes: { geometry: geo } });
    this.changed();
  }

  private commitNodeGeometry(orig: Shape, pg: PathGeometry | Geometry): boolean {
    const p = pg.kind === "path" ? pg : toPath(pg);
    if (validatePath(p) !== null) return false;
    const geo = fromPath(p, orig.geometry);
    const cmd: Command = { type: "updateShape", id: orig.id, changes: { geometry: geo } };
    try {
      applyCommand(this.host.doc(), cmd);
    } catch {
      return false;
    }
    this.host.commit(cmd);
    return true;
  }

  /** Aktiven Knoten löschen (Entf im Knotenmodus). */
  deleteActiveNode(): boolean {
    const s = this.nodeShape();
    const a = this.activeNode;
    if (!s || !a) return false;
    const g = deleteFitNode(toPath(s.geometry), a[0], a[1]);
    if (!g || !this.commitNodeGeometry(s, g)) return false;
    this.activeNode = null;
    this.nodeSel = [];
    this.changed();
    return true;
  }

  /** Aktive Kante gerade ↔ gekrümmt. */
  toggleActiveSegment(): boolean {
    const s = this.nodeShape();
    const a = this.activeSeg;
    if (!s || !a) return false;
    const ok = this.commitNodeGeometry(s, toggleSegment(toPath(s.geometry), a[0], a[1]));
    this.changed();
    return ok;
  }

  /** Aktiven Knoten glatt ↔ Ecke umschalten (Task_57). */
  toggleActiveNode(): boolean {
    const s = this.nodeShape();
    const a = this.activeNode;
    if (!s || !a) return false;
    const ok = this.commitNodeGeometry(s, toggleNodeCorner(toPath(s.geometry), a[0], a[1]));
    this.changed();
    return ok;
  }

  /**
   * Griffe, die im Knotenmodus sichtbar und greifbar sind (Task_57): beim aktiven Knoten und bei festen
   * Knoten (Griffe vom Nutzer bzw. nicht aus der Passpunkt-Rechnung); automatische Knoten zeigen ihren
   * Tangentengriff erst, wenn sie gewählt sind. Zwischengespeichert je Geometrie.
   */
  private handlesShown(g: Geometry, ci: number, ni: number): boolean {
    if (this.activeNode?.[0] === ci && this.activeNode[1] === ni) return true;
    let auto = this.autoCache.get(g);
    if (!auto) {
      auto = toPath(g).contours.map((c) => autoNodes(c));
      this.autoCache.set(g, auto);
    }
    return !auto[ci]?.[ni];
  }

  /** Aktiver Knoten bzw. aktive Kante im Knotenmodus (für den Inspector). */
  get nodeSelection(): {
    node: [number, number] | null;
    segment: [number, number] | null;
    /** alle gewählten Knoten (Mehrfachauswahl, Task_74) */
    nodes: [number, number][];
  } {
    return { node: this.activeNode, segment: this.activeSeg, nodes: this.nodeSel.map((q) => [q[0], q[1]]) };
  }

  /**
   * Ecken abrunden bzw. fasen (Task_74): im Knotenmodus die gewählten Knoten (ohne Auswahl alle Ecken), sonst
   * alle Ecken der gewählten Form. `preview`: nur Vorschau ohne Historie (Inspector-Scrubben), Fehler still.
   * Sonst genau ein Kommando, Hinweise `fillet.limited`/`fillet.skipped`/`fillet.none`/`lock.locked`.
   * @returns Bericht oder null, wenn nichts geändert wurde
   */
  fillet(size: number, mode: FilletMode, preview = false): FilletReport | null {
    const d = this.host.doc();
    const s = this.nodeId ? this.nodeShape() : d.shapes.find((x) => x.id === this.host.selected());
    if (!s) return null;
    const lock = shapeLock(s);
    if (lock.size || lock.position) {
      if (preview) this.host.preview(null);
      else this.host.notify?.("lock.locked");
      return null;
    }
    let nodes: number[] | null = null;
    if (this.nodeId === s.id && this.nodeSel.length > 0) {
      const lens = toPath(s.geometry).contours.map((c) => c.length);
      nodes = this.nodeSel.map(([ci, ni]) => lens.slice(0, ci).reduce((a, b) => a + b, 0) + ni);
    }
    let res: ReturnType<typeof filletGeometry>;
    try {
      res = filletGeometry(s.geometry, nodes, size, mode);
    } catch (e) {
      if (!(e instanceof FilletError)) throw e;
      if (preview) this.host.preview(null);
      else this.host.notify?.(e.code === "invalid" ? "fillet.invalid" : "fillet.none");
      return null;
    }
    const cmd: Command = { type: "updateShape", id: s.id, changes: { geometry: res.geometry } };
    let next: SceneDocument;
    try {
      next = applyCommand(d, cmd).doc;
    } catch {
      if (preview) this.host.preview(null);
      else this.host.notify?.("fillet.invalid");
      return null;
    }
    const report: FilletReport = { applied: res.applied, skipped: res.skipped, limited: res.limited };
    if (preview) {
      this.host.preview(next);
      return report;
    }
    this.host.preview(null);
    this.host.commit(cmd);
    this.activeNode = null;
    this.activeSeg = null;
    this.nodeSel = [];
    if (report.limited.length > 0) this.host.notify?.("fillet.limited");
    else if (report.skipped.length > 0) this.host.notify?.("fillet.skipped");
    this.changed();
    return report;
  }

  /**
   * Kontur der gewählten Form glätten (Task_80, `smoothGeometry`): Geraden werden Strecken, Kurven G1-stetig,
   * Ecken bleiben scharf (`corners`). `preview`: nur Vorschau ohne Historie (Inspector-Regler), Fehler still. Sonst
   * genau ein Kommando (eine Undo-Stufe); Hinweise `lock.locked` bzw. `smooth.invalid`.
   * @returns Knotenzahl des Ergebnisses oder null, wenn nichts geändert wurde
   */
  smoothShape(tolerance: number, corners = true, preview = false): { nodes: number } | null {
    const d = this.host.doc();
    const s = d.shapes.find((x) => x.id === this.host.selected());
    if (!s) return null;
    const lock = shapeLock(s);
    if (lock.size || lock.position) {
      if (preview) this.host.preview(null);
      else this.host.notify?.("lock.locked");
      return null;
    }
    let geometry: PathGeometry;
    try {
      geometry = smoothGeometry(s.geometry, tolerance, corners);
    } catch (e) {
      if (!(e instanceof SmoothError)) throw e;
      if (preview) this.host.preview(null);
      else this.host.notify?.("smooth.invalid");
      return null;
    }
    const cmd: Command = { type: "updateShape", id: s.id, changes: { geometry } };
    let next: SceneDocument;
    try {
      next = applyCommand(d, cmd).doc;
    } catch {
      if (preview) this.host.preview(null);
      else this.host.notify?.("smooth.invalid");
      return null;
    }
    const nodes = geometry.contours.reduce((n, c) => n + c.length, 0);
    if (preview) {
      this.host.preview(next);
      return { nodes };
    }
    this.host.preview(null);
    this.host.commit(cmd);
    this.changed();
    return { nodes };
  }

  /** Zeigertyp des offenen Polygons (für Trefferradien in der Darstellung). */
  get polygonPointerType(): PointerInput["type"] {
    return this.polyType;
  }
}

function orient(a: Point, b: Point, c: Point): number {
  return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
}

/** Echte Kreuzung zweier Strecken (Berühren an Endpunkten zählt nicht). */
function segmentsCross(a: Point, b: Point, c: Point, d: Point): boolean {
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

/**
 * Sensor aus einer Ziehgeste a → b: Thermometer am Endpunkt; Wärmestromlinie von a nach b mit der Normalen
 * rechts der Zugrichtung (nach oben ziehen → Fluss nach +x); Bereichsmittel als Rechteck a–b.
 */
/** Verschiebung eines Feldobjekts: Beschriftung über den Versatz zur Form, sonst über die Lage. */
function annotationOffset(a: Annotation, dx: number, dy: number): AnnotationChanges {
  return a.kind === "label" ? { dx: (a.dx ?? 0) + dx, dy: (a.dy ?? 0) + dy } : { x: a.x + dx, y: a.y + dy };
}

export function sensorFromDrag(kind: SensorKind, a: Point, b: Point, minSize: number): SensorGeometry {
  if (kind === "thermometer" || kind === "anemometer") return { kind, x: b[0], y: b[1] };
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (kind === "heatFlux" || kind === "volumeFlow") {
    const len = Math.max(minSize, Math.hypot(dx, dy));
    const angle = Math.hypot(dx, dy) > 0 ? Math.atan2(dy, dx) - Math.PI / 2 : 0;
    return {
      kind,
      x: (a[0] + b[0]) / 2,
      y: (a[1] + b[1]) / 2,
      length: len,
      angle: Math.atan2(Math.sin(angle), Math.cos(angle)),
    };
  }
  return {
    kind,
    x: (a[0] + b[0]) / 2,
    y: (a[1] + b[1]) / 2,
    width: Math.max(minSize, Math.abs(dx)),
    height: Math.max(minSize, Math.abs(dy)),
  };
}

function overlayNode(n: PathNode, toS: (x: number, y: number) => [number, number]): OverlayNode {
  const at = toS(n[0], n[1]);
  if (n.length < 6) return { at, in: null, out: null };
  const ix = n[2] as number;
  const iy = n[3] as number;
  const ox = n[4] as number;
  const oy = n[5] as number;
  return {
    at,
    in: ix !== 0 || iy !== 0 ? toS(n[0] + ix, n[1] + iy) : null,
    out: ox !== 0 || oy !== 0 ? toS(n[0] + ox, n[1] + oy) : null,
  };
}

/** Pfad zurück in die Ausgangsart: ein Polygon bleibt Polygon, solange alle Kanten gerade sind. */
function fromPath(p: PathGeometry, orig: Geometry): Geometry {
  if (orig.kind !== "polygon" || p.contours.length !== 1) return p;
  const c = p.contours[0] as readonly PathNode[];
  const straight = c.every((n) => n.length < 6 || (n[2] === 0 && n[3] === 0 && n[4] === 0 && n[5] === 0));
  return straight ? { kind: "polygon", points: c.map((n) => [n[0], n[1]] as [number, number]) } : p;
}
