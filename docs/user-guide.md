# Heat2D – Kurzanleitung

> Stand: 2026-12-03, nach Task_21. Heat2D simuliert **Wärmeleitung** in festen Körpern, **Konvektion** (Strömung mit Auftrieb und Wärmetransport, nur mit WebGPU), **Wärmestrahlung** zwischen Oberflächen, **Sonneneinstrahlung** und **geregelte Heizungen**.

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

## Strömung und Konvektion (seit Task_13/14/15)

- **Datei → „Beispiel: Kanal mit Hindernis“** lädt eine Luftströmung (0,05 m/s Einlass links, Auslass rechts) um einen Zylinder und ein schräges Blech. Über „Feld: Geschwindigkeit“ in der Ansicht-Leiste wird der Geschwindigkeitsbetrag (m/s, Viridis) gezeigt; hinter dem Zylinder lösen sich periodisch Wirbel ab.
- Der Strömungslöser (inkompressibel, Projektionsverfahren auf versetztem Gitter, zweite Ordnung) ist gegen Referenzfälle geprüft: deckelgetriebener Hohlraum Re = 1000 (0,6 % von Botella & Peyret) und DFG-Zylinder Re = 100 (Strouhal-Zahl 0,6 %, größter Widerstandsbeiwert 2,1 % von der Referenz).
- Die Statusleiste zeigt den Strömungszeitschritt (CFL-gesteuert) und die Teilschritte je Bild; reicht die Rechenzeit nicht, läuft die Strömung langsamer, nie ungenauer. Bei numerischem Versagen (NaN) hält sie an und meldet das – „Reset“ startet neu.
- Seit Task_14 transportiert die Strömung Wärme und Auftrieb treibt sie an (Konvektion); Strömungsränder, Ventilatoren und Kennzahlen (Ra, Re, Pr, Nu, Regime) lassen sich in der Oberfläche einstellen bzw. ablesen. Im CPU-Modus gibt es keine Strömung.
- **Sichtbar machen (Task_15):** Schalter **Tracer** (Partikel treiben mit der Strömung) und **Stromlinien** in der Ansicht-Leiste; Feld **Wirbelstärke** (ω in 1/s, Cividis, Drehsinn positiv gegen den Uhrzeigersinn) neben Temperatur und Geschwindigkeit. Sensor **Anemometer** (S mehrfach drücken) misst Geschwindigkeitsbetrag und Richtung, auch im Graphen (m/s).
- **Zeitraffer:** Dropdown neben der Zeitanzeige – × 1, × 10, × 100, × 1000 simulierte Sekunden je Sekunde oder „max“ (so schnell es geht); der erreichte Faktor steht unter der Zeit.
- **Zeit-Betriebsarten** (nur mit Strömung): **Transient** – Strömung und Temperatur mit gemeinsamer Uhr. **Leitungs-Zeitraffer** – die Strömung wird angehalten (ihr Feld bleibt stehen und transportiert keine Wärme), die Temperatur läuft nur mit Wärmeleitung und großen Schritten; gedacht für langsame Wände (z. B. Stunden einer Betonwand). Die Statusleiste zeigt dann „Strömung eingefroren · nur Leitung“. **Stationär** – Knopf „Stationär lösen“ (nur Leitung, ohne Uhr).

## Wärmestrahlung (seit Task_16)

- **Szene → Strahlung: An** schaltet graue, diffuse Flächenstrahlung zwischen Festkörpern ein (Luft und andere Fluide sind durchsichtig). Je Gebietsseite: **Umgebung** (schwarz, feste Strahlungstemperatur, Standard = Umgebungstemperatur) oder **reflektierend** (Wand ohne Abstrahlung).
- Der **Emissionsgrad ε** kommt vom Material (Bibliothek mit Quelle je Wert, eigene Materialien frei einstellbar; ohne Angabe 0,9). Metalle hängen stark vom Oberflächenzustand ab – blank poliert strahlen sie viel weniger als oxidiert.
- Die Sichtfaktoren (wer sieht wen, mit Verdeckung) werden nach jeder Geometrieänderung im Hintergrund neu berechnet (typisch unter 0,1 s); die Statusleiste zeigt Zahl der Flächen und Rechenzeit.
- Geprüft gegen Hottels Fadenmethode (Sichtfaktoren < 1 %), die Netzwerkmethode für graue Flächen und das Abkühlen einer Platte durch Strahlung (< 0,5 %); die Energiebilanz enthält die Strahlung.
- **Grenzen:** keine spiegelnden Flächen, kein Glas, das Wärmestrahlung durchlässt, kein Spektrum, keine strahlenden Gase; „stationär lösen“ ist mit Strahlung gesperrt (die Simulation erreicht den stationären Zustand mit Zeitraffer).

## Sonne und Thermostat (seit Task_17)

- **Szene → Sonne:** als Winkel (Einfallsrichtung und Bestrahlung) oder aus **Ort und Zeit** (UTC, Breite, Länge, Himmelsrichtung der +x-Achse, Direktstrahlung) mit optionalem **Tagesgang**. Die Sonne wirft Schatten; Oberflächen nehmen nach ihrem solaren Absorptionsgrad α_s auf, Glas lässt τ_s durch (Treibhauseffekt mit der Wärmestrahlung). Reflektiertes Licht wird diffus weiterverteilt.
- **Thermostat:** an einer Wärmequelle (Objekt-Tab) – Zweipunkt mit Schaltdifferenz oder PI-Regler – mit einem Thermometer bzw. Bereichsmittel als Fühler. Die Stellgröße steht im Messbereich. Geregelt wird je Bild; solange ein Thermostat aktiv ist, rechnet ein Bild höchstens 10 s simulierte Zeit.
- **Beispiel:** Datei → „Haus in der Sonne mit geregelter Heizung“ (Konvektion, Strahlung, Sonne mit Tagesgang am 21. März in Berlin, Zweipunkt-Thermostat 20 °C).
- **Grenzen:** keine diffuse Himmelsstrahlung, keine spiegelnden Flächen, Glas ohne Winkelabhängigkeit (ab ≈ 60° Einfall > 10 % Fehler), Sonne nur im senkrechten Schnitt.

## Skriptkonsole und Kommando-API (seit Task_18)

- **Bearbeiten → Skriptkonsole …** führt JavaScript aus: `await heat.shape.add({ kind: "rect", width: "2 cm", height: "1 cm" })`, `await heat.sensors.read()`, `await heat.sim.runFor({ duration: "1 h" })` … Alle Kommandos mit Parametern und Beispielen: [`api.md`](api.md). Werte mit Einheit als Text („20 °C“, „5 mm“).
- **Zeitgesteuert:** `heat.every(60, fn)` und `heat.at("1 h", fn)` laufen in **simulierter** Zeit und feuern genau dort, unabhängig von der Rechengeschwindigkeit. „Stopp“ beendet Skript und Aufgaben.
- Skripte laufen abgeschottet ohne Zugriff auf Seite, Dateien oder Netz. Bearbeitungen aus Skripten lassen sich wie gewohnt rückgängig machen.

## Galerie und Validierung (seit Task_21)

- **Datei → Galerie und Validierung …:** zwölf Beispiele (Wärmeleitung, Konvektion und Strömung, Wärmestrahlung, Sonne und Gebäude, Elektronik-Kühlung) mit kurzer Erklärung; „Öffnen“ lädt die Szene.
- **Validierung:** Heat2D rechnet veröffentlichte Benchmarks (ISO 10211, de Vahl Davis, Rayleigh-Bénard, deckelgetriebener Hohlraum, DFG-Zylinder, Sichtfaktoren) auf deinem Gerät nach und zeigt Soll, Ist, Abweichung und Ampel. Schnelle Fälle dauern Sekunden, die großen Strömungsfälle einige Minuten.

## Teilen, Einbetten, Export (seit Task_20)

- **Datei → Teilen und exportieren …** erzeugt einen Link, der die ganze Szene enthält (nichts wird hochgeladen); wer ihn öffnet, sieht die Szene im Ausgangszustand. Sehr große Szenen passen nicht in einen Link – dann als Datei speichern.
- **Einbetten:** Das iframe-Snippet zeigt die Szene schlank (nur Feld, wahlweise Zeitsteuerung und Messwerte) – z. B. in Moodle oder auf einer Webseite.
- **Export:** Bild (PNG mit Legende), Video (WebM, läuft mit der Simulation mit), Sensoren (CSV), Temperaturfeld (CSV oder VTK für ParaView). Isothermen, Pfeile und Tracer sind nicht im Bild/Video.

## KI-Assistent über MCP (seit Task_19)

- Claude oder ein anderer MCP-Client kann Heat2D bedienen: Szenen bauen, rechnen, Messwerte und Bilder lesen. Einrichtung: [`mcp.md`](mcp.md). Der Zugriff beginnt erst nach **Datei → KI-Verbindung (MCP) → „Verbinden und erlauben“** und endet mit „Trennen“; die Statusleiste zeigt „MCP“, solange er besteht.

## Wie belastbar sind die Zahlen?

- Alle Rechnungen in SI-Einheiten; Leistungen und Energien **je Meter Tiefe** (2D-Schnitt), Anzeige in W über die eingestellte Tiefe.
- Der Löser ist gegen analytische Lösungen, einen unabhängigen f64-Referenzlöser und die Normfälle **ISO 10211 Fall 1 und 2** geprüft (größte Abweichung 0,048 K bzw. 0,039 K, Toleranz ±0,1 K).
- CPU- und GPU-Modus liefern bei gleicher Auflösung dieselben Sensorwerte (Abweichung ≤ 0,0001 % beim Zeitverlauf, ≤ 0,06 % stationär).
- Die Ampel warnt, wenn Bilanzfehler, Zeitschritt oder zu grobe Auflösung das Ergebnis verfälschen können – dann „Genau“ wählen oder die Auflösung erhöhen.

## Grenzen des MVP

- Im Leitungs-Zeitraffer transportiert die (eingefrorene) Strömung keine Wärme.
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
