// Orakel der ISO-10211-Referenzfälle 1 und 2: analytische Lösung Fall 1 (unabhängig von src/). Sollwerte und
// Punktauswertung liegen seit Task_21 in src/validation/ (eine Quelle für Tests und Validierungsgalerie) und
// werden hier weitergereicht. Quellen und Festlegungen: docs/research/Task_11-mehrgitter-stationaer.md, 6.

export {
  bottomHeatFlow,
  type CellField,
  evaluateCase1,
  evaluateCase2,
  surfaceValue,
  vertexValue,
} from "../../src/validation/iso10211";
export {
  CASE1_REF,
  CASE2_BOTTOM,
  CASE2_POINTS,
  CASE2_Q,
  CASE2_TOP,
  type Case2Point,
  ISO_TOL_Q,
  ISO_TOL_T,
} from "../../src/validation/references";

/**
 * Analytische Lösung Fall 1 (°C): volle Stütze 8 m × 8 m, oben 20 °C, sonst 0 °C,
 * T = (80/π) Σ_{n ungerade} sin(nπx/8) sinh(nπy/8) / (n sinh(nπ)).
 */
export function case1Analytic(x: number, y: number): number {
  let s = 0;
  for (let n = 1; n < 400; n += 2) {
    // sinh(a)/sinh(b) für große Argumente stabil als exp(a − b)·(1 − e^{−2a})/(1 − e^{−2b})
    const a = (n * Math.PI * y) / 8;
    const b = n * Math.PI;
    const ratio = Math.exp(a - b) * ((1 - Math.exp(-2 * a)) / (1 - Math.exp(-2 * b)));
    s += (Math.sin((n * Math.PI * x) / 8) * ratio) / n;
  }
  return (80 / Math.PI) * s;
}
