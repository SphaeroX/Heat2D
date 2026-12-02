// Breakpoints des Haupt-Editors (docs/design.md, „Breakpoints und Dichte“). Kein DOM.

export type EditorLayout = "desktop" | "compact" | "tablet-l" | "tablet-p";

/**
 * desktop: ≥ 1280 px mit Maus; compact: 1024–1279 px mit Maus; tablet-l: Touch im Querformat oder
 * schmaler als 1024 px im Querformat; tablet-p: Hochformat unter 900 px Breite bzw. Touch im Hochformat.
 */
export function layoutFor(width: number, height: number, coarse: boolean): EditorLayout {
  const portrait = height > width;
  if (portrait && (coarse || width < 900)) return "tablet-p";
  if (coarse) return "tablet-l";
  if (width >= 1280) return "desktop";
  if (width >= 1024) return "compact";
  return portrait ? "tablet-p" : "tablet-l";
}
