# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [Semantic Versioning](https://semver.org/lang/de/).

## [Unveröffentlicht]

### Neu

- **Messer (K):** Eine Linie quer über Körper ziehen schneidet sie in getrennte Körper (Umschalt rastet auf 15°, mit Auswahl nur die ausgewählten); danach ein Teil anklicken und mit Entf löschen – etwa um das Heck eines aus einem 3D-Modell geschnittenen Autos abzutrennen. Eine Undo-Stufe; Kommando `shape.cut`.
- **3D-Modell schneiden:** STL (binär/ASCII) oder OBJ laden, Schnittebene auf der X-, Y- oder Z-Achse wählen und mit Vorschau verschieben (Regler oder Schnittlinie in der Seitenansicht ziehen); die Schnittfläche wird über die Import-Übernahme zu rechnenden Körpern für Strömungs- und Wärmesimulation.
- **Beispiel „Auto im Windkanal“:** 30 cm langes Modellauto mit warmem Motor, Scheiben und Rädern in einem Windkanal (Anströmung 5 cm/s); Nachlauf mit Wirbeln trägt die Motorwärme fort.

### Geändert

- **Hinweis „Zeichne den ersten Körper“ schließbar:** Die Karte in einer leeren Szene hat jetzt ein X; geschlossen bleibt sie für die Sitzung weg.
- **3D-Modell schneiden schneller:** Große Netze (getestet mit ~70 000 Dreiecken, 3,5 MB STL) öffnen in unter einer Sekunde statt rund einer Minute, das Verschieben der Schnittebene läuft flüssig; die Silhouette wird einmal gerastert und zwischengespeichert statt bei jedem Bild als Pfad gezeichnet.
- **Beispiele nur noch in der Galerie:** Die Einträge „Beispiel öffnen“, „Beispiel: Kanal mit Hindernis“ und „Beispiel: Haus in der Sonne …“ sind aus dem Datei-Menü entfallen; „Haus in der Sonne mit geregelter Heizung“ steht jetzt in der Galerie (Badge „grobes Gitter“). Der Menüeintrag heißt „Beispiele und Galerie …“, die leere Szene bietet „Beispiele …“.

## [1.2.0] – 2026-12-04

### Neu

- **SVG als Körper:** Flächen einer SVG-Datei werden zu Pfadformen – je Füllfarbe eine Gruppe mit eigenem Material, Rolle und Temperatur, Löcher nach der Füllregel, Kurven und Bögen exakt; Maßstab einpassen, wahre Größe oder Bezugsmaß; Vorschau mit Kennzahlen und Warnungen, ein Undo. Einstiege: Einfügen → Formen aus SVG, Datei → SVG als Körper importieren, Ziehen einer `.svg` aufs Feld (Rückfrage Bild/Körper), Inspector eines SVG-Bilds → In Körper umwandeln. Eigener, abhängigkeitsfreier und abgesicherter SVG-Leser; Kommandos `shape.importSvg` (mit `dryRun`) und `shape.importOutlines`.
- **Bild nachzeichnen (Konturerkennung):** Umrisse eines PNG/JPEG – etwa die Seitenansicht eines Autos – werden zu rechnenden Körpern mit Löchern und mehreren Teilen; Schwelle automatisch (Otsu) oder per Regler, Invertieren, Kanal Helligkeit/Transparenz/Farbabstand, Glättung, Detailgrad, Mindestfläche; Vorschau über dem Bild, Übernahme an der Stelle des Bilds über den Import-Dialog (ein Undo), Bild optional ausblenden. Einstiege: Einfügen/Datei → Bild nachzeichnen, Inspector eines Bilds → Umrisse erkennen. Eigene Umsetzung ohne neue Abhängigkeit; Kommando `image.trace` (mit `dryRun`).
- **Fotos nachzeichnen:** Pinsel – den Umriss grob nachmalen, die Kante im Strich wird erkannt (Wasserscheide auf den Bildkanten, Farbmodell für die Teilpixel-Lage; ein Strich innen herum ergibt ein Loch); Nachfahren mit Ankern, deren Weg an Kanten schnappt (Live-Wire), Anker nachträglich ziehbar; Klick-Auswahl einzelner Teile und Löcher, Teileliste, Rahmen, Zoom in der Vorschau, Rückgängig im Dialog, Knotenziel, Boden waagerecht. `image.trace` mit `mode` (`threshold`, `object`, `brush`, `path`) und Auswahlparametern.

## [1.1.0] – 2026-12-04

### Neu

- **Verlauf Stufe 2:** Zurückspulen trifft jetzt jedes gerechnete Bild exakt, nicht nur die gesicherten Zeitpunkte (Neuberechnung ab dem nächsten Schlüssel; im GPU-Modus für reine Wärmeleitung). Bearbeitungen leeren den Verlauf nicht mehr: Spulen vor eine Bearbeitung zeigt die damalige Szene und rechnet mit ihr weiter (rückgängig machbar). Vorschaubild beim Überfahren der Zeitleiste, Marken für Szenenstände, **Video aus dem Verlauf** im Teilen-Dialog.
- **Lektionen, Ansicht per API und Kleinigkeiten:** Lektionen (Galerie-Reiter „Lektionen“, Adresse `?lesson=<id>&step=<n>`, auch eingebettet) führen mit Erklärtext und Weiter/Zurück durch Beispielszenen; Kommandos `view.get`/`view.set` (Feld, Farbskala, Bereich, Isothermen, Overlays, Temperatureinheit); **Alles verschieben/skalieren** (Menü Bearbeiten, Kommando `scene.transformAll`, ein Undo); Farbskala **Graustufen** (gleichabständig in L*); Anzeigeeinheit **°F**.
- **Berichte** (Datei → Bericht erstellen …): Szene, Materialien mit Quellen, Ergebnisbild, Sensoren mit Mittel/Min/Max und Graph, Energiebilanz, Genauigkeitsampel, Annahmen; als PDF, HTML oder Markdown-ZIP, DE/EN, A4/Letter, offline; Kommando `report.create` für Skripte und KI.
- **Ausströmrichtung der Ventilatoren:** Pfeile im Feld, Austrittsfläche im Inspector (Kante oder Winkel) oder per Klick im Feld wählbar (auch Alt-Klick), „Umkehren“; Szenenfeld `role.outlet` (optional, kein Versionssprung).
- **Behälter mit Füllung:** Jede Form (außer Ventilatoren) kann ein Behälter sein – Wanddicke, Füllung mit Füllstand, Leerraum, Rechtecke oben offen, „Auflösen“ in Einzelformen; Galeriebeispiel „Messingtopf mit Wasser“; API `shape.setContainer`, `shape.dissolveContainer`, `container` in `shape.add`.
- **Schwerkraft einstellbar:** Erde, Mond, Mars, 0 g oder eigener Betrag; Richtung als Winkel oder radial zu einem Zentrum (Szenen-Tab, Abschnitt Strömung), Pfeil im Feld; Szenenfeld `gravity` (optional, kein Versionssprung), Kommando `scene.setGravity`. Ra nutzt |g| und die Ausdehnung in Schwerkraftrichtung.
- **Zusatzansichten:** Feld „Energie“ (ρc_p·(T − T_Anfang) in kJ/m³ bzw. MJ/m³), Wärmestromlinien, Geschwindigkeitspfeile, Lineale, Raster (Fangraster), Sichtfaktorlinien und Sonnenstrahlen mit Schattenkanten (Anzeigeoptionen); Feldleser zeigt e, |u| und |q| unter dem Zeiger; alles auch im PNG- und Video-Export. Im CPU-Modus nur Lineale und Raster.
- **Beschriftungen und Bilder im Feld:** Werkzeug „Text“ (T), Beschriftungen an Körpern mit `{name}`, `{T}` (Mitteltemperatur), `{P}` (Leistung), Bilder aus Datei (PNG/JPEG/SVG) und Clipart vor oder hinter dem Feld (Hintergrundbild zum Vergleich), Graph im Feld; Uhr, Texte und Bilder im PNG- und Video-Export; Szenenfeld `annotations` (optional, kein Versionssprung), Kommandos `label.*` und `image.*`. Eigene Bilder nur in der Datei, nicht im Teilen-Link.
- **Verschatter (Wolken, Bäume):** Objekte, die nur das direkte Sonnenlicht abschwächen (Durchlässigkeit τ), ruhend oder mit gleichförmiger Bewegung und Wiedereintritt am Rand; Einfügen → Wolke/Baum, Abschnitt „Verschatter“ im Szenen-Tab, eigene Grafiken im Feld; Schattenkanten exakt (Streifengrenzen), Bilanzposten „verschattet“; Szenenfeld `sunShades` (optional, kein Versionssprung); Kommandos `shade.add`, `shade.update`, `shade.remove`.
- **Spiegel, Heliostaten und Photovoltaik:** Materialfeld `solarSpecular` (spiegelnder Anteil der Sonnenreflexion; Reflexionsgesetz mit bis zu 64 Mehrfachreflexionen, Bilanz exakt), Formfelder `heliostat` (Zielpunkt; spiegelnde Normale = Winkelhalbierende von Sonne und Ziel, optisch nachgeführt) und `photovoltaic` (Wirkungsgrad η: η·absorbiert wird als elektrische Leistung entnommen); Inspector-Abschnitt „Sonne“, Spiegelebene und Ziel im Feld, „PV … W/m“ in der Statuszeile; Kommando `shape.setSolar`, `sim.status` mit `sun.electric`.
- **Partikel mit Wärme und Rückwirkung:** Schalter „Wärme“ je Partikel (Temperatur, Wärmekapazität; Wärmeübergang nach Ranz-Marshall), Thermophorese nach Talbot et al. (1980) mit Leitfähigkeit des Partikels, Schalter „Rückwirkung“ (`particleCoupling`): Wärme, Stoßwärme ½m(1−e²)v_n² und Widerstandskraft gehen erhaltend ins Temperaturfeld bzw. die Strömung (GPU und CPU), eigene Bilanzposten „Partikel“ und „mechanische Arbeit“; Kommando `particle.setCoupling`, `particles.read` mit Temperatur und Energiestand.
- **Partikel:** Kugeln mit Durchmesser und Dichte fallen, steigen oder treiben unter Schwerkraft, Auftrieb und Widerstand (Stokes/Schiller-Naumann) im Fluid der Szene, prallen an Körpern (Stoßzahl `restitution` je Material) und aneinander ab; **Partikelquellen** mit Rate; vorgegebene Linear- oder Kreisbewegung, Thermometer und Anemometer können an Partikeln hängen. Einfügen → Partikel/Partikelquelle, Bearbeitung im Szenen-Tab; Szenenfelder `particles`, `particleFeeders`, `particleCollisions` (optional, kein Versionssprung); Kommandos `particle.*`, `feeder.*`, `sensor.attach`, `particles.read`.
- **Wärmestromsensor für alle Übertragungsarten:** Der Sensor misst Leitung + Enthalpiestrom der Strömung ρc_p·u·(T − T_ref) + Strahlung (Nettoaustausch der Flächenstücke über die Linie); die Anteile stehen in der Sensorliste, in `sensors.read` (`parts`), im Verlauf und in der CSV. Ein geschlossener Linienzug schließt die Zellbilanz.
- **Verlust in die Tiefe und Randprofile:** Dünne Bauteile geben über Vorder- und Rückseite Wärme ab (Szenenfeld `depthLoss`, h je Seite und T∞; Quelle 2h(T − T∞)/Tiefe, voll implizit, eigener Bilanzposten, Biot-Hinweis), feste Randtemperaturen mit Profil entlang der Seite (`profile`); Kommandos `scene.setDepthLoss`, `scene.setBoundary` mit `profile`.
- **Wärmetropfer und veränderliche Quellen:** Werkzeug „Wärme“ (W) heizt bzw. kühlt (Umschalt) bei laufender Simulation unter dem Zeiger, eigener Bilanzposten, Kommando `sim.heatBrush`; Wärmequellen als Thermistor (PTC/NTC, Felder `role.thermistor`), Zeitprofile für Wärmequellen und feste Temperaturen (`role.schedule`, optional, kein Versionssprung).
- Pfadformen (Spline, Freihand, Knoten bearbeiten), Vereinigen/Abziehen/Schnitt; Drehen mit Griff und Drehpunkt, Sperren.
- Materialfarben und -muster; Verlaufspuffer zum Zurückspulen; Warnung, wenn im Leitungs-Zeitraffer die Konvektion fehlt.

### Geändert

- Mit Strömung **ruhen fremde Fluide** (nur Leitung); welches Fluid strömt, wählt das neue Feld `flow.fluid` (Standard: Hintergrund bzw. erstes Fluid). Szenen ohne Strömung rechnen unverändert.
- Ventilatoren auf Ellipsen, Polygonen und Pfadformen wirken jetzt in ihrer **echten Form** statt im umschreibenden Rechteck (Ellipse: etwa 78,5 % der bisherigen Fläche, Löcher ausgenommen). Rechteck-Ventilatoren ohne Austrittsfläche rechnen unverändert.

## [1.0.0] – 2026-12-03

Erste Version. Heat2D simuliert Wärmeübertragung in 2D-Schnitten auf der GPU und belegt seine Zahlen mit Benchmarks.

### Physik und Numerik

- **Wärmeleitung** auf der GPU (WebGPU/WGSL) mit expliziten und RKL2-Superschritten, impliziten Schritten und „Stationär lösen“ (Mehrgitter-PCG); f64-Referenzlöser als Testorakel und CPU-Modus.
- **Strömung** (inkompressible Projektion auf versetztem Gitter mit Flächenanteilen) und **Konvektion** (Boussinesq-Auftrieb, konjugierte Wärmeübertragung, Ventilatoren, Kennzahlen Ra/Re/Pr/Nu).
- **Wärmestrahlung** grau-diffus zwischen Oberflächen (Sichtfaktoren per Strahlen, Radiosität auf der GPU).
- **Sonne** (Stand aus Ort und Zeit oder Winkel, Schatten, Glas, Tagesgang) und **Thermostate** (Zweipunkt, PI).
- Energiebilanz und Genauigkeitsampel in jeder Szene.

### Bedienung

- Editor für Rechtecke, Ellipsen und Polygone mit Live-Rasterung während der Simulation; Maus, Stift, Touch, Tastatur; vier Layouts bis Tablet hoch.
- Materialbibliothek mit 69 Stoffen und Quelle je Wert; Szenentiefe, Ränder je Seite, Anzeigeeinheiten.
- Sensoren (Thermometer, Wärmestrom, Bereichsmittel, Anemometer), Live-Graph, CSV-Export.
- Farbskalen, Isothermen, Wärmestrompfeile, Tracer, Stromlinien, Zeitraffer bis ×1000.
- Kommando-API mit Skriptkonsole (JavaScript-Sandbox, Aufgaben in simulierter Zeit).
- KI-Verbindung über MCP (Claude Desktop/Code) nach Zustimmung in der App.
- Teilen per Link (Szene im URL-Fragment), iframe-Einbettung, Export als PNG, Video, CSV und VTK.
- Galerie mit 12 Beispielen und Validierungsgalerie mit 12 Benchmarks (ISO 10211, de Vahl Davis, Rayleigh-Bénard, Hohlraum, DFG-Zylinder, Sichtfaktoren).

### Auslieferung

- Installierbare Web-App (PWA, offline nach dem ersten Besuch) auf GitHub Pages.
- Windows-Desktop-App (Tauri 2, WebView2) mit Installer (NSIS/MSI, unsigniert).
- Oberfläche und Kurzanleitung auf Deutsch und Englisch.
