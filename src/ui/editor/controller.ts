// Zeiger-Gesten des Editors (Maus, Stift, Touch) als Zustandsautomat ohne DOM. Eingaben sind
// Bildschirmpunkte im Feld-Viewport; Ausgaben gehen an den Host: Live-Vorschau des Dokuments während
// einer Geste (ohne Historie), genau ein Kommando beim Loslassen, Auswahl und Ansicht.

import { applyCommand, type Command } from "../../core/scene/commands";
import { isSimplePolygon, type Point } from "../../core/scene/geometry";
import { nextSensorId, sceneSensors } from "../../core/scene/sensors";
import type { SceneDocument, Sensor, SensorGeometry, SensorKind, Shape } from "../../core/scene/types";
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
  rotateShape,
  type ShapeKind,
  shapeFromDrag,
} from "./shape-ops";
import { snap, snapStep } from "./units";
import { panBy, screenToWorld, type View, worldToScreen, zoomAt } from "./viewport";

export type Tool = "select" | "rect" | "ellipse" | "polygon" | SensorKind | "hand" | "zoom";
export const TOOLS: readonly Tool[] = [
  "select",
  "rect",
  "ellipse",
  "polygon",
  "thermometer",
  "heatFlux",
  "areaMean",
  "anemometer",
  "hand",
  "zoom",
];
export const SENSOR_TOOLS: readonly SensorKind[] = ["thermometer", "heatFlux", "areaMean", "anemometer"];
export const isSensorTool = (t: Tool): t is SensorKind => (SENSOR_TOOLS as readonly string[]).includes(t);

export interface PointerInput {
  /** pointerId */
  id: number;
  /** Bildschirm-Pixel im Feld-Viewport */
  x: number;
  y: number;
  type: "mouse" | "pen" | "touch";
  shift?: boolean;
  /** Alt: Fangraster aus (Zoom-Werkzeug: herauszoomen) */
  alt?: boolean;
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
}

/** Overlay-Zustand für die Darstellung (Bildschirm-Pixel bzw. m für Maße). */
export interface EditorOverlay {
  /** Maße der Form während Zeichnen/Skalieren, m; `at` = Bildschirmposition des Maß-Chips */
  dims: { w: number; h: number; at: [number, number] } | null;
  /** offenes Polygon: gesetzte Punkte und Gummiband zum Zeiger (Bildschirm) */
  polygon: { points: [number, number][]; rubber: [number, number] | null; canClose: boolean } | null;
}

type Gesture =
  | {
      kind: "pending";
      start: [number, number];
      target: "move" | "draw" | "pan" | "zoom" | "sensor" | "moveSensor";
      id?: string;
    }
  | { kind: "sensorDraw"; sensor: SensorKind; a: Point }
  | { kind: "sensorMove"; id: string; start: Point; orig: Sensor }
  | { kind: "draw"; shape: "rect" | "ellipse"; a: Point }
  | { kind: "move"; id: string; start: Point; orig: Shape }
  | { kind: "resize"; id: string; handle: Handle; orig: Shape }
  | { kind: "rotate"; id: string; start: Point; orig: Shape }
  | { kind: "pan"; last: [number, number] }
  | { kind: "pinch" };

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
const WHEEL_ZOOM = 0.0015;
/** Trefferradius eines Sensor-Pins (px): Pin 14 px; Touch halbe --touch-target. */
const SENSOR_PX = { mouse: 8, pen: 10, touch: 22 } as const;
/** Standardgrößen per Klick gesetzter Sensoren (Bildschirm-px): Linienlänge, Rechteckkante. */
const SENSOR_DEFAULT_PX = { heatFlux: 60, areaMean: 40 } as const;
const CLICK_ZOOM = 2;

const dist = (a: readonly number[], b: readonly number[]) =>
  Math.hypot((a[0] as number) - (b[0] as number), (a[1] as number) - (b[1] as number));

export class EditorController {
  private _tool: Tool = "select";
  private gesture: Gesture | null = null;
  private poly: Point[] = [];
  private polyPointer: [number, number] | null = null;
  private polyType: PointerInput["type"] = "mouse";
  private dims: EditorOverlay["dims"] = null;
  private lastDoc: SceneDocument | null = null;
  /** aktive Zeiger (für Zwei-Finger-Gesten) */
  private readonly pointers = new Map<number, [number, number]>();
  private pinchStart: { d: number; mid: [number, number]; view: View } | null = null;
  private readonly listeners = new Set<() => void>();

  constructor(private readonly host: EditorHost) {}

  get tool(): Tool {
    return this._tool;
  }

  setTool(t: Tool): void {
    this.cancel();
    this._tool = t;
    this.changed();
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
      this.poly.length > 0
        ? {
            points: this.poly.map((p) => worldToScreen(v, p)),
            rubber: this.polyPointer,
            canClose: this.poly.length >= 3,
          }
        : null;
    return { dims: this.dims, polygon };
  }

  /** Läuft gerade eine Geste oder ein offenes Polygon? */
  get busy(): boolean {
    return this.gesture !== null || this.poly.length > 0;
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
    const v = this.host.view();
    const hp = handlePoints(s);
    const r = HANDLE_PX[p.type];
    let best: { handle: Handle; d: number } | null = null;
    for (const h of HANDLES) {
      const d = dist(worldToScreen(v, hp[h]), [p.x, p.y]);
      if (d <= r && (!best || d < best.d)) best = { handle: h, d };
    }
    if (best) return { handle: best.handle, rotate: false };
    const inside = containsPoint(s, screenToWorld(v, [p.x, p.y]));
    if (inside) return null;
    for (const h of ["tl", "tr", "br", "bl"] as const) {
      if (dist(worldToScreen(v, hp[h]), [p.x, p.y]) <= r + ROTATE_PX[p.type])
        return { handle: h, rotate: true };
    }
    return null;
  }

  /** CSS-Cursor für die Zeigerposition (Hover). */
  cursorAt(p: PointerInput): string {
    switch (this._tool) {
      case "hand":
        return this.gesture?.kind === "pan" ? "grabbing" : "grab";
      case "zoom":
        return p.alt ? "zoom-out" : "zoom-in";
      case "rect":
      case "ellipse":
      case "polygon":
      case "thermometer":
      case "heatFlux":
      case "areaMean":
      case "anemometer":
        return "crosshair";
      case "select": {
        if (this.sensorAt(p)) return "move";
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
    this.pointers.set(p.id, [p.x, p.y]);
    if (this.pointers.size === 2 && p.type === "touch") {
      // zweiter Finger: laufende Geste verwerfen, Pinch/Schwenken beginnen
      this.abortGesture();
      const [a, b] = [...this.pointers.values()] as [[number, number], [number, number]];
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
    switch (this._tool) {
      case "hand":
        this.gesture = { kind: "pan", last: start };
        return;
      case "zoom":
        this.gesture = { kind: "pending", start, target: "zoom" };
        return;
      case "rect":
      case "ellipse":
        this.gesture = { kind: "pending", start, target: "draw" };
        return;
      case "polygon":
        this.polygonClick(p);
        return;
      case "thermometer":
      case "heatFlux":
      case "areaMean":
      case "anemometer":
        this.gesture = { kind: "pending", start, target: "sensor" };
        return;
      case "select": {
        const hitS = this.sensorAt(p);
        if (hitS) {
          if (hitS !== this.host.selectedSensor?.()) {
            this.host.selectSensor?.(hitS);
            this.changed();
          }
          this.gesture = { kind: "pending", start, target: "moveSensor", id: hitS };
          return;
        }
        const h = this.handleAt(p);
        const s = this.selectedShape();
        if (h && s) {
          this.gesture = h.rotate
            ? { kind: "rotate", id: s.id, start: screenToWorld(this.host.view(), start), orig: s }
            : { kind: "resize", id: s.id, handle: h.handle, orig: s };
          return;
        }
        const tol = HANDLE_PX[p.type] / 4 / this.host.view().scale;
        const id = hitShape(this.host.doc(), screenToWorld(this.host.view(), start), tol);
        if (this.host.selectedSensor?.()) {
          this.host.selectSensor?.(null);
          this.changed();
        }
        if (id !== this.host.selected()) {
          this.host.select(id);
          this.changed();
        }
        this.gesture = id ? { kind: "pending", start, target: "move", id } : null;
        return;
      }
    }
  }

  move(p: PointerInput): void {
    if (this.pointers.has(p.id)) this.pointers.set(p.id, [p.x, p.y]);
    const g = this.gesture;
    if (this._tool === "polygon" && !g) {
      this.polyType = p.type;
      this.polyPointer = [p.x, p.y];
      this.polygonPreview(p);
      this.changed();
      return;
    }
    if (!g) return;
    if (g.kind === "pinch") {
      this.pinchMove();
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
        const b = this.world(p, snapOn);
        const pl = shapeFromDrag(cur.shape, cur.a, b, { square: p.shift, minSize: this.minSize() });
        this.showPreview(this.addCommand(cur.shape, pl));
        this.setDims(pl, p);
        return;
      }
      case "move": {
        const w = screenToWorld(this.host.view(), [p.x, p.y]);
        let dx = w[0] - cur.start[0];
        let dy = w[1] - cur.start[1];
        if (p.shift) {
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        if (snapOn) {
          const st = snapStep(this.host.view().scale);
          dx = snap(dx, st);
          dy = snap(dy, st);
        }
        const pl = moveShape(cur.orig, dx, dy);
        this.showPreview({
          type: "transformShape",
          id: cur.id,
          transform: { x: pl.transform.x, y: pl.transform.y },
        });
        return;
      }
      case "resize": {
        const pl = resizeShape(cur.orig, cur.handle, this.world(p, snapOn), {
          keepAspect: p.shift,
          minSize: this.minSize(),
        });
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
      case "rotate": {
        const pl = rotateShape(cur.orig, cur.start, screenToWorld(this.host.view(), [p.x, p.y]), {
          ...(p.shift ? { step: ROTATE_STEP } : {}),
        });
        this.showPreview({
          type: "transformShape",
          id: cur.id,
          transform: { rotation: pl.transform.rotation },
        });
        return;
      }
    }
  }

  up(p: PointerInput): void {
    this.pointers.delete(p.id);
    const g = this.gesture;
    if (!g) return;
    if (g.kind === "pinch") {
      if (this.pointers.size === 0) {
        this.gesture = null;
        this.pinchStart = null;
      }
      return;
    }
    if (g.kind === "pending" && g.target === "sensor" && isSensorTool(this._tool)) {
      this.gesture = null;
      this.placeSensor(this._tool, this.world(p, !p.alt));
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
          this.host.select(last.shapes[last.shapes.length - 1]?.id ?? null);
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
    this.abortGesture();
    this.poly = [];
    this.polyPointer = null;
    this.pointers.clear();
    this.pinchStart = null;
    if (had) this.changed();
    return had;
  }

  private abortGesture(): void {
    const g = this.gesture;
    this.gesture = null;
    this.dims = null;
    if (this.lastDoc || this.poly.length > 0 || (g && g.kind !== "pending" && g.kind !== "pan")) {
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
    if (this._tool === "polygon") {
      this.finishPolygon();
      return null;
    }
    const id = hitShape(this.host.doc(), screenToWorld(this.host.view(), [p.x, p.y]));
    if (id) this.host.select(id);
    return id;
  }

  /** Schließt das offene Polygon (Enter). @returns true, wenn eine Form entstanden ist */
  finishPolygon(): boolean {
    const pts = this.poly;
    if (pts.length < 3 || !isSimplePolygon(pts)) return false;
    const pl = polygonFromPoints(pts);
    const cmd = this.addCommand("polygon", pl);
    this.poly = [];
    this.polyPointer = null;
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

  /** Entfernt den letzten Polygonpunkt (Rücktaste). @returns true, wenn ein Polygon offen war */
  removeLastPoint(): boolean {
    if (this.poly.length === 0) return false;
    this.poly = this.poly.slice(0, -1);
    if (this.poly.length === 0) this.host.preview(null);
    this.changed();
    return true;
  }

  private polygonClick(p: PointerInput): void {
    this.polyType = p.type;
    const w = this.world(p, !p.alt);
    const v = this.host.view();
    const r = CLOSE_PX[p.type];
    const first = this.poly[0];
    const last = this.poly[this.poly.length - 1];
    if (this.poly.length >= 3) {
      if (
        (first && dist(worldToScreen(v, first), [p.x, p.y]) <= r) ||
        (last && dist(worldToScreen(v, last), [p.x, p.y]) <= r)
      ) {
        if (this.finishPolygon()) return;
      }
    }
    if (last && dist(worldToScreen(v, last), worldToScreen(v, w)) < 1) return;
    const next = [...this.poly, w];
    // nur Punkte zulassen, die das Polygon einfach lassen (Kanten kreuzen sich nicht)
    if (next.length >= 3 && !isSimplePolygon(next) && !this.openChainOk(next)) return;
    this.poly = next;
    this.polyPointer = [p.x, p.y];
    this.polygonPreview(p);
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

  private polygonPreview(p: PointerInput): void {
    if (this.poly.length < 2) return;
    const cur = this.world(p, !p.alt);
    const pts = [...this.poly, cur];
    if (!isSimplePolygon(pts)) return;
    this.showPreview(this.addCommand("polygon", polygonFromPoints(pts), "preview"));
  }

  private startDrag(g: Extract<Gesture, { kind: "pending" }>, p: PointerInput): void {
    const v = this.host.view();
    switch (g.target) {
      case "draw": {
        const kind = this._tool === "ellipse" ? "ellipse" : "rect";
        const a = screenToWorld(v, g.start);
        const st = snapStep(v.scale);
        this.gesture = { kind: "draw", shape: kind, a: p.alt ? a : [snap(a[0], st), snap(a[1], st)] };
        return;
      }
      case "move": {
        const s = this.host.doc().shapes.find((x) => x.id === g.id);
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
      case "pan":
        this.gesture = { kind: "pan", last: g.start };
        return;
      case "zoom":
        // Ziehen mit dem Zoom-Werkzeug schwenkt
        this.gesture = { kind: "pan", last: g.start };
        return;
    }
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
    if (g.kind === "polygon") return;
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
        const s = last.shapes[last.shapes.length - 1];
        return s ? { type: "addShape", shape: s } : null;
      }
      case "move":
      case "rotate": {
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
      default:
        return null;
    }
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
        : kind === "heatFlux"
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
export function sensorFromDrag(kind: SensorKind, a: Point, b: Point, minSize: number): SensorGeometry {
  if (kind === "thermometer") return { kind, x: b[0], y: b[1] };
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  if (kind === "heatFlux") {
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
