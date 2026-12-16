// Textkatalog des Berichts (Task_29). Liegt wegen der Schichten (src/report darf src/ui nicht importieren)
// neben dem App-Wörterbuch; gemeinsame Bezeichnungen hält ein Test gleich (SHARED_UI_KEYS).
import { de, type ReportTextKey } from "./texts/de";
import { en } from "./texts/en";

export type ReportLanguage = "de" | "en";
export type { ReportTextKey };

export const REPORT_TEXTS: Record<ReportLanguage, Record<ReportTextKey, string>> = { de, en };

/** Berichtsschlüssel → Schlüssel im App-Wörterbuch mit wörtlich gleichem Text. */
export const SHARED_UI_KEYS: Partial<Record<ReportTextKey, string>> = {
  "level.ok": "accuracy.good",
  "level.warn": "accuracy.check",
  "level.error": "accuracy.unreliable",
  "regime.laminar": "regime.laminar",
  "regime.underresolved": "regime.underresolved",
  "regime.turbulent": "regime.turbulent",
  "regime.boussinesq": "regime.boussinesq",
  "boundary.adiabatic": "boundary.adiabatic",
  "boundary.dirichlet": "boundary.dirichlet",
  "boundary.neumann": "boundary.neumann",
  "boundary.robin": "boundary.robin",
  "role.none": "inspector.roleNone",
  "role.heater": "inspector.roleHeater",
  "role.fixed": "inspector.roleFixed",
  "role.fan": "inspector.roleFan",
  "sensor.thermometer": "sensor.thermometer",
  "sensor.heatFlux": "sensor.heatFlux",
  "sensor.areaMean": "sensor.areaMean",
  "sensor.anemometer": "sensor.anemometer",
  "sensor.volumeFlow": "sensor.volumeFlow",
  "sensor.markerMean": "sensor.markerMean",
  "sensor.hygrometer": "sensor.hygrometer",
  "shape.rect": "shape.rect",
  "shape.ellipse": "shape.ellipse",
  "shape.polygon": "shape.polygon",
  "shape.path": "shape.path",
  "mode.interactive": "mode.interactive",
  "mode.accurate": "mode.accurate",
  "time.transient": "time.modeTransient",
  "time.conduction": "time.modeConduction",
  "balance.supplied": "balance.supplied",
  "balance.removed": "balance.removed",
  "balance.stored": "balance.stored",
  "balance.error": "balance.error",
  "balance.timeStep": "balance.timeStep",
  "balance.resolution": "balance.resolution",
  // Vergleichsbericht (Task_54) = Vergleichsansicht (Task_52)
  "cmp.row.field": "res.field",
  "cmp.stat.max": "res.stat.max",
  "cmp.stat.mean": "res.stat.mean",
  "cmp.stat.min": "res.stat.min",
  "cmp.balance.supplied": "res.balance.supplied",
  "cmp.balance.removed": "res.balance.removed",
  "cmp.balance.relError": "res.balance.relError",
  "cmp.status.current": "res.status.current",
  "cmp.status.stale": "res.status.stale",
  "cmp.status.missing": "res.status.missing",
  "cmp.best": "res.best",
};

/** Text mit Platzhaltern {name}; fehlende Werte bleiben als Platzhalter sichtbar. */
export function reportText(
  lang: ReportLanguage,
  key: ReportTextKey,
  vars: Record<string, string | number> = {},
): string {
  return REPORT_TEXTS[lang][key].replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}
