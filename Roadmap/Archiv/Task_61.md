# Task_61: Luftfeuchte (Transport, Auftrieb, Ansichten, Hygrometer)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_61.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Luftmassen und Umgebung bekommen eine **relative Luftfeuchte** (z. B. außen 2 °C / 80 %, innen 21 °C / 50 %). Transportiert wird die spezifische Feuchte q (Skalar aus Task_60); sie wirkt über den Auftrieb (feuchte Luft ist leichter) und ist als relative Feuchte, Wasserbeladung und Taupunkt sichtbar und messbar. Kondensation wird nur angezeigt (Übersättigung, Tauwasser-Risiko), nicht gerechnet.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_60 archiviert.
- `Roadmap/README.md` führt „Feuchte- und Skalartransport“ als Nicht-Ziel → Eintrag entfernen (Phasenwechsel, Turbulenz, Bauphysik bleiben Nicht-Ziele).

## Umfang

**Gehört dazu:**

- Feuchteformeln (`src/sim/humidity.ts`, rein, ohne DOM): Magnus nach Alduchov & Eskridge (17,625 / 243,04 °C / 610,94 Pa), φ ↔ q ↔ x ↔ p_v, Taupunkt, Dichte feuchter Luft; Gesamtdruck Standard 101 325 Pa.
- Szenenfelder (optional, kein Versionssprung): `flow.humidity?: { ambient, pressure?, diffusivity?, buoyancy? }`, `Shape.initialHumidity?` (rel. Feuchte bei der Anfangstemperatur der Form); Einlass-Zustand `inlet.temperature?`/`inlet.humidity?` (Aufarbeitung 2 c1).
- Auftrieb b = g·[β(T − T_b) + 0,608·(q − q_b)] in f64 (`addBuoyancyForces`) und GPU (`force_buoy`), abschaltbar.
- Ansichten: rel. Feuchte (%; > 100 % gekennzeichnet), Wasserbeladung (g/kg), Taupunkt (°C); Markierungen Übersättigung und Tauwasser-Risiko (Oberfläche < Taupunkt der angrenzenden Luft), Hinweis „Kondensation wird nicht gerechnet“.
- Hygrometer (Punkt: φ, x, Taupunkt), Flächenmittel für x samt Dampfmasse, Wasserbilanz neben der Energiebilanz (`src/sim/balance.ts`), Bericht.
- Inspector: Umgebungsfeuchte, Feuchte je Luftmasse, Einlass; i18n; Anzeigeeinheiten über das zentrale Einheitenmodul.

**Gehört nicht dazu:** Kondensation/Verdunstung mit latenter Wärme, Sorption in Baustoffen, Feuchtequellen, Reservoir am Auslass (Aufarbeitung 8).

## Research vorab

Erledigt: [`docs/research/Task_59-luftaustausch-feuchte.md`](../../docs/research/Task_59-luftaustausch-feuchte.md), Abschnitte 3, 4, 6, 7.5, 7.7, 8, 10 (Task 3).

## Umsetzungsschritte

1. Formeln mit Tabelle 7.5 und Mischgerade zuerst (`tests/unit/sim/humidity.test.ts`).
2. Typen/Prüfung/Rasterung (φ₀ → q₀ mit der Anfangstemperatur der Form), Einlass-Zustand.
3. Auftrieb f64 + Gleichwertigkeitstest 7.7, dann GPU.
4. Ansichten, Markierungen, Hygrometer, Wasserbilanz, Bericht, Inspector, i18n.
5. Doku: `docs/scene-format.md`, `docs/user-guide.md` (+ `.en`, Grenzen aus Aufarbeitung 8), `docs/architecture.md`, `docs/api.md`, `Roadmap/README.md` (Nicht-Ziele).

## Tests

Aufarbeitung 7.5 (21 °C/50 % → x = 7,712 g/kg, Taupunkt 10,18 °C; 2 °C/80 % → 3,484 g/kg, −1,09 °C; Toleranzen 10⁻³ relativ bzw. ±0,05 K; gegen IAPWS 0,3 % bzw. ±0,1 K; Rundreise 10⁻¹²), Mischgerade, 7.7 (Gleichwertigkeit 10⁻¹⁰, neutrale Schichtung bleibt in Ruhe 10⁻¹²), b = 0,02493 m/s² analytisch, GPU ↔ f64 (7.9).

## Akzeptanzkriterien

- Alle Tests grün; Szenen ohne `flow.humidity` bitgleich.
- Nutzer kann außen/innen getrennte Temperatur **und** Feuchte angeben und Feuchte, Taupunkt und Tauwasser-Risiko sehen und messen.
- Doku und README-Nicht-Ziele aktualisiert.

## Offene Fragen / Annahmen

- Annahme (Research): Stoffwerte unabhängig von der Feuchte; D = 2,4·10⁻⁵ m²/s konstant.

## Notizen zu diesem Task

- **Entscheidung per Delegation (2026-12-16):** Einlass-Zustand je Seite (`inlet.temperature`/`inlet.humidity`, Aufarbeitung 2 c1) ausgegliedert nach Task_63 – er braucht einen Einlasswert je Seite im f64- und GPU-Advektionspfad (heute ein Wert je Feld). Einströmende Luft trägt bis dahin q_b und T_b.
- Hygrometer-ID-Präfix **H** (nicht F: kollidierte mit Partikelquellen F1…); `nextSensorId` prüft jetzt den ganzen ID-Raum (`usedIds`), vorher konnten auch Volumenstrom-Sensoren V… mit Sonnenblenden V… kollidieren.
- Bestehender Test `tests/unit/core/scene/sensors.test.ts` („strenge Prüfung mit Pfad“) nutzte `kind: "hygrometer"` als Beispiel für einen *unbekannten* Typ und schlägt jetzt fehl. Nicht geändert – Mit Freigabe des Nutzers (2026-12-16) auf `"barometer"` geändert.

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün (im vollen Lauf nur die bekannten Fehlschläge in `history.test.ts`; ein bestehender Test mit „hygrometer“ als unbekanntem Typ mit Freigabe auf „barometer“ geändert)
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- Feuchte ist Skalar 2 neben der Markierung (`GpuScalars`, Differenzform w = q − q_b, q_b aus `flow.humidity.ambient` bei der **Anfangstemperatur der Szene**). Auftrieb über virtuelle Temperatur T + (β_q/β)·w: f64 `buoyancyTemperature`, GPU Bindung 14 `WQ` und `qr` (Platz von `_p0`); ohne Feuchte bitgleich.
- Ansichten rechnet ein eigener GPU-Pass (`GpuHumidityView`) aus θ und w; Platzhalter-Werte (weiß/magenta/grau) erkennt `field.wgsl` an Schwellen > 1e29. Der Feldleser und die Legende arbeiten mit denselben Werten.
- Hygrometer: Temperaturmittel im Hauptpass wie `areaMean` (KIND 6), Feuchtemittel im Pass `sensor-marker.wgsl` Einstieg `humidity`; WGSL-Falle: `active` ist ein reserviertes Wort.
- Wasserbilanz liest das Feuchtefeld höchstens einmal je Sekunde (`readWater`), Masse mit ρ₀ (Boussinesq). Ohne Quellen ist die Änderung genau der Randaustausch.
- Feuchte und Markierung gibt es nur in der GPU-App-Laufzeit; CPU-Modus und kopfloser Host bauen keine Skalare (Hygrometer ohne Wert) – in der Doku vermerkt.
- Erreicht: GPU ↔ f64 Feuchte-Auftrieb u 1,6·10⁻⁷, q 3,0·10⁻⁷ der Spannen; Hygrometer GPU ↔ f64 φ 10⁻⁵, x 10⁻⁵ relativ, Taupunkt 2·10⁻³ K.

