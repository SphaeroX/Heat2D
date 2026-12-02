// Ansicht des Simulationsfelds: Welt (m, y nach oben, Ursprung unten links im Gebiet) ↔ Bildschirm
// (CSS-Pixel, y nach unten, Ursprung oben links im Feld-Viewport). Kein DOM.

export type Vec = readonly [number, number];

/** screen = (ox + x·scale, oy − y·scale); scale in px/m. */
export interface View {
  scale: number;
  ox: number;
  oy: number;
}

/** Zoomgrenzen relativ zu „Einpassen“ (100 %). */
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 64;

export function worldToScreen(v: View, [x, y]: Vec): [number, number] {
  return [v.ox + x * v.scale, v.oy - y * v.scale];
}

export function screenToWorld(v: View, [sx, sy]: Vec): [number, number] {
  return [(sx - v.ox) / v.scale, (v.oy - sy) / v.scale];
}

/**
 * Gebiet vollständig sichtbar, `margin` px Abstand zu allen Seiten; waagrecht zentriert, senkrecht
 * zentriert oder oben ausgerichtet (Tablet hoch, docs/design.md).
 */
export function fitView(
  domain: { width: number; height: number },
  viewport: { width: number; height: number },
  margin = 0,
  align: "center" | "top" = "center",
): View {
  const w = Math.max(1, viewport.width - 2 * margin);
  const h = Math.max(1, viewport.height - 2 * margin);
  const scale = Math.min(w / domain.width, h / domain.height);
  const ox = (viewport.width - domain.width * scale) / 2;
  const oy = align === "top" ? margin + domain.height * scale : (viewport.height + domain.height * scale) / 2;
  return { scale, ox, oy };
}

/**
 * Zoomt um `factor` so, dass der Weltpunkt unter `at` (Bildschirm) fest bleibt. Mit `fit` wird der
 * Maßstab auf MIN_ZOOM … MAX_ZOOM von `fit.scale` begrenzt.
 */
export function zoomAt(v: View, factor: number, at: Vec, fit?: View): View {
  let scale = v.scale * factor;
  if (fit) scale = Math.min(fit.scale * MAX_ZOOM, Math.max(fit.scale * MIN_ZOOM, scale));
  const f = scale / v.scale;
  return { scale, ox: at[0] - (at[0] - v.ox) * f, oy: at[1] - (at[1] - v.oy) * f };
}

export function panBy(v: View, dx: number, dy: number): View {
  return { scale: v.scale, ox: v.ox + dx, oy: v.oy + dy };
}

/** Zoom in Prozent relativ zur eingepassten Ansicht. */
export function zoomPercent(v: View, fit: View): number {
  return (v.scale / fit.scale) * 100;
}
