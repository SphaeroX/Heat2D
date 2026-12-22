# Strömung, Strahlung, Sonne, Luftfeuchte

Leitsatz: **Strömung nur rechnen, wenn sie die Antwort ändert – und vor jeder Zahl prüfen, ob das Gitter die Grenzschicht trägt und der Zustand eingeschwungen ist.** Grundablauf: `guide_read { "topic": "simulate" }`, JSON-Formen und Fehlermeldungen: `guide_read { "topic": "reference" }`.

## 1. Braucht es Strömung?

- **Nein**, wenn nur die Temperatur eines Körpers in ruhiger oder angeblasener Luft gefragt ist. Körper bis an den Gebietsrand legen und dort den Wärmeübergang vorgeben: `scene_setBoundary { "side": "north", "type": "robin", "h": 8, "Tinf": "20 °C" }`. Das geht ohne WebGPU und sofort stationär. h in W/(m²·K), Lehrbuch-Größenordnung: Gase frei 2–25, Gase erzwungen 25–250, Flüssigkeiten frei 50–1000.
- **Nein**, wenn ein Luftspalt nur als Widerstand zählt: als Festkörper mit k_eff = Nu·k ansetzen (Nu aus dem Lehrbuch). Eine von unten beheizte waagerechte Schicht ruht unter Ra ≈ 1708: Nu = 1.
- **Ja**, wenn h selbst gesucht ist, die Verteilung im Fluid zählt (Fahne, Kurzschluss, Totzone) oder Luft durch eine Öffnung tauscht.
- Fluid ohne `flow` ist ruhende Luft mit k ≈ 0,026 W/(m·K) – eine Wärmequelle darin wird viel zu heiß.

## 2. Voraussetzung: WebGPU

`sim_status` vor dem Aufbau lesen: `backend: "gpu"` ist nötig. Bei `"cpu"` nimmt die App die Szene samt `flow` an und rechnet **nur Leitung** – ohne Fehler und ohne Eintrag in `warnings`. Kennzeichen: `flow.unsupported: true`, `metrics_get` liefert `null`, Ventilatoren wirken nicht, Markierung und Feuchte haben keinen Wert. Dann dem Nutzer sagen, dass er einen Browser mit WebGPU braucht, oder über h rechnen. Strahlung und Sonne laufen auch im CPU-Modus.

## 3. Einschalten

- `scene_update` ersetzt `flow` **als Ganzes**: immer alle vier Seiten nennen und `fluid`, `tracer`, `humidity` wiederholen, sonst sind sie weg. `flow: null` schaltet ab. Werte in `changes` und in `role` sind reine SI-Zahlen (K, m/s, rad); „20 °C“ wird dort abgelehnt.
- **Strömendes Fluid:** `flow.fluid` (Schlüssel eines Szenenmaterials), sonst der Hintergrund, falls er ein Fluid ist, sonst das erste Fluid der Formliste. Es strömt genau eines; alle anderen Fluide ruhen und leiten nur, auch Behälterfüllungen.
- In der Bibliothek haben nur `air-dry` und `water` eine Viskosität. Andere Fluide brauchen `mu` und für Auftrieb `beta` über `material_set`; ohne `mu` steht der Grund in `flow.error`.

Ränder je Seite, unabhängig von der thermischen Randbedingung derselben Seite:

| `type` | wofür |
|---|---|
| `wall` | feste Wand mit Haftung; `velocity` = tangential bewegte Wand |
| `slip` | Symmetrie oder gedachter Rand ohne Reibung, kein Durchfluss |
| `inlet` | `velocity` > 0 ins Gebiet hinein; `profile: "parabolic"` hat die Spitze 1,5 × Mittel über die **ganze** Seite |
| `outlet` | offen, Druck 0, Luft darf auch zurückströmen |

- Zu jedem `inlet` gehört ein `outlet`. Fehlt er, lehnt die App nicht ab, aber die Massenbilanz geht nicht auf.
- Einströmende Luft hat `initialTemperature` der Szene, zugleich Bezug des Auftriebs. Bei offenen Rändern also die **Außentemperatur** wählen; warme Bereiche bekommen eigene Anfangswerte. Andere Zuluft: `temperature` (K) am `inlet` oder `outlet`.
- Thermisch gehört `adiabatic` an offene Seiten: Die Strömung trägt ihre Wärme trotzdem hinaus.

```calls app
// Leere Szene: warmer Zylinder in Luft, kalte Wände, h aus freier Konvektion. Beton statt Kupfer: Abschnitt 5
scene_update {"changes": {"domain": {"width": 0.1, "height": 0.1}, "grid": {"nx": 256, "ny": 256}, "initialTemperature": 293.15}}
material_assign {"target": "background", "library": "air-dry"}
shape_add {"kind": "ellipse", "id": "rohr", "x": "50 mm", "y": "40 mm", "width": "20 mm", "height": "20 mm", "role": {"kind": "fixed", "temperature": 313.15}}
material_assign {"target": "rohr", "library": "concrete"}
scene_update {"changes": {"boundary": {"west": {"type": "dirichlet", "T": 293.15}, "east": {"type": "dirichlet", "T": 293.15}, "south": {"type": "dirichlet", "T": 293.15}, "north": {"type": "dirichlet", "T": 293.15}}, "flow": {"boundary": {"west": {"type": "wall"}, "east": {"type": "wall"}, "south": {"type": "wall"}, "north": {"type": "wall"}}}}}
sensor_add {"kind": "anemometer", "x": "50 mm", "y": "70 mm"}
sim_setTimeMode {"mode": "transient"}
sim_reset
sim_runFor {"duration": "10 s"}
sim_status
metrics_get
balance_get
```

## 4. Gitter und Kennzahlen

Vor dem Lauf abschätzen (Lehrbuch): Ra = gβΔT·L³/(να), Re = U·L/ν. Dicke der Grenzschicht δ ≈ L·Ra^(−1/4) bei freier, δ ≈ L/√Re bei erzwungener Strömung. L = Maß des **Körpers** oder Spalts. Für Luft bei 20 °C: ν = 1,5·10⁻⁵, α = 2,1·10⁻⁵ m²/s, β = 3,4·10⁻³ 1/K; für Wasser 1,0·10⁻⁶, 1,4·10⁻⁷, 2,1·10⁻⁴.

- **Mindestens 3 Zellen in δ**, für belastbare Wärmeströme eher 5–10 (Faustregel). Beispiel oben: ΔT = 20 K, L = 20 mm → Ra ≈ 1,7·10⁴, δ ≈ 1,8 mm, Zelle 0,39 mm → gut 4 Zellen.

`metrics_get` nach dem Anlaufen:

| Feld | Bedeutung und Falle |
|---|---|
| `regime.regime` | `laminar`; `underresolved` = Grenzschicht unter 3 Zellen, Gitter verfeinern; `turbulent` = Ra > 10⁹ oder Re > 2000 |
| `regime.ra`, `re`, `layerCells` | mit L = **Gebietshöhe** (Ausdehnung längs der Schwerkraft), ΔT = Spanne im ganzen Feld samt Festkörpern, U = größte Geschwindigkeit. Für den Körper selbst umrechnen |
| `regime.boussinesqWarning` | β·ΔT > 0,1, bei Luft ab etwa 30 K: Stoffwerte sind konstant gerechnet, die Zahl wird unsicherer |
| `nu` | je `heatFlux`-Sensor q·L/(k·ΔT) mit denselben L und ΔT |

`flow.maxSpeed` in `sim_status` (und damit `re`) ist eine obere Schranke; exakt wird sie, solange die Ansicht die Geschwindigkeit zeigt: `view_set { "field": "speed" }`.

**Nur Größenordnung** ist das Ergebnis bei `turbulent`: kein Turbulenzmodell, und Wirbel in 2D verhalten sich anders als in 3D. Ein Raum (2,5 m, 10 K) liegt schon bei Ra ≈ 10¹⁰. Solche Läufe zeigen Muster, aber kein belastbares h. Das in der Antwort sagen.

## 5. Zeit: Schritt, Betriebsart, Laufzeit

Der Teilschritt folgt der strengsten Grenze (h = Zellweite): etwa 0,5·h/u (`accurate`: 0,3), 0,2·h²/ν und 0,2·h²/α mit dem **größten** α aller Zellen ohne feste Temperatur, auch der Festkörper. Bei h = 1 mm: Luft etwa 9 ms, Aluminium 2 ms, u = 1 m/s 0,5 ms. Halbe Zellweite: vierfache Zellen, zwei- bis viermal so viele Schritte.

- **Metall bremst, auch mit Rolle `fixed`:** Angeschnittene Zellen am Rand runder, schräger oder nicht gitterbündiger Formen rechnen mit dem Metall. Im Beispiel oben (Leitungsgrenze) wäre der Schritt mit Kupfer rund dreimal kleiner als mit Beton. Bei `fixed` ist das Material für den Wärmestrom fast gleichgültig (nur ε zählt bei Strahlung): einen schlecht leitenden Festkörper wie `concrete` nehmen.
- **Tempo messen, dann planen:** `sim_play`, nach kurzer Zeit `sim_status` → `realtimeFactor` (simulierte je echte Sekunde, nur im Lauf), `sim_pause`. Lange Läufe in mehrere `sim_runFor` teilen: Nach 10 Minuten echter Zeit antwortet der Server mit einem Fehler, obwohl die App weiterrechnet. Volles Tempo: `sim_setSpeed { "speed": "max" }`.
- **Betriebsart `transient` ist Pflicht.** `conduction` (Leitungs-Zeitraffer) friert die Strömung ein, und sie **transportiert keine Wärme mehr**: Ergebnis wie in ruhender Luft. Die Einstellung überlebt Neuladen. Steht `convectionOff` in `warnings`: `sim_setTimeMode { "mode": "transient" }`, dann `sim_reset`.
- `sim_solveSteady` gibt es mit Strömung nicht. Antwortet es doch (Zeitraffer `conduction`, CPU-Modus), ist die Strömung **nicht** enthalten. Varianten (`guide_read { "topic": "compare" }`) mit einer Dauer statt „stationär“ rechnen.
- **Träge Wände:** Luft schwingt in Sekunden bis Minuten ein, Mauern in Stunden bis Tagen (t ≈ d²/α). Wandtemperatur vorgeben oder h aus einem kurzen Strömungslauf in ein Leitungsmodell übernehmen.
- Änderungen an der Szene behalten Feld, Strömung und Uhr, solange Gitter und `initialTemperature` der Szene gleich bleiben; sonst beginnt der Lauf neu bei t = 0. Neue Anfangswerte von Formen gelten erst nach `sim_reset`.

## 6. Eingeschwungen? Dann messen

1. Umwälzzeit abschätzen: t_U ≈ L/u mit u aus einem Anemometer. Mindestens fünf t_U anlaufen lassen (Faustregel), bei `heater` zusätzlich dessen Aufheizzeit.
2. `sensors_log` lesen und zwei aufeinanderfolgende Fenster von je mehreren t_U mitteln. Unterscheiden sich die Mittel um weniger als 1–2 % der Übertemperatur (Faustregel), ist der Zustand quasi-stationär.
3. Pendelt der Wert (Wirbelablösung, tanzende Fahne), **Mittel und Schwankung** angeben, nie den letzten Einzelwert.
4. Leistung eines Körpers fester Temperatur: `balance_get` zu zwei Zeiten; P = Δ`energy.supplied.fixed` / Δ`energy.time` in W/m (Summe aller festen Körper, ohne Strahlung). Daraus h = P/(Umfang·ΔT).

Sensoren im Fluid:

- **`anemometer`:** Betrag der Geschwindigkeit an einem Punkt, ohne Richtung.
- **`volumeFlow`:** Netto-Volumenstrom durch eine Linie in m²/s je Meter Tiefe, positiv in Richtung `angle`. An einer einzigen Öffnung heben sich Hin- und Rückstrom auf; je einen Sensor über obere und untere Hälfte legen.
- **`heatFlux`:** `parts` trennt `conduction`, `advection`, `radiation`. `advection` ist Enthalpie gegenüber der Anfangstemperatur der Szene, durch einen Teilquerschnitt also bezugsabhängig. Unmittelbar an einer Wand trägt `conduction` den gesuchten Wärmeübergang.

Zum Schluss das Gitter einmal verfeinern und das Mittel vergleichen.

## 7. Ventilator und Schwerkraft

- Ein Ventilator ist eine Form **aus dem strömenden Fluid** mit Rolle `fan`, etwa `shape_add { "kind": "rect", "x": "15 mm", "y": "50 mm", "width": "10 mm", "height": "60 mm", "material": "air-dry", "role": { "kind": "fan", "speed": 0.3 } }`. Material immer nennen, sonst erbt sie das der letzten Form; ein Festkörper versperrt den Weg.
- `speed` ist eine **Zielgeschwindigkeit, kein Volumenstrom**: Die Form zieht die Luft auf ihrer Fläche zu diesem Wert; was ankommt, hängt von Widerstand, Zeitschritt und Länge in Blasrichtung ab. Mit `volumeFlow` quer dahinter messen und `speed` nachstellen. Bei festem Volumenstrom besser ein `inlet`.
- Ohne `outlet` in der Rolle bläst er längs lokal +x; negative `speed` kehrt um. Er braucht offene Gebietsseiten vor und hinter sich oder Platz zum Umwälzen.
- Schwerkraft ist ohne Angabe die der Erde nach unten. `scene_setGravity { "preset": "zero" }` trennt erzwungene von freier Konvektion.

## 8. Warnzeichen

| Beobachtung | Ursache und Abhilfe |
|---|---|
| Körper viel zu heiß, `advection` überall 0 | keine Strömung: `flow` fehlt, `convectionOff`, CPU-Modus oder `flow.error` |
| `metrics_get` liefert `null` | dieselben Ursachen; in `sim_status` nachsehen |
| `flow.failed: true`, Zeit steht, `sim_runFor` endet nicht | Feld ist divergiert. Nicht `sim_pause`: erst die Szene korrigieren (Einlass, Leistung, enge Spalte, Gitter), dann `sim_reset`; der offene Aufruf rechnet neu bis zu seiner Zielzeit und antwortet |
| neues `sim_runFor` hält zu früh an und antwortet nie | ein früher abgebrochenes `sim_runFor` ist noch vorgemerkt und stoppt an seiner Zielzeit: mit `sim_play` fortsetzen |
| nichts bewegt sich trotz ΔT | Fluidform aus anderem Fluid ruht; `beta` fehlt; Schwerkraft 0 |

## 9. Strahlung und Sonne
<!-- read when: sobald Wärmestrahlung (matte Flächen in ruhiger Luft: schon bei Raumtemperatur), Fenster, Sonne oder PV mitspielen -->

### Wann Strahlung zählt

Sie ist ohne `radiation` **aus**. Abschätzung: h_rad ≈ 4·ε·σ·T_m³ mit σ = 5,67·10⁻⁸ W/(m²·K⁴); für ε = 0,9 bei 20 °C rund 5, bei T_m = 350 K rund 9 W/(m²·K). Für matte Flächen in ruhiger Luft ist das so viel wie die freie Konvektion, schon bei Raumtemperatur. Klein ist sie bei blankem Metall (ε ≈ 0,1) und bei kräftiger Anströmung.

- **Emissionsgrad** kommt vom Material; fehlt er, gilt 0,9. Aluminium der Bibliothek ist blank (0,09); für lackierte oder eloxierte Flächen (nahe 0,9) mit `material_set` ein eigenes, vollständiges Material anlegen.
- Nur Festkörper strahlen; Fluide, auch Wasser, sind durchsichtig, Glas nicht.
- Alle vier Seiten angeben: `environment` ist eine schwarze Umgebung (ohne `temperature`: Anfangstemperatur der Szene), `reflective` passt für Symmetrie und adiabate Wände.
- **Nicht doppelt zählen:** Festkörper am Gebietsrand strahlen bei `environment` zusätzlich zu `robin` ab. Übliche Gesamtwerte (innen etwa 8, außen 25) enthalten sie schon; dann rein konvektives h einsetzen oder die Seite auf `reflective` stellen.
- Immer `sim_runFor` verwenden: `sim_solveSteady` wird mit Strahlung oder Sonne verweigert.
- Nach Änderungen rechnet die App die Sichtfaktoren neu. Vor dem Lauf muss `sim_status` `radiation.active: true` und `computing: false` zeigen, bei Sonne `sun.ready: true`.

```calls
// Heiße Platte strahlt auf eine kühle, ohne Strömung
shape_add {"kind": "rect", "id": "heiss", "x": "50 mm", "y": "10 mm", "width": "60 mm", "height": "5 mm", "role": {"kind": "fixed", "temperature": 400}}
material_assign {"target": "heiss", "library": "concrete"}
shape_add {"kind": "rect", "id": "kuehl", "x": "50 mm", "y": "40 mm", "width": "60 mm", "height": "5 mm"}
material_assign {"target": "kuehl", "library": "concrete"}
scene_update {"changes": {"radiation": {"boundary": {"west": {"type": "environment", "temperature": 293.15}, "east": {"type": "environment", "temperature": 293.15}, "south": {"type": "reflective"}, "north": {"type": "environment", "temperature": 293.15}}}}}
sensor_add {"kind": "heatFlux", "x": "50 mm", "y": "25 mm", "length": "60 mm", "angle": "90 deg"}
sim_runFor {"duration": "60 s"}
sensors_read
```

### Sonne

- `sun` ist von `radiation` unabhängig. Für Oberflächentemperaturen meist beides einschalten, sonst strahlen sie nicht ab.
- Direktes Licht zählt in `heatFlux` nicht mit. Fehlt `solarAbsorptance` auch in der Bibliothek, absorbiert ein Festkörper 60 %; das ist nicht ε.
- **Fester Stand:** `scene_update { "changes": { "sun": { "kind": "angle", "angle": 1.05, "irradiance": 800 } } }`. Der Winkel in rad zeigt, **woher** das Licht kommt, gegen +x: nahe 0 = von rechts, π/2 = von oben, erlaubt nur zwischen 0 und π. `irradiance` gilt senkrecht zum Strahl.
- **Ort und Zeit:** `kind: "location"` mit allen Feldern: `start` in **UTC** (mit Z), `latitude` und `longitude` in rad, `planeAzimuth` = Himmelsrichtung der +x-Achse (0 Nord, π Süden), `dni` in W/m², `dayCourse`. Nur mit `dayCourse: true` läuft die Sonne mit der simulierten Zeit. Nachts ist `sun.irradiance` 0.
- Ein Tagesgang mit Strömung dauert viel zu lange (Schritte in Millisekunden): Luft durch h oder k_eff ersetzen.
- **Verschatter** (`shade_add`) schwächen nur das direkte Licht und dürfen außerhalb des Gebiets liegen. Bewegte bremsen den Lauf; für Tagesmittel einen ruhenden mit mittlerem τ nehmen.
- **PV und Heliostat** über `shape_setSolar`: `photovoltaic` = Anteil η des **absorbierten** Lichts, der als Strom statt Wärme zählt; Leistung in `sun.electric` (W/m). Ein Heliostat braucht `solarSpecular` > 0 im Material.

## 10. Luftmassen und Luftfeuchte
<!-- read when: vor Lüftung, Luftaustausch, Feuchte oder Taupunktfragen -->

- `initialTemperature` der Szene = Außenluft, Raumluft = Luftmasse: `shape_addAirMass { "kind": "rect", "x": 4.4, "y": 1.45, "width": 4, "height": 2.5, "temperature": "21 °C", "humidity": 0.5, "marked": true }`. Sie liegt unter allen Körpern und strömt mit. Außenseiten `outlet`, danach `sim_reset`.
- **Luftaustausch mit `marked: true` verfolgen**, nicht über die Temperatur (Wände wärmen die Luft wieder auf). Der Sensor `markerMean` gibt den verbliebenen Anteil 0…1; einströmende Luft ist unmarkiert. Bei guter Mischung ist der Luftwechsel je Zeit ≈ −ln(c)/t (Abschätzung).
- **Zuluft je Seite:** `temperature` (K) und `humidity` (0…1) am `inlet` oder `outlet`, am Auslass nur für Rückströmung.
- **Feuchte einschalten:** in `flow` das Feld `"humidity": {"ambient": 0.8}` ergänzen (0…1 bei `initialTemperature` der Szene). Die Feuchte einer Luftmasse gilt bei **ihrer** Temperatur; fehlt sie, trägt sie so viel Wasser wie die Außenluft.
- **`hygrometer`:** `measure` ist `relative` (0…1), `mixingRatio` (kg Wasser je kg trockene Luft, nicht g) oder `dewPoint` (K). Anhalt: 21 °C/50 % → Taupunkt 10,2 °C.
- **Kondensation wird nicht gerechnet:** keine latente Wärme, keine Feuchtequellen, keine Baustofffeuchte. Tauwasser droht, wo eine Oberfläche kälter ist als der Taupunkt der Luft davor: `thermometer` an der Fläche gegen `hygrometer` mit `dewPoint` stellen. Relative Feuchte über 1 heißt übersättigt.

## 11. Partikel
<!-- read when: nur wenn Partikel gefragt sind -->

- Kugeln im Fluid der Szene, einzeln (`particle_add`) oder aus einer Quelle (`feeder_add`), zusammen höchstens 5000. Ohne Angabe 2 mm und 1000 kg/m³; sie fallen also in Luft. Um nur die Strömung zu zeigen, genügt `view_set { "overlays": { "streamlines": true } }`.
- Ohne weiteres ändern sie Temperatur und Strömung **nicht**; `particle_setCoupling` schaltet die Rückwirkung ein. Wärme tauschen nur Partikel mit `temperature`.
- `inlet` und `outlet` lassen sie hinaus, andere Ränder und Festkörper werfen sie zurück. Lage: `particles_read`.
