// Verschatter der Sonne (Task_41): Liste, Vorlagen Wolke und Baum, Lage mit Wiedereintritt am Gebietsrand,
// Umriss als konvexes Polygon. Kern, ohne DOM. Aufarbeitung: docs/research/Task_41-verschatter.md.

import { usedIds } from "./particles";
import type { SceneDocument, SunShade } from "./types";

const NO_SHADES: readonly SunShade[] = Object.freeze([]);

/** Ecken der Ellipse im Umriss */
export const SHADE_ELLIPSE_POINTS = 64;

export function sceneShades(doc: Pick<SceneDocument, "sunShades">): readonly SunShade[] {
  return doc.sunShades ?? NO_SHADES;
}

/** Kleinste freie ID V1, V2, … */
export function nextShadeId(doc: SceneDocument): string {
  const used = usedIds(doc);
  let n = 1;
  while (used.has(`V${n}`)) n++;
  return `V${n}`;
}

/**
 * Vorlage (Entscheidung per Delegation): Wolke oben im Gebiet, ¼ der Breite, τ = 0,3, zieht mit 1/100 der
 * Gebietsbreite je s nach +x (langsam, weil bewegte Verschatter die Bildzeit auf Zellweite/v begrenzen); Baum
 * unten links, Krone τ = 0,4, ruhend; `custom` Rechteck undurchsichtig in der Mitte.
 */
export function newShade(doc: SceneDocument, kind: SunShade["kind"]): SunShade {
  const W = doc.domain.width;
  const H = doc.domain.height;
  const id = nextShadeId(doc);
  const r = (v: number) => Number(v.toPrecision(2));
  if (kind === "cloud") {
    const w = r(W / 4);
    return {
      id,
      name: id,
      kind,
      x: r(W / 2),
      y: r(0.85 * H),
      width: w,
      height: r(w / 3),
      transmittance: 0.3,
      velocity: { x: r(W / 100), y: 0 },
    };
  }
  if (kind === "tree") {
    const d = r(Math.min(W, H) / 4);
    return { id, name: id, kind, x: r(W / 5), y: r(H / 2), width: d, height: d, transmittance: 0.4 };
  }
  const s = r(Math.min(W, H) / 6);
  return { id, name: id, kind, x: r(W / 2), y: r(H / 2), width: s, height: s, transmittance: 0 };
}

/** a + mod(x − a, P) mit nichtnegativem Rest */
function wrap(x: number, a: number, P: number): number {
  const m = (x - a) % P;
  return a + (m < 0 ? m + P : m);
}

/** Lage eines Verschatters zur Zeit t (s): x₀ + v t mit Wiedereintritt, Periode Gebiet + Ausdehnung. */
export function shadeAt(doc: Pick<SceneDocument, "domain">, s: SunShade, t: number): SunShade {
  const v = s.velocity;
  if (!v || (v.x === 0 && v.y === 0)) return s;
  const W = doc.domain.width;
  const H = doc.domain.height;
  return {
    ...s,
    x: v.x === 0 ? s.x : wrap(s.x + v.x * t, -s.width / 2, W + s.width),
    y: v.y === 0 ? s.y : wrap(s.y + v.y * t, -s.height / 2, H + s.height),
  };
}

/** Dokument mit allen Verschattern an ihrer Lage zur Zeit t (unverändert ohne bewegte Verschatter). */
export function shadesAt(doc: SceneDocument, t: number): SceneDocument {
  const list = doc.sunShades;
  if (!list?.some((s) => s.velocity && (s.velocity.x !== 0 || s.velocity.y !== 0))) return doc;
  return { ...doc, sunShades: list.map((s) => shadeAt(doc, s, t)) };
}

/** größter Geschwindigkeitsbetrag der Verschatter, m/s (0 ohne) */
export function maxShadeSpeed(doc: Pick<SceneDocument, "sunShades">): number {
  let v = 0;
  for (const s of sceneShades(doc)) if (s.velocity) v = Math.max(v, Math.hypot(s.velocity.x, s.velocity.y));
  return v;
}

/** Umriss gegen den Uhrzeigersinn: Rechteck (custom) bzw. Ellipse mit 64 Ecken (Wolke, Baum). */
export function shadeOutline(s: SunShade): [number, number][] {
  const a = s.width / 2;
  const b = s.height / 2;
  if (s.kind === "custom")
    return [
      [s.x - a, s.y - b],
      [s.x + a, s.y - b],
      [s.x + a, s.y + b],
      [s.x - a, s.y + b],
    ];
  const out: [number, number][] = [];
  for (let k = 0; k < SHADE_ELLIPSE_POINTS; k++) {
    const p = (2 * Math.PI * k) / SHADE_ELLIPSE_POINTS;
    out.push([s.x + a * Math.cos(p), s.y + b * Math.sin(p)]);
  }
  return out;
}
