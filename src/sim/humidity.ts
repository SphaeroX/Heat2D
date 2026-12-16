// Feuchte der Luft (Task_61), rein, ohne DOM. Transportgröße ist die spezifische Feuchte q (kg Dampf je kg feuchte
// Luft); angezeigt werden relative Feuchte φ, Wasserbeladung x (kg/kg trockene Luft) und Taupunkt. Sättigungsdruck
// über Wasser nach Magnus mit dem Satz von Alduchov & Eskridge (1996): p_s = C·exp(A·t/(B + t)), t in °C,
// −40…+50 °C, rel. Fehler < 0,4 %. Herleitung und Orakel: docs/research/Task_59-luftaustausch-feuchte.md, 3 und 7.5.

/** Magnus-Koeffizienten (Alduchov & Eskridge 1996) */
export const MAGNUS = { A: 17.625, B: 243.04, C: 610.94 } as const;
/** Verhältnis der Molmassen M_w/M_d */
export const EPS_W = 0.62198;
/** Feuchteanteil im Auftrieb: β_q = 1/ε − 1 (virtuelle Temperatur) */
export const BETA_Q = 1 / EPS_W - 1;
/** Gaskonstanten trockene Luft und Wasserdampf, J/(kg·K) */
export const R_D = 287.055;
export const R_V = 461.523;
/** Standard-Gesamtdruck, Pa */
export const P_STD = 101325;
/** Diffusivität Wasserdampf in Luft (Festlegung der Aufarbeitung, 3.3), m²/s */
export const VAPOUR_DIFFUSIVITY = 2.4e-5;

const KELVIN = 273.15;

/** Sättigungsdampfdruck über Wasser in Pa, T in K */
export function saturationPressure(T: number): number {
  const t = T - KELVIN;
  return MAGNUS.C * Math.exp((MAGNUS.A * t) / (MAGNUS.B + t));
}

/** Dampfdruck in Pa aus der spezifischen Feuchte */
export function vapourPressure(q: number, p = P_STD): number {
  return (q * p) / (EPS_W + (1 - EPS_W) * q);
}

/** spezifische Feuchte aus dem Dampfdruck */
export function specificFromVapour(pv: number, p = P_STD): number {
  return (EPS_W * pv) / (p - (1 - EPS_W) * pv);
}

/** spezifische Feuchte aus relativer Feuchte φ (0…1) bei T (K) */
export function specificHumidity(T: number, phi: number, p = P_STD): number {
  return specificFromVapour(phi * saturationPressure(T), p);
}

/** relative Feuchte φ (0…1, ungekappt) aus T (K) und q */
export function relativeHumidity(T: number, q: number, p = P_STD): number {
  return vapourPressure(q, p) / saturationPressure(T);
}

/** Wasserbeladung x = q/(1 − q), kg/kg trockene Luft */
export function mixingRatio(q: number): number {
  return q / (1 - q);
}

/** spezifische Feuchte aus der Wasserbeladung */
export function specificFromMixing(x: number): number {
  return x / (1 + x);
}

/** Taupunkt über Wasser in K aus q (auch unter 0 °C über Wasser); −∞ für q ≤ 0 */
export function dewPoint(q: number, p = P_STD): number {
  const pv = vapourPressure(q, p);
  if (!(pv > 0)) return Number.NEGATIVE_INFINITY;
  const g = Math.log(pv / MAGNUS.C);
  return (MAGNUS.B * g) / (MAGNUS.A - g) + KELVIN;
}

/** Dichte feuchter Luft in kg/m³ */
export function humidAirDensity(T: number, q: number, p = P_STD): number {
  const pv = vapourPressure(q, p);
  return (p - pv) / (R_D * T) + pv / (R_V * T);
}
