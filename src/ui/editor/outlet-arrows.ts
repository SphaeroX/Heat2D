// Ausströmpfeile der Ventilatoren (Task_30, Design „Ausströmrichtung“): reine Geometrie in Bildschirm-px.
// Kante (`{ edge }` bzw. Rechteck ohne outlet): n = clamp(round(Kantenlänge_px / 28), 1, 7) Pfeile gleichmäßig
// auf der Kante. Sonst Stützpunkte quer zur Blasrichtung, je Stützpunkt Strahl bis zum Austritt aus der Form.
// Länge fest in px (unabhängig von Zoom und Geschwindigkeit), Richtung sgn(speed)·n; beim Ansaugen liegt die
// Spitze an der Austrittsfläche.

import { localBox, localToWorld } from "../../core/scene/geometry";
import { edgeNormalAngle, edgeSegment, fanDirection, localContains } from "../../core/scene/outlet";
import type { Shape } from "../../core/scene/types";
import { type View, worldToScreen } from "./viewport";

export interface Arrow {
  tail: [number, number];
  head: [number, number];
}

/** Abstand der Pfeile entlang der Kante, px */
export const ARROW_SPACING_PX = 28;
/** Länge eines Pfeils, px */
export const ARROW_LENGTH_PX = 14;
const MAX_ARROWS = 7;

const count = (lenPx: number) => Math.max(1, Math.min(MAX_ARROWS, Math.round(lenPx / ARROW_SPACING_PX)));

function arrowAt(view: View, at: [number, number], dirWorld: number, sign: number, len: number): Arrow {
  const p = worldToScreen(view, at);
  // Bildschirm: y nach unten
  const dx = Math.cos(dirWorld) * len;
  const dy = -Math.sin(dirWorld) * len;
  if (sign >= 0) return { tail: p, head: [p[0] + dx, p[1] + dy] };
  return { tail: [p[0] + dx, p[1] + dy], head: p };
}

/** Pfeile eines Ventilators (leer bei anderen Rollen oder Geschwindigkeit 0) */
export function outletArrows(shape: Shape, view: View, len = ARROW_LENGTH_PX): Arrow[] {
  if (shape.role.kind !== "fan" || shape.role.speed === 0) return [];
  const sign = Math.sign(shape.role.speed);
  const g = shape.geometry;
  const t = shape.transform;
  const outlet = shape.role.outlet;
  const edge = outlet && "edge" in outlet ? outlet.edge : g.kind === "rect" && !outlet ? 0 : null;
  if (edge !== null) {
    const seg = edgeSegment(g, edge);
    if (seg) {
      const a = localToWorld(t, seg[0]);
      const b = localToWorld(t, seg[1]);
      const n = count(Math.hypot(b[0] - a[0], b[1] - a[1]) * view.scale);
      const dir = t.rotation + edgeNormalAngle(g, edge);
      const out: Arrow[] = [];
      for (let k = 0; k < n; k++) {
        const f = (k + 0.5) / n;
        out.push(arrowAt(view, [a[0] + f * (b[0] - a[0]), a[1] + f * (b[1] - a[1])], dir, sign, len));
      }
      return out;
    }
  }
  // Richtung ohne Kante: Strahlen in Blasrichtung (lokal), Austritt per Bisektion
  const psi = fanDirection(shape) - t.rotation;
  const dx = Math.cos(psi);
  const dy = Math.sin(psi);
  const box = localBox(g);
  const cx = (box.x0 + box.x1) / 2;
  const cy = (box.y0 + box.y1) / 2;
  const hw = box.x1 - box.x0;
  const hh = box.y1 - box.y0;
  // Ausdehnung quer zur Richtung (Hülle), Reichweite der Strahlen
  const across = Math.abs(dy) * hw + Math.abs(dx) * hh;
  const reach = Math.hypot(hw, hh);
  const n = count(across * view.scale);
  const out: Arrow[] = [];
  for (let k = 0; k < n; k++) {
    const o = ((k + 0.5) / n - 0.5) * across * 0.9;
    const sx = cx - dy * o;
    const sy = cy + dx * o;
    const at = (s: number): [number, number] => [sx + dx * s, sy + dy * s];
    // letzter Punkt im Material entlang des Strahls (Abtastung, dann Bisektion)
    const N = 96;
    let lastIn = Number.NaN;
    for (let i = 0; i <= N; i++) {
      const s = -reach + (2 * reach * i) / N;
      const [u, v] = at(s);
      if (localContains(g, u, v)) lastIn = s;
    }
    if (!Number.isFinite(lastIn)) continue;
    let lo = lastIn;
    let hi = lastIn + (2 * reach) / N;
    for (let i = 0; i < 60; i++) {
      const m = (lo + hi) / 2;
      const [u, v] = at(m);
      if (localContains(g, u, v)) lo = m;
      else hi = m;
    }
    out.push(arrowAt(view, localToWorld(t, at(lo)), t.rotation + psi, sign, len));
  }
  return out;
}
