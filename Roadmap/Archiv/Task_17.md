# Task_17: Sonne und Thermostat (Research)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_17.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Eine Sonne als Parallelstrahl (Richtung aus Winkel oder Datum/Uhrzeit/Breitengrad) beleuchtet die Szene mit Schattenwurf; Oberflächen absorbieren entsprechend ihrem Absorptionsgrad, transparente Materialien lassen kurzwelliges Licht anteilig durch. Thermostate regeln Wärmequellen (Zweipunkt mit Hysterese und PI-Regler) anhand eines Sensors. Damit sind die beliebten Energy2D-Szenarien (Haus in der Sonne, geregelte Heizung) möglich.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_16 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: Solarstrahlung als Erweiterung mit fast verpflichtendem Charakter; Energy2D-Fehler: binäre Absorption, Photonenzahl skaliert nicht mit Gebietsgröße – hier energieerhaltend lösen.
- **Aus Task_09 (Sensoren):** Thermostate verknüpfen eine Sensor-ID (`doc.sensors`). Sensorwerte kommen asynchron 0–1 Bilder nach der Auswertung (Readback-Ring, `SimRuntime`); ein Regler, der je Superschritt schalten soll, braucht die Auswertung auf der GPU (Sensorprogramm im selben Auftrag) oder muss die Verzögerung in simulierter Zeit (Schritte je Bild × τ) einrechnen. Stellgröße im Graph: `SensorLog` um eine Spalte erweitern.

- **Aus Task_12 (CPU-Modus):** Im CPU-Modus kommen Sensorwerte mit jedem Bild aus dem Worker (Verzögerung ≈ 1 Bild); ein Regler, der im Löserschritt wirken soll, gehört in beide Rechenwerke (GPU-Kernel und `CpuEngine`).
- **Aus Task_15 (Zeitraffer):** Ziel-Echtzeitfaktor ×1 … ×1000 oder „max“ (`SpeedSetting`, `Runtime.setSpeed`); Tagesgang der Sonne über Stunden braucht den Leitungs-Zeitraffer (`setTimeMode("conduction")`: Strömung eingefroren) oder „max“. Die simulierte Zeit ist `SimRuntime.simTime` (bei Kopplung die Strömungsuhr). Ein Thermostat muss in beiden Betriebsarten wirken (gekoppelte Stufen und `encodeSteps`).
- **Aus Task_16 (Strahlung):** Flächenstücke mit Normalen, Zellgewichten und Strahlen gegen die analytischen Konturen gibt es schon (`src/sim/radiation/model.ts`, `view-factors.ts`: `buildPatches`, `traceRay` mit Eimergitter). Sonnenstrahlen als paralleles Bündel lassen sich mit `traceRay` gegen dieselben Stücke verfolgen; die absorbierte Leistung geht am einfachsten als zusätzlicher B-Anteil in die Zellquellen (`radiationSources` bzw. `radiation.wgsl` `cellsrc`), dann zählt sie in der Bilanz unter „Strahlung“. Solar-Absorptionsgrad ≠ ε (zwei Bänder) – neues Materialfeld. Mit Strahlung ist „stationär lösen“ gesperrt (Strahlung kennt nur explizite/RKL2-Schritte); simulierte Zeit je Bild ist durch `radiationDtLimitAt` begrenzt.

## Umfang

**Gehört dazu:**

- Sonnenobjekt: Einfallswinkel direkt oder aus Datum/Uhrzeit/Breitengrad (2D-Projektion in einer gewählten Schnittebene), Bestrahlungsstärke in W/m².
- Parallelstrahl-Raycasting durch das Gitter mit Schatten, Absorption (Absorptionsgrad α je Material), Transmission (τ) und diffuser/spiegelnder Reflexion nach Research; energieerhaltende Deposition als Quelle.
- Tagesgang optional (Sonne bewegt sich mit simulierter Zeit).
- Thermostat-Objekt: verknüpft Sensor und Wärmequelle; Zweipunktregler mit Hysterese und PI-Regler; Sollwert im Inspector; Stellgröße im Graph.

**Gehört nicht dazu:**

- Spektrale/zwei-Band-Modelle für Verglasung im Detail, Wetterdaten (EPW/TRY) – nach v1.0.
- Diffuse Himmelsstrahlung (Annahme: nicht in v1).

## Research vorab

Vom Nutzer für diesen Task gewählt. Vor dem ersten Code (aber nach der `RUN_`-Umbenennung) wird die Theorie aufgearbeitet. Erst wenn die Aufarbeitung steht, beginnen die Umsetzungsschritte.


- **Zu klärende Fragen:** Sonnenstandsberechnung und sinnvolle 2D-Projektion, energieerhaltende Parallelstrahl-Verfolgung auf dem Gitter (Absorption, Transmission, Reflexion), Kopplung an das Strahlungsmodell aus Task_16, Reglermodelle (Hysterese, PI mit Anti-Windup).
- **Vorgegebene Quellen / Normen / Referenzwerte:** NOAA/NREL Solar Position Algorithm; Energy2D-Issue #4 (Photonenzahl) als Negativbeispiel; Bericht „Strahlung gehört in den Kern“
- **Ausgangspunkt – vorhandene Recherche:** Zuerst den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und die Notizen unter `research_notes/Energy2D Nachfolger Recherche und Plan/` (physik_stand_der_technik.md, numerik_und_solver.md, gpu_technik_und_architektur.md, energy2d_bestandsaufnahme.md, vergleichbare_tools_und_features.md) zu diesem Thema auswerten. Was dort belegt ist, wird übernommen und nur zitiert; neu recherchiert wird nur, was fehlt, dort als ungeprüft/Lehrbuchwissen/Schätzung markiert ist oder sich widerspricht. Die Aufarbeitung verweist auf die genutzten Stellen statt sie zu kopieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – nur informieren, wenn das Ergebnis vom Plan dieses Tasks abweicht

Vorgehen:

1. Recherchieren (Websuche, Fachliteratur, Dokumentation, Papers). Quellen mit Link notieren; keine Formel ohne Quelle oder eigene Herleitung übernehmen.
2. Die Theorie in `docs/research/Task_17-<thema>.md` aufarbeiten: Modell und Formeln mit Einheiten, betrachtete Varianten mit Vor- und Nachteilen, gewählter Ansatz mit Begründung, Gültigkeitsgrenzen und Annahmen, numerische Fallstricke.
3. **Testorakel ableiten:** Referenzwerte, analytische Lösungen, Grenzfälle oder Erhaltungsgrößen festhalten, gegen die die Tests in `tests/` prüfen. Die Tests prüfen gegen diese Werte, nicht gegen die eigene Implementierung.
4. Weicht das Ergebnis vom Plan dieses Tasks ab, Umsetzungsschritte und Akzeptanzkriterien anpassen und den Nutzer informieren, bevor Code entsteht. Ist oben eine Freigabe verlangt, die Aufarbeitung dem Nutzer vorlegen und erst nach seiner ausdrücklichen Zustimmung mit der Umsetzung beginnen.
5. Link auf die Aufarbeitung hier eintragen: **Aufarbeitung:** [`docs/research/Task_17-sonne-thermostat.md`](../../docs/research/Task_17-sonne-thermostat.md)

## Umsetzungsschritte

1. Research abarbeiten (Sonnenstand, 2D-Projektion, energieerhaltende Strahlverfolgung, Reglermodelle).
2. Sonnenobjekt in Dokumentmodell und UI anlegen.
3. Strahlverfolgungs-Kernel mit Absorption/Transmission/Reflexion implementieren.
4. Tagesgang an die Simulationszeit koppeln.
5. Thermostat-Objekt und Regler implementieren.
6. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Energieerhaltung: eingestrahlte Leistung = absorbiert + transmittiert aus dem Gebiet + reflektiert aus dem Gebiet (< 1e-4 relativ), unabhängig von Gebietsgröße und Auflösung.
- Schattenwurf: Fläche im Schatten eines Blocks erhält keine Direktstrahlung.
- Sonnenstand: Elevation für einen Referenzort/-zeitpunkt gegen veröffentlichten Wert (< 0,5°).
- Zweipunktregler hält Sensortemperatur im Hystereseband; PI-Regler erreicht Sollwert ohne bleibende Abweichung (Test mit einfacher Szene).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Beispielszene „Haus in der Sonne mit geregelter Heizung“ läuft plausibel (manuell geprüft, Screenshot in den Notizen).

## Offene Fragen / Annahmen

- Offen bis Research: Reflexion diffus, spiegelnd oder beides in v1.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Research: [`docs/research/Task_17-sonne-thermostat.md`](../../docs/research/Task_17-sonne-thermostat.md) (Fable 5.2), Umsetzungsentscheidungen in Abschnitt 8. Offene Frage Reflexion: **nur diffus** in v1 (spiegelnd erst bei Bedarf).
- Beispielszene „Haus in der Sonne mit geregelter Heizung“ (`src/core/scene/examples/haus-sonne.json`, Datei-Menü): 10 × 5 m, 256 × 128, Ziegelwände, Betondecke, Steinwolle, Südfenster (Glas 8 cm), Heizkörper 600 W/m mit Zweipunkt-Thermostat (T1, 20 °C, 1 K), Konvektion, Strahlung, Sonne Berlin 21. März ab 06:00 UTC mit Tagesgang. Manuell geprüft (E2E `tests/e2e/sun.spec.ts`, Messwerte): läuft stabil ≈ 2,5× Echtzeit, Raumtemperatur im Band, Bilanzfehler < 0,001 %. Screenshot: [`docs/screens/task17-haus-sonne.png`](../../docs/screens/task17-haus-sonne.png).
- Abweichungen vom Plan (zur Durchsicht durch den Nutzer): Länge/UTC und Ausrichtung ψ als zusätzliche Eingaben, keine Sonnenzeit-Eingabe; Reflexion nur diffus; Glas-Transmission je Durchquerung (kein Beer–Lambert); Thermostat-Bildgrenze 10 s, Sonne 120/60 s; Stellgröße im Messbereich statt im Graphen; dynamische Quellen unter `supplied.radiation` gebucht; „Stationär lösen“ mit Sonne/Thermostat gesperrt; Konvektions-Nachbesserung (Beschleunigungskriterium) an Task_14-Code.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Sonnenstand (NOAA/Meeus, < 0,05° gegen SPA/USNO) und Projektion in den Schnitt (`src/sim/sun/position.ts`); Direktstrahlung in Ereignis-Streifen mit exakter Fußabdruck-Deposition, Glas je Durchquerung, diffuse Reflexionsstöße über die Task_16-Sichtfaktoren (`src/sim/sun/beam.ts`, Bilanz < 1e-10 gitterunabhängig); Tagesgang; Thermostat Zweipunkt/PI mit Anti-Windup (`src/sim/thermostat.ts`, `src/sim/dynamics.ts`); α_s/τ_s in Material und Bibliothek mit Quellen; UI (Szenen-Tab Sonne, Thermostat an der Wärmequelle, α_s/τ_s, Messbereich, Statusleiste); Beispielszene „Haus in der Sonne“. Abweichungen siehe Notizen.
- **Learnings & Stolpersteine:** (1) Bildgrenzen müssen die **Schrittlänge** begrenzen, nicht nur die Schrittzahl (`limitedStep`) – ein RKL2-Superschritt grober Gitter dauert Stunden. (2) Gekoppelte Konvektion aus der Ruhe mit kaltem Rand explodierte: die CFL-Bedingung liefert ohne Strömung keine Grenze; Beschleunigungskriterium √(CFL·h/|a|) behebt es (zuerst im f64-Löser reproduziert, dann GPU). (3) `traceRay` mit Rückseiten-Abzug lieferte Treffer hinter dem Startpunkt – roher Parameter t0 > 0 zuerst prüfen. (4) Thermostat ohne Konvektion heizt Räume zu langsam; Beispielszenen mit Luft brauchen Strömung.
- **Wichtige Entscheidungen und ihre Gründe:** Sonne im Strahlungs-Worker (f64, Modell im Cache, Neuberechnung nur bei Δβ ≥ 0,5°) statt GPU-Raytracing – exakte Bilanz, gemessen schnell genug. Alle dynamischen Zellquellen (Strahlung, Sonne, Regelkorrektur) über einen GPU-Kernel `combine` in den Zellbereich des Randpuffers – ein Pfad für gekoppelte und ungekoppelte Leitung, Bilanz exakt. Regler je Bild auf der CPU mit gleichem Code für GPU- und CPU-Modus.
- **Auswirkungen auf Folge-Tasks:** Task_18 (Kommando-API): `updateScene` akzeptiert `sun`; Thermostat liegt in `role.thermostat` der Wärmequelle (Kommandos für Formrollen genügen). Task_20 (Teilen/Export): Szenen mit `sun`, `solarAbsorptance`/`solarTransmittance` und Thermostat sind Format v1 ohne Versionssprung. Task_21 (Galerie): „Haus in der Sonne“ liegt schon im Datei-Menü (`file-example-sun`); Konvektions-Beispiele aus Task_14 fehlen dort noch. Jede neue dynamische Quelle nutzt `combineSources`/`GpuRadiation.combine`.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/sun tests/unit/sim/thermostat.test.ts tests/unit/sim/dynamics.test.ts tests/unit/sim/cpu/sun-thermostat.test.ts` (CPU-Tests brauchen lange Timeouts); Browser `npx vitest run --project browser tests/browser/ui/sun-thermostat.test.ts`; E2E `npx playwright test tests/e2e/sun.spec.ts` (≈ 2 min, Screenshots mit `HEAT2D_E2E_SHOTS=<Ordner>`). Materialliste nach Änderung an `materials.json` mit `HEAT2D_WRITE_DOCS=1` neu erzeugen. Bilanzprüfungen großer Szenen auf der GPU brauchen neben 1e-4·Zufuhr einen Term ≈ 1e-7·|gespeicherte Energie| (f32-Summe; Haus ≈ 6·10⁷ J → Joule Rundung).
