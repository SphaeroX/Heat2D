# Heat2D – Kurzanleitung

> Version 1.0 (2026-12-03). English: [`user-guide.en.md`](user-guide.en.md). Heat2D simuliert **Wärmeleitung**, **Konvektion** (Strömung mit Auftrieb), **Wärmestrahlung** zwischen Oberflächen, **Sonneneinstrahlung** und **geregelte Heizungen** in einem 2D-Schnitt – auf der Grafikkarte und mit Zahlen, die gegen Benchmarks geprüft sind.

## Starten und installieren

- **Im Browser:** <https://sphaerox.github.io/Heat2D/> in aktuellem Chrome oder Edge (Desktop oder Tablet) öffnen. Über das Installieren-Symbol in der Adressleiste wird Heat2D zur App; nach dem ersten Besuch läuft sie auch **offline**. Gibt es eine neue Version, erscheint ein Hinweis „Neu laden“.
- **Windows-Desktop-App:** Installer (`Heat2D_1.0.0_x64-setup.exe` bzw. `.msi`) ausführen; WebView2 wird bei Bedarf mitinstalliert. Die Pakete sind (noch) nicht signiert – Windows SmartScreen zeigt eine Warnung („Weitere Informationen → Trotzdem ausführen“).
- **Systemanforderungen:** WebGPU-fähiger Browser (Chrome/Edge ab 113) und Grafikkarte mit aktuellem Treiber für die volle Leistung (Gitter bis 2048 × 2048). **Ohne WebGPU** startet Heat2D automatisch im **CPU-Modus** (Hinweis unten rechts, Statusleiste „CPU-Modus“): derselbe Löser in doppelter Genauigkeit in einem Hintergrund-Thread, Gitter höchstens 256 × 256 (geladene Szenen werden auf 128 Zellen je Seite heruntergerechnet), **keine Strömung**. Erzwingen mit dem Adresszusatz `?backend=cpu`.
- **Selbst bauen:** `npm install`, dann `npm run dev` und <http://localhost:5173>.

## Szene bauen

- Rechteck (R), Ellipse (E) und Polygon (P) ins Feld zeichnen; Auswahl (V) zum Verschieben, Drehen (außerhalb der Ecken ziehen) und Skalieren (Griffe). Die Simulation läuft beim Bearbeiten weiter.
- Jedem Körper ein **Material** zuweisen – Materialbibliothek mit 69 Stoffen und Quellenangabe je Wert – oder ein eigenes Material anlegen.
- Rolle je Körper: keine, **Wärmequelle** (Leistung in W je Meter Tiefe, optional mit **Thermostat**), **feste Temperatur** oder **Ventilator**; Anfangstemperatur je Körper.
- Szene (Inspector-Tab „Szene“): Feldgröße, Auflösung, Tiefe des 2D-Schnitts, Hintergrund, **Ränder** je Seite (adiabat, feste Temperatur, Wärmestrom, Wärmeübergang), **Strömung**, **Strahlung**, **Sonne**, Anzeigeeinheiten (°C/K, W/m oder W).
- Rückgängig/Wiederholen (Strg+Z / Strg+Y), Kopieren/Einfügen/Duplizieren, Pfeiltasten verschieben (Umschalt = ×10). Speichern und Öffnen (Strg+S / Strg+O, JSON, SI-Einheiten).

## Messen und auswerten

- **Sensoren** (S, erneut S wechselt den Typ): Thermometer, Wärmestrom durch eine Linie, Bereichsmittel, Anemometer. Werte in Liste, Feld und **Live-Graph**; Export als CSV.
- **Energiebilanz** (zu-, abgeführte und gespeicherte Leistung, Bilanzfehler) und **Genauigkeitsampel** (gut/prüfen/unzuverlässig) aus Bilanzfehler, Zeitschritt und Auflösung der kleinsten Körper – bei Warnung „Genau“ wählen oder die Auflösung erhöhen.
- Mit Strömung: Kennzahlen Ra, Re, Pr, Nu und Regime im Messbereich; Thermostate mit Stellgröße.

## Darstellen

- Felder Temperatur, Geschwindigkeit, Wirbelstärke; vier Farbskalen (Inferno, Viridis, Cividis, Wärmebild), automatische oder feste Grenzen.
- **Isothermen**, **Wärmestrompfeile**, **Tracer** und **Stromlinien** ein-/ausschaltbar; Zoom (Mausrad, +/−, Strg+0, Pinch), Schwenken (H oder zwei Finger).

## Rechnen

- Start/Pause (Leertaste), Einzelschritt (.), Reset auf t = 0; **Zeitraffer** ×1 … ×1000 oder „max“.
- Modi **Interaktiv** (schnell, ≈ 5 % bei Benchmarks) und **Genau** (≈ 1 %).
- **Stationär lösen** (Strg+Enter): Gleichgewicht direkt (Mehrgitterverfahren, typisch < 0,1 s) – nur für reine Wärmeleitung (nicht mit Strömung, Strahlung, Sonne oder Thermostat).
- Mit Strömung: **Leitungs-Zeitraffer** hält die Strömung an und rechnet nur Wärmeleitung mit großen Schritten (für langsame Wände).

## Strömung, Strahlung, Sonne

- **Strömung/Konvektion** (nur mit WebGPU): inkompressibel mit Boussinesq-Auftrieb, Ränder als Wand, Gleitwand, Einlass oder Auslass, Ventilatoren als Körperrolle. Geprüft gegen den deckelgetriebenen Hohlraum, den DFG-Zylinder und de Vahl Davis.
- **Wärmestrahlung** grau-diffus zwischen Festkörpern (Fluide durchsichtig); Emissionsgrad vom Material; Gebietsränder als Umgebung oder reflektierend.
- **Sonne** als Winkel oder aus Ort und Zeit mit Tagesgang; Schatten, solarer Absorptions- und Transmissionsgrad (Glas), diffuse Reflexion.
- **Grenzen:** keine Turbulenzmodelle (laminar), keine spiegelnden Flächen, kein Spektrum, keine Phasenwechsel, keine temperaturabhängigen Stoffwerte, keine Achsensymmetrie.

## Galerie, Validierung, Teilen

- **Datei → Galerie und Validierung …:** zwölf Beispiele in fünf Kategorien; die **Validierung** rechnet ISO 10211, de Vahl Davis, Rayleigh-Bénard, Hohlraum, DFG-Zylinder und Sichtfaktoren auf deinem Gerät nach und zeigt Soll, Ist, Abweichung und Ampel.
- **Datei → Teilen und exportieren …:** Link mit der ganzen Szene (nichts wird hochgeladen), iframe-Snippet zum Einbetten (z. B. in Moodle), Export als PNG mit Legende, Video (WebM), Sensor-CSV und Temperaturfeld (CSV, VTK).

## Skripte und KI

- **Bearbeiten → Skriptkonsole …:** JavaScript mit der Kommando-API, z. B. `await heat.shape.add({ kind: "rect", width: "2 cm", height: "1 cm" })` oder `heat.every(60, fn)` in simulierter Zeit. Alle Kommandos: [`api.md`](api.md). Skripte laufen abgeschottet ohne Zugriff auf Seite, Dateien oder Netz.
- **Datei → KI-Verbindung (MCP) …:** Claude oder ein anderer MCP-Client bedient Heat2D, nachdem du „Verbinden und erlauben“ gewählt hast. Einrichtung: [`mcp.md`](mcp.md).

## Wie belastbar sind die Zahlen?

- Alle Rechnungen in SI-Einheiten; Leistungen und Energien **je Meter Tiefe** (2D-Schnitt), Anzeige in W über die eingestellte Tiefe.
- Jeder Löser ist gegen analytische Lösungen, einen unabhängigen f64-Referenzlöser und veröffentlichte Benchmarks geprüft (ISO 10211 Fall 1/2: größte Abweichung 0,048 K bzw. 0,039 K bei ±0,1 K Normtoleranz; Hohlraum Re 1000: 0,6 %; de Vahl Davis: ≤ 0,25 % im Modus Genau). Die Validierungsgalerie zeigt die Werte auf deinem Gerät.
- Die simulierte Zeit und das Temperaturfeld werden nicht in der Szenendatei gespeichert (nur die Szene).

## Tastenkürzel (Auswahl)

| Taste | Aktion |
|---|---|
| V, R, E, P, H, Z | Auswahl, Rechteck, Ellipse, Polygon, Hand, Zoom |
| S | Sensor (erneut: Typ wechseln) |
| Leertaste / . | Start/Pause / Einzelschritt |
| Strg+Enter | stationär lösen |
| Strg+Z / Strg+Y | rückgängig / wiederholen |
| Strg+C / V / X / D | kopieren / einfügen / ausschneiden / duplizieren |
| Entf | Auswahl löschen |
| Strg+S / Strg+O | speichern / öffnen |
| + / − / Strg+0 | zoomen / einpassen |
