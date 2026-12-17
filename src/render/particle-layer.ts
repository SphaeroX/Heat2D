// Partikelebene (Task_67): Partikel als Canvas-2D-Kreise statt bis zu 5000 SVG-Elementen. Lage, Radius und Stil
// entsprechen den SVG-Kreisen aus Task_38 (`.ol-particle` in editor.css): Durchmesser in Bildschirmpixeln, mindestens
// 3 px; frei = Kern gefüllt mit Halo-Rand 1 px, vorgegebene Bewegung = hohl (Fläche Halo, Rand Kern 1,5 px), mit
// Wärme Rand 2,5 px. Gezeichnet wird je Partikel in Partikelreihenfolge (gleiche Überdeckung wie die SVG-Kreise).
// Bis `PARTICLE_SVG_MAX` Partikel bleibt die Oberfläche bei SVG (prüfbare DOM-Elemente); Feld und Export (PNG,
// Video) nutzen dieselbe Zeichenfunktion. Kein DOM.

import { sceneParticles } from "../core/scene/particles";
import type { SceneDocument } from "../core/scene/types";
import { PARTICLE_STRIDE, type ParticleView } from "../sim/particles/runner";

/** Bis zu so vielen Partikeln zeichnet die Oberfläche SVG-Kreise, darüber das Canvas (Task_67). */
export const PARTICLE_SVG_MAX = 100;

/** Abbildung Welt (m) → Zeichenfläche (px): x = ox + x·scale, y = oy − y·scale (wie `worldToScreen`). */
export interface ParticleFrame {
  ox: number;
  oy: number;
  scale: number;
}

/**
 * Abbildung für den Export (PNG, Video): Feld der Breite w und Höhe h px, oberste Feldzeile bei oy (darüber z. B.
 * Titel); Welt (0, 0) liegt unten links.
 */
export function exportParticleFrame(
  domain: { width: number; height: number },
  w: number,
  h: number,
  oy: number,
): ParticleFrame {
  return { ox: 0, oy: oy + h, scale: w / domain.width };
}

/** Farben aus den Overlay-Tokens (`--overlay-ink`, `--overlay-halo`). */
export interface ParticleStyle {
  ink: string;
  halo: string;
}

/** Ein Partikel in Bildschirmkoordinaten (SVG-Weg der Oberfläche). */
export interface ParticleDot {
  cx: number;
  cy: number;
  r: number;
  driven: boolean;
  thermal: boolean;
}

/** kleinster Radius in Pixeln (3 px Durchmesser, Task_38) */
const MIN_R = 1.5;

/** Ruft `fn` je Partikel auf: Laufzeit-Momentaufnahme, sonst die Anfangslage aus dem Dokument. */
function eachParticle(
  p: ParticleView | null,
  doc: SceneDocument,
  fn: (x: number, y: number, d: number, driven: boolean, thermal: boolean) => void,
): void {
  if (p) {
    const v = p.data;
    const T = p.T;
    for (let o = 0, k = 0; o + PARTICLE_STRIDE <= v.length; o += PARTICLE_STRIDE, k++)
      fn(
        v[o] as number,
        v[o + 1] as number,
        v[o + 4] as number,
        v[o + 5] === 1,
        !!T && Number.isFinite(T[k] as number),
      );
    return;
  }
  for (const q of sceneParticles(doc)) fn(q.x, q.y, q.diameter, !!q.motion, q.temperature !== undefined);
}

/** Anzahl der dargestellten Partikel. */
export function particleCount(p: ParticleView | null, doc: SceneDocument): number {
  return p ? Math.floor(p.data.length / PARTICLE_STRIDE) : sceneParticles(doc).length;
}

/** Partikel in Bildschirmkoordinaten (SVG-Weg). */
export function particleDots(p: ParticleView | null, doc: SceneDocument, f: ParticleFrame): ParticleDot[] {
  const out: ParticleDot[] = [];
  eachParticle(p, doc, (x, y, d, driven, thermal) =>
    out.push({
      cx: f.ox + x * f.scale,
      cy: f.oy - y * f.scale,
      r: Math.max(MIN_R, (d / 2) * f.scale),
      driven,
      thermal,
    }),
  );
  return out;
}

/** Teil des 2D-Kontexts, den die Partikelebene braucht (Canvas, OffscreenCanvas, Test-Attrappe). */
export type ParticleContext = Pick<
  CanvasRenderingContext2D,
  "beginPath" | "arc" | "fill" | "stroke" | "fillStyle" | "strokeStyle" | "lineWidth"
>;

/**
 * Zeichnet die Partikel in den Kontext (Koordinaten der Zeichenfläche, Linienbreiten in deren Pixeln). Mit
 * `bounds` werden Partikel außerhalb übersprungen. @returns Zahl der gezeichneten Partikel
 */
export function drawParticles(
  ctx: ParticleContext,
  p: ParticleView | null,
  doc: SceneDocument,
  f: ParticleFrame,
  style: ParticleStyle,
  bounds: { width: number; height: number } | null = null,
): number {
  let n = 0;
  // Stil nur bei Wechsel der Art setzen (das Parsen der Farbe kostet je Zuweisung)
  let kind = -1;
  eachParticle(p, doc, (x, y, d, driven, thermal) => {
    const cx = f.ox + x * f.scale;
    const cy = f.oy - y * f.scale;
    const r = Math.max(MIN_R, (d / 2) * f.scale);
    if (
      bounds &&
      (cx + r + 2 < 0 || cy + r + 2 < 0 || cx - r - 2 > bounds.width || cy - r - 2 > bounds.height)
    )
      return;
    const k = (driven ? 1 : 0) + (thermal ? 2 : 0);
    if (k !== kind) {
      kind = k;
      ctx.fillStyle = driven ? style.halo : style.ink;
      ctx.strokeStyle = driven ? style.ink : style.halo;
      ctx.lineWidth = thermal ? 2.5 : driven ? 1.5 : 1;
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, 2 * Math.PI);
    ctx.fill();
    ctx.stroke();
    n++;
  });
  return n;
}
