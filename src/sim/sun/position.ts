// Sonnenstand und Projektion in die Schnittebene (Task_17). Formeln und Referenzfälle:
// docs/research/Task_17-sonne-thermostat.md, Abschnitte 1–2 (NOAA-Rechner, Meeus-Form, geometrisch ohne
// Refraktion; Projektion eigene Herleitung, exakt für prismatische Szenen). Kein DOM.

const D = Math.PI / 180;

export interface SolarPosition {
  /** Höhe über dem Horizont, rad (geometrisch) */
  elevation: number;
  /** Azimut im Uhrzeigersinn von Nord, rad, [0, 2π) */
  azimuth: number;
  /** Deklination, rad */
  declination: number;
  /** Zeitgleichung, min */
  equationOfTime: number;
}

const mod = (x: number, m: number) => ((x % m) + m) % m;

/**
 * Sonnenstand für einen Zeitpunkt (ms seit 1970 UTC), Breite φ und Länge λ (rad, Nord und Ost positiv).
 * Genauigkeit gegen NREL SPA/USNO: < 0,005° (Aufarbeitung 1.4).
 */
export function solarPosition(utcMs: number, lat: number, lon: number): SolarPosition {
  const jd = utcMs / 86_400_000 + 2_440_587.5;
  const T = (jd - 2_451_545) / 36_525;
  const L0 = mod(280.46646 + T * (36_000.76983 + 0.0003032 * T), 360);
  const M = 357.52911 + T * (35_999.05029 - 0.0001537 * T);
  const e = 0.016708634 - T * (0.000042037 + 0.0000001267 * T);
  const Mr = M * D;
  const C =
    Math.sin(Mr) * (1.914602 - T * (0.004817 + 0.000014 * T)) +
    Math.sin(2 * Mr) * (0.019993 - 0.000101 * T) +
    0.000289 * Math.sin(3 * Mr);
  const omega = 125.04 - 1934.136 * T;
  const lambda = L0 + C - 0.00569 - 0.00478 * Math.sin(omega * D);
  const eps0 = 23 + (26 + (21.448 - T * (46.815 + T * (0.00059 - 0.001813 * T))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * D);
  const decl = Math.asin(Math.sin(eps * D) * Math.sin(lambda * D));
  const y = Math.tan((eps * D) / 2) ** 2;
  const L0r = L0 * D;
  const E =
    (4 / D) *
    (y * Math.sin(2 * L0r) -
      2 * e * Math.sin(Mr) +
      4 * e * y * Math.sin(Mr) * Math.cos(2 * L0r) -
      0.5 * y * y * Math.sin(4 * L0r) -
      1.25 * e * e * Math.sin(2 * Mr));
  const utcMin = mod(utcMs / 60_000, 1440);
  const ts = mod(utcMin + E + 4 * (lon / D), 1440);
  const H = (ts / 4 - 180) * D;
  const sinh = Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * Math.cos(decl) * Math.cos(H);
  const elevation = Math.asin(Math.max(-1, Math.min(1, sinh)));
  const az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(lat) - Math.tan(decl) * Math.cos(lat)) + Math.PI;
  return { elevation, azimuth: mod(az, 2 * Math.PI), declination: decl, equationOfTime: E };
}

export interface ProjectedSun {
  /** Profilwinkel: Licht kommt aus Richtung (cos β, sin β) der Szene (x nach ψ, y nach oben), rad, (0, π) */
  beta: number;
  /** effektive Bestrahlungsstärke senkrecht zur projizierten Richtung, W/m² (0 bei Nacht) */
  irradiance: number;
}

/**
 * Projektion in einen vertikalen Schnitt, dessen +x-Achse in Richtung ψ (Azimut, rad) zeigt (Aufarbeitung 2.1):
 * β = atan2(sin h, cos h·cos(A − ψ)), G₂D = DNI·√(1 − cos²h·sin²(A − ψ)); h ≤ 0 → aus.
 */
export function projectSun(
  elevation: number,
  azimuth: number,
  planeAzimuth: number,
  dni: number,
): ProjectedSun {
  if (!(elevation > 0)) return { beta: Math.PI / 2, irradiance: 0 };
  const sx = Math.cos(elevation) * Math.cos(azimuth - planeAzimuth);
  const sy = Math.sin(elevation);
  return { beta: Math.atan2(sy, sx), irradiance: dni * Math.hypot(sx, sy) };
}
