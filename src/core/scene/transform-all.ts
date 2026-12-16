// „Alles verschieben/skalieren“ (Task_42): eine Ähnlichkeitsabbildung p' = o + s(p − o) + d auf alle Lagen und
// Größen der Szene als ein Kommando (Stapel, ein Undo). Kern, ohne DOM.
//
// Betroffen: Formen (Lage, Geometrie, Wanddicke der Behälter, Heliostat-Ziel), Sensoren (Lage, Länge, Fläche),
// Feldobjekte (Lage, Größe, Versatz der Beschriftung; Schriftgröße bleibt), Partikel (Lage, Drehmitte der
// Bahn; Durchmesser bleibt, er ist physikalisch), Partikelquellen (Lage, Breite), Verschatter (Lage, Größe),
// radiale Schwerkraft (Mitte). Gebiet, Gitter, Stoffwerte, Leistungen und Drehwinkel bleiben unverändert.

import { type Command, CommandError } from "./commands";
import type { Annotation, Container, Geometry, PathNode, SceneDocument, Sensor } from "./types";

export interface TransformAllOptions {
  /** Maßstab s (> 0), Standard 1 */
  scale?: number;
  /** Verschiebung, m (Standard 0) */
  dx?: number;
  dy?: number;
  /** Bezugspunkt der Skalierung, m (Standard: Gebietsmitte) */
  origin?: { x: number; y: number };
}

function scaleGeometry(g: Geometry, s: number): Geometry {
  switch (g.kind) {
    case "rect":
    case "ellipse":
      return { kind: g.kind, width: g.width * s, height: g.height * s };
    case "polygon":
      return { kind: "polygon", points: g.points.map(([x, y]) => [x * s, y * s] as const) };
    case "path":
      return {
        kind: "path",
        contours: g.contours.map((c) => c.map((n) => n.map((v) => v * s) as unknown as PathNode)),
      };
  }
}

function scaleContainer(c: Container, s: number): Container {
  const w = c.wallThickness;
  return {
    ...c,
    wallThickness:
      typeof w === "number"
        ? w * s
        : { left: w.left * s, right: w.right * s, bottom: w.bottom * s, top: w.top * s },
  };
}

/** Stapelkommando für die Abbildung; wirft CommandError bei s ≤ 0 oder nicht endlichen Werten. */
export function transformAllCommand(doc: SceneDocument, o: TransformAllOptions): Command {
  const s = o.scale ?? 1;
  const dx = o.dx ?? 0;
  const dy = o.dy ?? 0;
  const ox = o.origin?.x ?? doc.domain.width / 2;
  const oy = o.origin?.y ?? doc.domain.height / 2;
  if (![s, dx, dy, ox, oy].every(Number.isFinite)) throw new CommandError("Werte müssen endlich sein");
  if (!(s > 0)) throw new CommandError("Maßstab muss größer als 0 sein");
  const X = (x: number) => ox + s * (x - ox) + dx;
  const Y = (y: number) => oy + s * (y - oy) + dy;
  const L = (v: number) => v * s;
  const cmds: Command[] = [];

  for (const sh of doc.shapes) {
    if (s !== 1) {
      cmds.push({
        type: "updateShape",
        id: sh.id,
        changes: {
          geometry: scaleGeometry(sh.geometry, s),
          ...(sh.container ? { container: scaleContainer(sh.container, s) } : {}),
          ...(sh.heliostat ? { heliostat: { x: X(sh.heliostat.x), y: Y(sh.heliostat.y) } } : {}),
        },
      });
    } else if (sh.heliostat) {
      cmds.push({
        type: "updateShape",
        id: sh.id,
        changes: { heliostat: { x: X(sh.heliostat.x), y: Y(sh.heliostat.y) } },
      });
    }
    cmds.push({
      type: "transformShape",
      id: sh.id,
      transform: { x: X(sh.transform.x), y: Y(sh.transform.y) },
    });
  }

  for (const se of doc.sensors ?? []) {
    const c: Record<string, number> = { x: X(se.x), y: Y(se.y) };
    if (se.kind === "heatFlux" || se.kind === "volumeFlow") c.length = L(se.length);
    if (se.kind === "areaMean" || se.kind === "markerMean" || se.kind === "hygrometer") {
      c.width = L(se.width);
      c.height = L(se.height);
    }
    cmds.push({ type: "updateSensor", id: (se as Sensor).id, changes: c });
  }

  for (const a of doc.annotations ?? []) {
    const c: Record<string, number> = {};
    if (a.kind === "label") {
      if (a.dx !== undefined) c.dx = L(a.dx);
      if (a.dy !== undefined) c.dy = L(a.dy);
    } else {
      c.x = X(a.x);
      c.y = Y(a.y);
      if (a.kind === "image" || a.kind === "graph") {
        c.width = L(a.width);
        c.height = L(a.height);
      }
    }
    if (Object.keys(c).length) cmds.push({ type: "updateAnnotation", id: (a as Annotation).id, changes: c });
  }

  for (const p of doc.particles ?? []) {
    const m = p.motion;
    cmds.push({
      type: "updateParticle",
      id: p.id,
      changes: {
        x: X(p.x),
        y: Y(p.y),
        ...(m?.kind === "rotation" ? { motion: { ...m, cx: X(m.cx), cy: Y(m.cy) } } : {}),
      },
    });
  }

  for (const f of doc.particleFeeders ?? [])
    cmds.push({ type: "updateFeeder", id: f.id, changes: { x: X(f.x), y: Y(f.y), width: L(f.width) } });

  for (const v of doc.sunShades ?? [])
    cmds.push({
      type: "updateShade",
      id: v.id,
      changes: { x: X(v.x), y: Y(v.y), width: L(v.width), height: L(v.height) },
    });

  const g = doc.gravity;
  if (g?.kind === "radial")
    cmds.push({ type: "updateScene", changes: { gravity: { ...g, x: X(g.x), y: Y(g.y) } } });

  return { type: "batch", commands: cmds };
}
