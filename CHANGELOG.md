# Changelog

Format nach [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), Versionen nach [Semantic Versioning](https://semver.org/lang/de/).

## [Unveröffentlicht]

## [1.10.0] – 2026-12-22

### Hinzugefügt

- **Anleitungen für KI-Modelle (MCP):** Neues Werkzeug `guide_read` liefert Arbeitsablauf, Entscheidungsregeln und Fallstricke – Übersicht, ganze Anleitung oder einzelner Abschnitt. Fünf Anleitungen: Aufgabe simulieren, Strömung/Strahlung/Sonne/Feuchte, Formen, Varianten/Optimierung/Berichte und ein Nachschlageteil. Die Server-Anweisungen und `heat2d_status` weisen darauf hin; lesbar auch ohne verbundene App.

### Behoben

- **Falsche Sensorwerte direkt nach „Stationär lösen“:** Kommandos, Skripte, MCP und der stationäre Variantenlauf konnten noch die Lesung des vorherigen Felds liefern (z. B. Wärmestrom 0 statt 16 W/m) und im Variantenergebnis festhalten. Früher gerechnete stationäre Varianten bitte neu rechnen.
- **„Stationär lösen“ im CPU-Modus mit Strahlung, Sonne oder Thermostat:** wird jetzt wie auf der GPU abgelehnt. Bisher meldeten Kommandos und Variantenlauf Erfolg mit unphysikalischem Feld. Auch der Wärmetropfer hinterlässt keine Restquelle mehr im stationären Feld.

## [1.9.0] – 2026-12-18

### Hinzugefügt

- **Feste Farbskala je Anzeigegröße:** Klick auf die Legende öffnet ein Popover mit Automatisch/Fest, Min/Max in der Anzeigeeinheit, „Aktuellen Bereich übernehmen“ und „Zurücksetzen“ – für Temperatur, Energie, Geschwindigkeit, Wirbelstärke, Markierung und die Feuchte-Ansichten getrennt. Die Skalen werden in der Szene gespeichert (neues optionales Feld `scene.colorScales`, ohne Versionssprung; Teilen-Link, Projektvarianten, Undo) und ändern weder Rechnung noch Ergebnis-Status. API: `view.set` mit `range` für die angezeigte Größe oder `scales` für mehrere, `view.get` meldet `scales`.
- **Feste Skalen in Projekten:** Neue Varianten (Kopie, leer, 3D-Schnitte) übernehmen die festen Farbskalen ihrer Vorlage; „Auf alle Varianten übertragen“ im Skalen-Popover kopiert sie in alle übrigen Varianten (je Variante ein Rückgängig-Schritt; API `case.applyColorScales`).
- **Vergleich je Größe:** Ergebnisse von Varianten speichern mit WebGPU zusätzlich reduzierte Felder von Energie, Geschwindigkeit, Wirbelstärke, Markierung und Feuchte (optionales Feld `result.fields`, im Budget von 512 KiB, ältere Ergebnisse bleiben gültig). Die Vergleichsansicht wählt die Größe der Feldbilder und des Differenzfelds und nutzt die feste Skala der Varianten (bei unterschiedlichen die der Bezugsvariante, mit Hinweis), sonst den gemeinsamen automatischen Bereich; die Legende zeigt „fest“ bzw. „auto“ und die Einheit.
- **Variantenbericht mit Bildvergleich:** Neuer Abschnitt „Bildvergleich“ im Vergleichsbericht – je gewählter Größe die Feldbilder aller Varianten nebeneinander mit gemeinsamer bzw. fester Skala und Farbskala-Legende (Einheit, Grenzen, fest/auto), Hinweis statt Bild bei fehlendem Feld; Differenzfelder für die gewählten Größen. Im Berichtsdialog (Vergleich) lassen sich Größen, Sensoren und Kennwert-Gruppen wählen; die Auswahl wird im Projekt gespeichert (optionales Feld `compare.choice`) und gilt auch in der Vergleichsansicht (Kennwerte und Sensoren für Tabelle und Kurven). API: `report.compare { fields, sensors, groups }`, `case.compare { groups, sensors }`, `case.setCompare { choice }`.

### Geändert

- Die Feldbilder des Vergleichsberichts nutzen dieselbe Skala wie die Vergleichsansicht (feste Skala der Varianten, sonst gemeinsamer Bereich).
- Klick auf „auto/fest“ in der Legende friert den Bereich nicht mehr sofort ein, sondern öffnet das Skalen-Popover. Die bisher im Browser gespeicherte feste Temperaturskala (`heat2d.view`, `rangeMode: "fixed"`) wird verworfen.
- **KI-Verbindung (MCP):** Ist nichts verbunden, zeigt der Dialog einen kopierfertigen Prompt, mit dem Claude (oder ein anderer Assistent) den MCP-Server per `npx -y heat2d-mcp` einrichtet und Heat2D koppelt; verbunden zeigt er nur noch „Verbunden“ und „Trennen“.

### Behoben

- Die Vorschau des Vergleichsberichts brach ab, wenn eine Variante Szenenwerte (z. B. Materialien) gegenüber ihrer Vorlage geändert hatte.
- Vergleichsansicht: Achsbeschriftungen der Sensorkurven sind gerundet (drei signifikante Stellen, so dass sich Anfang und Ende unterscheiden) statt z. B. „0,128455892205238“.

## [1.8.0] – 2026-12-18

### Hinzugefügt

- **Pfad-Werkzeug mit Linie, Spline und Bogen:** Gerade Strecken, Splines und Kreisbögen lassen sich in einem Zug mischen (L, S, Tab bzw. A für einen Drei-Punkt- oder tangentialen Bogen mit Radius-Anzeige). Der Übergang ist standardmäßig ein Knick, mit Umschalt glatt; der Umriss lässt sich am Startpunkt schließen.
- **Ecken abrunden:** Verrundung oder Fase mit Radius für gewählte oder alle Ecken einer Form (`shape.fillet`).
- **Offene Linien als Wand:** Ein Linienzug wird mit Umschalt+Enter zur Wand mit Dicke, Ausrichtung (links, Mitte, rechts) und Enden (stumpf, rund).
- **Über Bildvorlagen nachzeichnen:** Bilder lassen sich sperren, halb durchsichtig zeigen und über eine bekannte Länge maßstäblich setzen (`image.scale`); Klicks über einem gesperrten Bild wählen es nie aus.
- **Kantenfang (M):** Beim Nachzeichnen rasten Punkte an Bildkanten ein und Linien folgen der Kante (Alt = ohne Fang). Gesetzte Punkte lassen sich verschieben, einfügen (Strg+Klick) und löschen (Entf); nach dem Schließen bleibt der Umriss als Entwurf korrigierbar, bis Enter übernimmt.
- **KI-Kontur mit einem Klick:** Im Dialog „Bild nachzeichnen“ erkennt das Modell EdgeTAM (Apache-2.0, ≈ 21 MB, lädt erst nach Zustimmung und läuft lokal im Browser) ein Objekt per Klick; der Rand wird auf die Bildkante verfeinert, Räder werden als Kreise erkannt (`image.trace mode:"ai"`).
- **Konturen glätten:** Regler „Glätte“ im Nachzeichnen-Dialog und „Kontur glätten“ im Inspector machen aus Pixel-Zickzack echte Geraden und ruhige Kurven mit wenigen Knoten (`shape.smooth`, `image.trace smooth:true`).
- **Beispiel „Kombi gegen Kleinbus im Windkanal“:** Projekt mit zwei Varianten im Maßstab 1:20 zeigt den größeren Nachlauf hinter dem steilen Heck.
- **KI-Verbindung ohne Installation:** Der MCP-Server läuft als npm-Paket (`npx -y heat2d-mcp`) und öffnet Heat2D selbst im Browser – standardmäßig die vom Server mitgebrachte App, wahlweise die veröffentlichte Web-App. Neue Werkzeuge `heat2d_status`, `heat2d_open`, `heat2d_wait`; die App fragt „KI-Assistent möchte Heat2D steuern“ (Erlauben, Immer erlauben, Ablehnen) und verbindet sich über einen 10 Minuten gültigen Kopplungslink.

### Geändert

- Galerie: bis zu 25 Beispiele; Projekt-Beispiele in „Varianten und Optimierung“ dürfen Strömung und WebGPU nutzen.
- `npm run licenses` formatiert `THIRD_PARTY_LICENSES.md` danach mit Biome.

## [1.7.0] – 2026-12-17

### Geändert

- **Schnellerer Drucklöser ab 1024²:** Der Mehrgitter-Löser liest weniger Daten je Zelle (vorbereitete Diagonale, gefaltete Summen und Mittelwertabzug). V-Zyklus und CG-Iteration sind bei 1024² und 2048² etwa 20 % schneller, Strömung 1024² ≈ 248 → 278 Teilschritte/s, 512² ≈ 796 → 895. Die Ergebnisse sind bitgleich zu vorher.
- **CPU-Modus ohne WebGPU deutlich schneller:** Der Leitungskern rechnet Innenzellen ohne Randverzweigung und legt keine Arbeitsfelder mehr je Schritt an (RKL2-Schritt 256² ≈ 12,5 → 5,1 ms, bitgleich); der nächste Rechenauftrag geht vor dem Zeichnen an den Worker. 256² läuft jetzt mit 60 statt 30 Bildern/s.

## [1.6.0] – 2026-12-17

### Geändert

- **Deutlich schnellere Strömung:** Der Drucklöser kommt mit weniger als halb so vielen GPU-Aufträgen aus (512²: ≈ 340 → ≈ 560 Teilschritte/s), und die App rechnet unabhängig vom Bildtakt weiter – in „Kanal mit Hindernis“ läuft die simulierte Zeit etwa 3,7-mal so schnell bei weiter 60 Bildern/s. Die Ergebnisse sind bitgleich zu vorher.
- **Schnellerer Start:** GPU-Pipelines werden asynchron vorgebaut, Dialoge und seltene Teile nachgeladen. Das erste Feldbild erscheint etwa doppelt so schnell, die erste Strömung nach einem Galerie-Klick nach rund 0,3 statt 1,5 s; der Hänger kurz nach dem Start ist weg.
- **Entlasteter Hauptthread:** Viele Partikel (ab 101) werden auf einem Canvas gezeichnet, schwere Statistik höchstens 15-mal je Sekunde aktualisiert; angehalten rechnet die Darstellung nicht mehr mit. 5000 Partikel laufen bei 512² mit 60 Bildern/s.
- **Desktop:** Hinweis, wenn auf einem Rechner mit zwei Grafikkarten die integrierte GPU aktiv ist.
- `sim.status` meldet die GPU-Zeit je Rechenpaket (`gpuMs`).

### Behoben

- Partikel fehlten im PNG- und Video-Export.
- Nach Reset oder Zurückspulen konnten verspätete Uhr-Lesungen Regler und Anzeige verfälschen.

## [1.5.1] – 2026-12-16

### Neu

- **Eigene Zuluft je Seite:** An Einlass und Auslass lassen sich Temperatur und relative Feuchte der einströmenden Luft einstellen (Szenen-Tab „Eigene Zuluft“, `flow.boundary.<Seite>.temperature`/`humidity`), z. B. Lüftung mit 18 °C/40 % oder zwei Fassaden mit verschiedenem Außenklima. Energie- und Wasserbilanz sowie Wärmestromsensoren rechnen mit dem Wert der jeweiligen Seite.

### Behoben

- Eine Änderung an einem Strömungsrand im Szenen-Tab schaltete die Luftfeuchte (und eine eigene Fluidwahl bzw. Markierungs-Diffusivität) ab.

## [1.5.0] – 2026-12-16

### Neu

- **Luftmassen:** eigene Bereiche aus dem strömenden Fluid mit eigener Anfangstemperatur (Werkzeug „Luftmasse“, `shape.addAirMass`), z. B. warme Raumluft neben kalter Außenluft; neuer Sensor **Volumenstrom** durch eine Linie. Geprüft am Lock-Exchange-Benchmark (Frontgeschwindigkeit auf 2 %, auch in der Validierungsgalerie).
- **Markierung (Tracer):** Eine Luftmasse kann markiert werden; die Ansicht „Markierung“ und der Sensor „Markierungsmittel“ zeigen, wie viel der ursprünglichen Luft noch da ist – das robuste Maß für den Luftaustausch.
- **Luftfeuchte:** Umgebungsfeuchte im Szenen-Tab und eigene Anfangsfeuchte je Luftmasse; die Feuchte strömt mit, diffundiert und trägt zum Auftrieb bei (feuchte Luft ist leichter). Ansichten relative Feuchte, Wasserbeladung (g/kg) und Taupunkt, weiß markiert übersättigte Luft, magenta Tauwasser-Risiko an kalten Oberflächen. Neuer Sensor **Hygrometer** (rel. Feuchte, Wasserbeladung oder Taupunkt), **Wasserbilanz** im Messbereich, Feuchte im Bericht und in der API. Kondensation wird nicht gerechnet.
- **Galerie-Beispiel „Stoßlüften im Winter“:** Raum 21 °C/50 %, außen 2 °C/80 %, Fenster offen – Kaltluft fällt von der Brüstung, der Anteil Außenluft steigt in 20 s auf etwa 45 %, die Mischluft bleibt unter 80 % rel. Feuchte.

### Geändert

- **Sensor-IDs** sind jetzt eindeutig gegen alle Objekte der Szene (auch Partikelquellen und Verschatter).

### Bekannte Grenzen

- Feuchte und Markierung nur mit WebGPU; einströmende Luft trägt die Umgebungswerte (Einlasswerte je Seite folgen).

## [1.4.1] – 2026-12-11

### Behoben

- **„Stationär lösen“ und implizite Schritte im CPU-Modus/kopflos bei Metall in Luft auf feinem Gitter:** Im Modus „Interaktiv“ hielt der f64-Löser schon vor der ersten Iteration an und lieferte ein gleichförmiges Feld (Kühlkörper-Varianten 306,214 K statt Chip 354,908 K, Leiterplatte mit Chip 314,329 K statt 366,598 K); implizite Zeitschritte (Leitungs-Zeitraffer) lagen dort je Schritt bis 19 K daneben. Ursache: Das Abbruchmaß (normweiser Rückwärtsfehler) wurde durch den großen konstanten Anteil der Temperaturänderung klein, obwohl die Lösung falsch war. Zusätzlich gilt jetzt der strukturierte Rückwärtsfehler (relative Störung der Leitwerte statt der Matrixeinträge), der einen konstanten Anteil nicht mitzählt. Ergebnisse jetzt auf ≤ 10⁻⁵ der Temperaturspanne wie die strenge Referenz; das Beispiel „Kühlkörper-Varianten“ rechnet wieder im Modus „Interaktiv“. Fälle, die schon richtig waren (ISO 10211 Fall 1/2), rechnen unverändert; die GPU war nicht betroffen.

## [1.4.0] – 2026-12-11

### Neu

- **Galerie-Beispiele für Varianten, Vergleich, Optimierer und Objektfang:** neue Kategorie „Varianten und Optimierung“ mit vier eigenen Beispielen – „Dämmung vergleichen (3 Varianten)“ (Ziegelwand ohne, mit 6 cm und 16 cm EPS; Wärmestrom stimmt auf 0,1 % mit der Schichtwand-Formel), „Kühlkörper-Varianten“ (4 dicke, 8 dünne, 8 längere Rippen; Änderungsliste und Differenzfeld), „Optimierer: Dämmkern für einen Soll-Wärmestrom“ (Stellgröße, Grenzen und Zielgröße im Erklärtext, Soll ≈ 131 mm) und „Bündig gebaut: Wand mit Stütze“ (Körper Kante an Kante, Variante mit gedämmter Stütze, Zurücksetzen). Projektbeispiele tragen das Badge „3 Varianten“ und öffnen wie Datei → Öffnen mit der Variantenleiste; gespeicherte Ergebnisse enthalten sie nicht – „Alle rechnen“ ist der erste Klick.

### Geändert

- **Spline-Werkzeug (B) wie der Passpunkt-Spline in Fusion 360:** Jeder Klick setzt einen Passpunkt, die Kurve läuft glatt durch alle Punkte, und die Vorschau zeigt die ganze Kurve bis zum Mauszeiger (auf dem Startpunkt geschlossen). Umschalt+Klick setzt einen Eckpunkt (zwei nacheinander ergeben eine gerade Kante), Ziehen beim Setzen gibt die Tangente vor; Klick auf den Startpunkt, Enter oder Doppelklick schließt glatt (ab drei Punkten), Rücktaste nimmt den letzten Punkt zurück, Esc bricht ab; ein Hinweis im Feld nennt die Bedienung. **Bisher** setzte ein Klick eine Ecke und nur Ziehen einen glatten Knoten – wer nur klickte, bekam ein eckiges Polygon. In der Knotenbearbeitung zeigt ein gewählter Passpunkt seinen Tangentengriff; Verschieben, Einfügen und Löschen halten die Kurve glatt, selbst gezogene Tangenten bleiben erhalten; neu „Knoten glatt ↔ Ecke“ im Inspector. Kurven reproduzieren Kreise (vier Punkte: Radiusfehler 0,03 %) und Geraden exakt. Das Dateiformat ist unverändert.

## [1.3.0] – 2026-12-11

### Neu

- **Optimieren und Parameterstudie:** „Datei → Optimieren …“ bzw. „Optimieren“ in der Variantenleiste variiert bis zu 6 Stellgrößen der aktiven Variante (Lage, Größe, Drehung, Leistung, Temperatur, Wanddicke, Füllstand, Material eines Körpers; Randwerte; Materialwerte) und sucht das Optimum einer Zielgröße aus der Vergleichstabelle (kleinst, größt, Sollwert; Nebenbedingungen ≤/≥) – lokal und ableitungsfrei (Brent bzw. Mustersuche mit Ersatzmodell, Material als Auswahlliste, ohne neue Abhängigkeit) oder als Parameterstudie auf dem vollen Raster. Verlaufsgraph, Tabelle, Antwortkurve/-karte, Abbrechen; „Übernehmen“ legt die besten Punkte als Varianten mit Ergebnis an. Der Vergleichsbericht erhält den Abschnitt „Optimierung“ (Aufgabe, Stellgrößen, Konvergenzgraph, beste Auswertungen, Grenzen). Geprüft gegen analytische Orakel am f64-Referenzlöser (Dämmdicke für einen Soll-Wärmestrom, Lage einer Wärmequelle in 1D und im Rechteck, Quellenlage mit Nebenbedingung). Kommandos `optimize.run`, `optimize.status`, `optimize.cancel`, `optimize.adopt` (auch über MCP).
- **Vergleichsbericht über mehrere Varianten:** „Bericht erstellen“ schaltet ab zwei Varianten zwischen „Diese Variante“ und „Vergleich“ um (auch „Als Bericht exportieren“ in der Vergleichsansicht). Varianten, Bezugsvariante und Zielgröße mit Richtung wählen; der Bericht enthält Rangfolge, Vergleichstabelle mit Δ zum Bezug und markiertem besten Wert, je Variante Notiz, Herkunft, Änderungen, Feldbild mit gemeinsamer Farbskala, Kennwerte, Bilanz und Ampel, Differenzfelder, Sensorkurven aller Varianten, Annahmen und als Anhang Projektdatei und Vergleichs-CSV – als PDF, HTML oder Markdown, DE/EN, A4/Letter, „Nur Übersicht“ oder vollständig. Veraltete und fehlende Ergebnisse sind markiert, „Fehlende jetzt rechnen“ holt sie nach. Kommando `report.compare` (auch über MCP).
- **Mehrere Schnitte eines 3D-Modells als Varianten:** Im Dialog „3D-Modell schneiden“ eine Liste „Schnitte“ füllen (Ebene hinzufügen oder Serie mit Anzahl, von/bis und Rändern); je Schnitt entsteht eine Variante „Z = 120 mm“ mit gleichem Maßstab und gleicher Lage je Achse – direkt rechen- und vergleichbar. „Rückgängig“ nimmt die ganze Serie zurück; „Schnitt neu legen …“ verschiebt die Ebene einer Schnitt-Variante und ersetzt nur ihre Schnittkörper (ein Undo-Schritt). Das Modell kann bis 8 MiB in die Projektdatei eingebettet werden ([Format](docs/project-format.md)).
- **Varianten (Fälle) in einem Projekt:** „Datei → Variante anlegen“ kopiert die Szene als Variante B (Formen behalten ihre IDs); ab zwei Varianten zeigt eine Leiste unter der Ansicht die Reiter A, B, C … mit „von A“, Duplizieren, Neu (leer), Umbenennen (Doppelklick/F2), Notiz, Export als Szene, Löschen mit Rückfrage und Umsortieren per Ziehen oder Alt+Pfeil. Jede Variante hat ihren eigenen Rückgängig-Verlauf, ein Wechsel startet die Simulation bei t = 0. Mit mehreren Varianten speichert die App eine Projektdatei (`.heat2d-project.json`, [Format](docs/project-format.md)), Öffnen erkennt Projekt- und Szenendateien; der Teilen-Link enthält die aktive Variante. Kommandos `case.list/add/select/rename/setNote/move/delete`, `project.get/load`.
- **Ursprung überlagern, Änderungsliste, Zurücksetzen:** In einer Variante zählt „Änderungen (n)“ die Unterschiede zur Vorlage; die Liste „Änderungen gegenüber A“ zeigt sie in Anzeigeeinheiten (verschoben Δx/Δy, gedreht, Größe, Material, Rolle, neu, entfernt, Szenenwerte), ein Klick wählt den Körper. „Zurücksetzen“ übernimmt Lage, Drehung und Form (optional Material und Rolle), gelöschte Körper lassen sich wiederherstellen – je ein Undo-Schritt, gesperrte bleiben. Die Vorlage erscheint auf Wunsch als blasse gestrichelte Umrisse („nur geänderte“/„alle“), verschobene Körper rasten dort exakt ein; Vergleich auch mit jeder anderen Variante. Kommandos `case.diff`, `case.revert`.
- **Varianten rechnen und vergleichen:** „Rechnen“ hält je Variante ein Ergebnis fest (Kennwerte, Körper, Sensoren mit Verlauf, Bilanz, Ampel, Feldbild, reduziertes Temperaturfeld), gespeichert in der Projektdatei und über einen Fingerabdruck der Physik als „veraltet“ erkannt. Die Vergleichsansicht rechnet alle Varianten mit gemeinsamen Lauf-Einstellungen (stationär oder Dauer, Fortschritt, Abbruch) und zeigt eine Tabelle mit Δ und Δ % zur Bezugsvariante, besten Wert je Richtung, Sortierung, Status und Ampel je Variante, Feldbilder mit gemeinsamer Skala, das Differenzfeld (divergierende Skala um 0 K) und Sensorkurven; CSV-Export. Kommandos `case.run`, `case.cancel`, `case.results`, `case.compare`, `case.setRunSettings`, `case.setCompare`.
- **Objektfang:** Beim Zeichnen, Verschieben und Skalieren rasten Körper an Ecken, Kanten und Rahmen anderer Körper und am Gebietsrand ein – Kante an Kante liegt bündig an (gleicher Zahlenwert, kein Spalt, keine Überlappung), gleiche Kanten fluchten; blaue Hilfslinien zeigen den Fang. Vorrang vor dem Fangraster, Alt schaltet beides aus, Schalter „Objektfang“ in den Anzeigeoptionen.
- **Zeichenwerkzeuge:** Strg zieht Rechteck/Ellipse aus der Mitte auf, Umschalt rastet Polygon-Segmente auf 15°, beim Verschieben zeigt ein Chip den Versatz Δx/Δy, Pfeiltasten verschieben die ganze Auswahl (gesperrte Körper bleiben), Messer-Endpunkte rasten auf Ecken (Schnitt von Ecke zu Ecke).
- **Messer (K):** Eine Linie quer über Körper ziehen schneidet sie in getrennte Körper (Umschalt rastet auf 15°, mit Auswahl nur die ausgewählten); danach ein Teil anklicken und mit Entf löschen – etwa um das Heck eines aus einem 3D-Modell geschnittenen Autos abzutrennen. Eine Undo-Stufe; Kommando `shape.cut`.
- **3D-Modell schneiden:** STL (binär/ASCII) oder OBJ laden, Schnittebene auf der X-, Y- oder Z-Achse wählen und mit Vorschau verschieben (Regler oder Schnittlinie in der Seitenansicht ziehen); die Schnittfläche wird über die Import-Übernahme zu rechnenden Körpern für Strömungs- und Wärmesimulation.
- **Beispiel „Auto im Windkanal“:** 30 cm langes Modellauto mit warmem Motor, Scheiben und Rädern in einem Windkanal (Anströmung 5 cm/s); Nachlauf mit Wirbeln trägt die Motorwärme fort.

### Geändert

- **Hinweis „Zeichne den ersten Körper“ schließbar:** Die Karte in einer leeren Szene hat jetzt ein X; geschlossen bleibt sie für die Sitzung weg.
- **3D-Modell schneiden schneller:** Große Netze (getestet mit ~70 000 Dreiecken, 3,5 MB STL) öffnen in unter einer Sekunde statt rund einer Minute, das Verschieben der Schnittebene läuft flüssig; die Silhouette wird einmal gerastert und zwischengespeichert statt bei jedem Bild als Pfad gezeichnet.
- **Beispiele nur noch in der Galerie:** Die Einträge „Beispiel öffnen“, „Beispiel: Kanal mit Hindernis“ und „Beispiel: Haus in der Sonne …“ sind aus dem Datei-Menü entfallen; „Haus in der Sonne mit geregelter Heizung“ steht jetzt in der Galerie (Badge „grobes Gitter“). Der Menüeintrag heißt „Beispiele und Galerie …“, die leere Szene bietet „Beispiele …“.

### Behoben

- **Pinch-Zoom über einem Körper:** Setzten beide Finger auf einen vorher nicht ausgewählten Körper, drehte die Geste ihn, statt die Ansicht zu zoomen (der erste Finger hatte ihn gerade erst ausgewählt). Zwei Finger drehen jetzt nur einen Körper, der schon vor der Geste ausgewählt war (seit 1.1.0).
- **CPU-Modus beenden:** Lief beim Beenden noch ein Spul- oder Vorschaubild-Auftrag im Worker, blieb eine unbehandelte Ablehnung „CPU-Worker beendet“ zurück; Spulen, Schritt und Vorschaubild liefern danach jetzt `null`.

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
