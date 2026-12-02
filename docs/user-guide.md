# Heat2D – Kurzanleitung (Leitungs-MVP)

> Stand: 2026-12-02, Meilenstein **Leitungs-MVP** (Task_12). Heat2D simuliert derzeit **Wärmeleitung** in festen Körpern. Strömung (Konvektion) und Wärmestrahlung folgen in späteren Versionen.

## Starten

- Im Browser öffnen (Entwicklung: `npm install`, dann `npm run dev` und <http://localhost:5173>). Empfohlen: aktuelles Chrome oder Edge (Desktop oder Tablet).
- Mit WebGPU rechnet Heat2D auf der Grafikkarte (Gitter bis 2048 × 2048 Zellen, je nach Gerät).
- **Ohne WebGPU** (ältere Browser, viele Linux-Systeme, fehlender Grafiktreiber) startet Heat2D automatisch im **CPU-Modus**: Ein Hinweis unten rechts nennt den Grund, die Statusleiste zeigt „CPU-Modus (kein WebGPU)“. Es rechnet derselbe Löser (in doppelter Genauigkeit, f64) in einem Hintergrund-Thread; die Oberfläche bleibt bedienbar. Grenzen: Gitter höchstens 256 × 256 Zellen, geladene Szenen werden auf 128 Zellen je Seite heruntergerechnet (Hinweis im Toast). Bei 128 × 128 läuft die Darstellung flüssig (gemessen 60 Bilder/s), bei 256 × 256 etwa halb so schnell.
- Zum Ausprobieren lässt sich der CPU-Modus mit dem Adresszusatz `?backend=cpu` erzwingen.

## Was das Leitungs-MVP kann

**Szene bauen**

- Rechteck (R), Ellipse (E) und Polygon (P) ins Feld zeichnen; Auswahl (V) zum Verschieben, Drehen (außerhalb der Ecken ziehen) und Skalieren (Griffe). Die Simulation läuft beim Bearbeiten weiter.
- Jedem Körper ein **Material** zuweisen – Materialbibliothek mit 69 Stoffen und Quellenangabe je Wert – oder ein eigenes Material anlegen.
- Rolle je Körper: keine, **Wärmequelle** (Leistung in W je Meter Tiefe) oder **feste Temperatur**; Anfangstemperatur je Körper.
- Szene (Inspector-Tab „Szene“): Feldgröße, Auflösung, Tiefe des 2D-Schnitts, Hintergrundmaterial, **Ränder** je Seite (adiabat, feste Temperatur, Wärmestrom, Wärmeübergang h/T∞), Umgebungstemperatur, Anzeigeeinheiten (°C/K, W/m oder W).
- Rückgängig/Wiederholen (Strg+Z / Strg+Y), Kopieren/Einfügen/Duplizieren, Pfeiltasten verschieben (Umschalt = ×10).
- Szenen speichern und öffnen (Strg+S / Strg+O, JSON-Format, alle Werte in SI-Einheiten).

**Messen und auswerten**

- **Sensoren** (S, erneut S wechselt den Typ): Thermometer, Wärmestrom durch eine Linie, Bereichsmittel. Werte in der Liste, im Feld und im **Live-Graphen**; Export als CSV.
- **Energiebilanz**: zu- und abgeführte sowie gespeicherte Leistung und der Bilanzfehler.
- **Genauigkeitsampel** in der Kopfleiste (gut/prüfen/unzuverlässig) aus Bilanzfehler, Zeitschritt und Auflösung der kleinsten Körper.
- **Temperatur unter dem Zeiger** in der Statusleiste.

**Darstellen**

- Vier Farbskalen (Inferno, Viridis, Cividis, Wärmebild), automatische oder feste Grenzen, Legende mit Einheit.
- **Isothermen** und **Wärmestrompfeile** (linear oder logarithmisch), ein-/ausschaltbar; weitere Optionen über „Anzeigeoptionen“.
- Zoom (Mausrad, +/−, Strg+0 = einpassen, Pinch), Schwenken mit dem Hand-Werkzeug (H) oder zwei Fingern.

**Rechnen**

- Start/Pause (Leertaste), Einzelschritt (.), Reset auf t = 0.
- Modi **Interaktiv** (schnell, ≈ 5 % Genauigkeit bei Benchmarks) und **Genau** (≈ 1 %).
- **Stationär lösen** (Strg+Enter): springt direkt in den Gleichgewichtszustand (Mehrgitterverfahren, typischerweise unter 0,1 s).

**Bedienung**: Maus, Stift und Touch (Tablet quer und hoch), Deutsch und Englisch, dunkles und helles Theme.

## Strömung (Vorschau, seit Task_13)

- **Datei → „Beispiel: Kanal mit Hindernis“** lädt eine Luftströmung (0,05 m/s Einlass links, Auslass rechts) um einen Zylinder und ein schräges Blech. Über „Feld: Geschwindigkeit“ in der Ansicht-Leiste wird der Geschwindigkeitsbetrag (m/s, Viridis) gezeigt; hinter dem Zylinder lösen sich periodisch Wirbel ab.
- Der Strömungslöser (inkompressibel, Projektionsverfahren auf versetztem Gitter, zweite Ordnung) ist gegen Referenzfälle geprüft: deckelgetriebener Hohlraum Re = 1000 (0,6 % von Botella & Peyret) und DFG-Zylinder Re = 100 (Strouhal-Zahl 0,6 %, größter Widerstandsbeiwert 2,1 % von der Referenz).
- Die Statusleiste zeigt den Strömungszeitschritt (CFL-gesteuert) und die Teilschritte je Bild; reicht die Rechenzeit nicht, läuft die Strömung langsamer, nie ungenauer. Bei numerischem Versagen (NaN) hält sie an und meldet das – „Reset“ startet neu.
- **Noch nicht:** Wärmetransport durch die Strömung und Auftrieb (Konvektion, folgt), Stromlinien/Partikel und Anemometer (folgen), Einstellen der Strömungsränder in der Oberfläche (nur über die Szenendatei, Format: `docs/scene-format.md`). Im CPU-Modus gibt es keine Strömung.

## Wie belastbar sind die Zahlen?

- Alle Rechnungen in SI-Einheiten; Leistungen und Energien **je Meter Tiefe** (2D-Schnitt), Anzeige in W über die eingestellte Tiefe.
- Der Löser ist gegen analytische Lösungen, einen unabhängigen f64-Referenzlöser und die Normfälle **ISO 10211 Fall 1 und 2** geprüft (größte Abweichung 0,048 K bzw. 0,039 K, Toleranz ±0,1 K).
- CPU- und GPU-Modus liefern bei gleicher Auflösung dieselben Sensorwerte (Abweichung ≤ 0,0001 % beim Zeitverlauf, ≤ 0,06 % stationär).
- Die Ampel warnt, wenn Bilanzfehler, Zeitschritt oder zu grobe Auflösung das Ergebnis verfälschen können – dann „Genau“ wählen oder die Auflösung erhöhen.

## Grenzen des MVP

- Wärme nur durch **Leitung**: Strömung läuft (siehe oben), transportiert aber noch keine Wärme (Luft wirkt für die Temperatur als ruhender Leiter); keine Wärmestrahlung, keine Sonne/Thermostate – folgen in späteren Versionen.
- Keine Phasenwechsel, keine temperaturabhängigen Stoffwerte, keine Achsensymmetrie, keine bauphysikalischen Kennwerte (Ψ, U, f_Rsi) als Auswertung.
- Noch nicht vorhanden: Skriptkonsole/Kommando-API, MCP-Server für KI-Modelle, Teilen per Link, Einbetten, PNG/Video-Export, Beispiel- und Validierungsgalerie, installierbare App bzw. Windows-Paket.
- Die simulierte Zeit und das Temperaturfeld werden nicht in der Szenendatei gespeichert (nur die Szene selbst).
- CPU-Modus: kleine Gitter (siehe oben); „Stationär lösen“ lässt sich dort nicht mitten im Lösen unterbrechen (dauert bei 128 × 128 nur ≈ 0,05 s, ein Abbruch stellt danach den vorigen Zustand wieder her).
- Bei Verlust der Grafikkarte (z. B. Treiber-Neustart) baut Heat2D die GPU-Ressourcen neu auf; der Simulationszustand beginnt dann wieder beim Anfangsfeld.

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
