# Task_28: Funktionsabgleich mit Energy2D und Folge-Tasks für volle Funktionalität

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_28.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Heat2D soll den **vollen Funktionsumfang von Energy2D** abdecken (bei höherer Genauigkeit). Dieser Task erstellt eine vollständige, belegte **Lückenliste** – was Energy2D kann und Heat2D noch nicht – und zerlegt sie in **umsetzbare Folge-Tasks** in `Roadmap/Tasks/` (nach `Roadmap/AGENTS.md`). Er schreibt selbst keinen Anwendungscode; das Ergebnis sind die Aufarbeitung, die Lückenliste und die neuen Tasks.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_27 archiviert. (Die Lückenliste kann jederzeit erstellt werden; die Folge-Tasks werden hinter die dann letzte Nummer angehängt.)
- **Quellen, die der Nutzer vorgegeben hat:** <https://energy.concord.org/energy2d/papers.html> (Anwendungen in Forschungsarbeiten und die Beispielbilder `showcase3.png` … `showcase8.png` auf dieser Seite). Ergänzend: Startseite <https://energy.concord.org/energy2d/> und Modellsammlung <https://energy.concord.org/energy2d/models.html>, Artikel „Numerical algorithms for simulating three modes of heat transfer“ (Ch. Xie, verlinkt auf der Startseite), Xie 2012, The Physics Teacher 50(4), 237–240.
- **Lizenzgrenze (Root-`AGENTS.md`):** Kein Energy2D-Quelltext und keine Energy2D-Beispieldateien übernehmen. Funktionen werden nur **aus öffentlichen Beschreibungen, Bildern und Veröffentlichungen** abgeleitet und mit eigenen Gleichungen/Quellen neu umgesetzt; Beispielszenen werden selbst gebaut.
- **Bereits geplant (nicht doppelt anlegen):** Task_23 Freiform/Splines/Vereinigen (Energy2D: Blob-/Ring-Werkzeug, konkave Formen), Task_24 Hinweis Leitungs-Zeitraffer, Task_25 Materialfarben/Texturen (Energy2D: Ziegel-, Kies-, Schraffurmuster), Task_26 Zurückspulen, Task_27 Drehen/Sperren (Energy2D: „draggable“), Task_29 Berichte.
- **Nicht-Ziele v1.0 (`docs/project-brief.md`, `Roadmap/README.md`):** u. a. Phasenwechsel, Joule-Wärme, Turbulenzmodelle, `.e2d`-Import. Was davon für „volle Funktionalität“ nötig ist, wird **mit dem Nutzer** entschieden und dann in `docs/project-brief.md` angepasst.

## Lückenliste (bereinigt, Research vom 2026-12-03)

Vollständige, belegte Fassung mit Codebelegen, Bewertung und Zuordnung: [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md). Die vorläufige Tabelle aus der ersten Sichtung ist dadurch ersetzt. Verglichen wurde das **klassische Energy2D**; Ergebnis: **33 Lücken** (25 fehlen, 8 teilweise).

| Bereich | Lücken (Nr. in der Aufarbeitung) |
|---|---|
| Schwerkraft | L01 Betrag/Richtung/aus (fest: `GRAVITY` in `src/sim/ref/convection.ts`, Nutzerwunsch 2026-12-03), L02 radial |
| Partikel | L03 massebehaftete Partikel mit Stößen, L04 Partikelquellen, L05 Rückwirkung auf das Fluid, L06 Stoßwärme, L07 Thermophorese, L08 bewegte Sensorträger |
| Quellen und Verluste | L09 Thermistor (PTC/NTC), L10 Wärmeverlust in die Tiefe, L15 Wärmetropfer (Berühren heizt/kühlt), L16 Randtemperaturprofil, L17 Wärmestromsensor mit Konvektion und Strahlung |
| Optik und Sonne | L11 spiegelnde Reflexion, L12 Heliostaten, L13 Wolken (bewegt), L14 Bäume |
| Ansichten | L18 Energiefeld, L19 Wärmestromlinien, L20 Geschwindigkeitspfeile, L21 Feldableser erweitert, L22 Lineale/Raster, L23 Sichtfaktorlinien, L24 Sonnenstrahlen, L25 Graph im Feld, L26 Graustufen/°F, L27 Uhr im Feld |
| Beschriftung | L28 Textfelder, L29 Beschriftung an Körpern, L30 Bilder/Clipart/Hintergrundbild |
| Bedienung | L31 verknüpfte Simulationen (Lektionen), L32 alles verschieben/skalieren, L33 Ansicht per Skript/API |

Korrekturen gegenüber der ersten Sichtung: „Bewegte Körper“ sind in Energy2D **Partikel** (und Wolken), keine bewegten Festkörper. Infiltration, mehrere Ventilatoren, Thermostat (auch Kühlen), Feldableser für T und Fang am Raster sind in Heat2D **vorhanden**. Die wählbare Auftriebsnäherung wird **bewusst nicht** übernommen (feste Bezugstemperatur aus Task_14). Parameterstudien und Regelung von außen sind über Kommando-API/MCP abgedeckt.

## Vorschlag der Folge-Tasks (Freigabe durch den Nutzer steht aus)

Nummern vorläufig, hinter Task_31. Je Task ein Absatz mit Ziel und Umfang in der Aufarbeitung, Abschnitt 6.

| Vorschlag | Titel | Lücken | Research vorab |
|---|---|---|---|
| A (32) | Schwerkraft einstellbar (Betrag, Richtung, aus, radial) | L01, L02 | ja |
| B (33) | Ansichten ergänzen | L18–L24 | nein |
| C (34) | Beschriftungen und Bilder im Feld | L25, L27–L30 | nein (Designergänzung) |
| D (35) | Wärmetropfer und veränderliche Quellen (Thermistor, Zeitprofil) | L09, L15 | ja (klein) |
| E (36) | Wärmeverlust in die Tiefe und Randprofile | L10, L16 | ja |
| F (37) | Wärmestromsensor für alle Übertragungsarten | L17 | nein |
| G (38) | Partikel I: Bewegung, Stöße, Quellen | L03, L04, L08 | ja |
| H (39) | Partikel II: Kopplung mit Wärme und Fluid | L05–L07 | ja |
| I (40) | Spiegelnde Reflexion und Heliostaten | L11, L12 | ja |
| J (41) | Wolken, Bäume und bewegte Verschattung | L13, L14 | nein |
| K (42) | Lektionen, Ansicht per API, Kleinigkeiten | L26, L31–L33 | nein |

## Umfang

**Gehört dazu:**

- Systematische Sichtung aller vorgegebenen Quellen inkl. der Bilder; jede Energy2D-Funktion mit Beleg (Seite, Bild, Modellname).
- Abgleich mit Heat2D (Code, `docs/user-guide.md`, `docs/api.md`), Status je Funktion: vorhanden / teilweise / fehlt / bewusst nicht (mit Begründung).
- Bewertung je Lücke: Nutzen, Aufwand, Physik-/Numerikrisiko, Abhängigkeiten, ob Research nötig ist.
- Rückfrage beim Nutzer zu Punkten, die Nicht-Ziele berühren, und zur Reihenfolge.
- Anlegen der Folge-Tasks (gebündelt nach Bereichen, je Task ein klares Ziel), Eintrag in `Roadmap/README.md`.

**Gehört nicht dazu:**

- Umsetzung der Funktionen (geschieht in den Folge-Tasks).
- Übernahme von Energy2D-Code, -Dateien oder -Bildern.

## Research vorab

- **Zu klärende Fragen:** Vollständiger Funktionsumfang von Energy2D (Werkzeuge, Objekttypen, Eigenschaften von Körpern, Ansichtsoptionen, Physikoptionen, Steuerung/Skripte), belegt aus öffentlichen Quellen; welche Funktionen Heat2D schon hat; welche Physik neue Theorie braucht (Partikeldynamik, Thermophorese, spiegelnde Optik, bewegte Körper).
- **Vorgegebene Quellen:** siehe „Kontext“; zusätzlich vorhandene Bestandsaufnahme `research_notes/Energy2D Nachfolger Recherche und Plan/energy2d_bestandsaufnahme.md` und `vergleichbare_tools_und_features.md`.
- **Ausgangspunkt – vorhandene Recherche:** Zuerst die Bestandsaufnahme in `research_notes/` und den Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` auswerten; nur Fehlendes neu recherchieren.
- **Freigabe durch den Nutzer vor der Umsetzung:** ja – Lückenliste und Zuschnitt der Folge-Tasks dem Nutzer vorlegen, bevor die Task-Dateien angelegt werden.

**Erledigt am 2026-12-03:** Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md) (Quellen mit Link, Lückenliste L01–L33 mit Codebelegen, Bewertung, Vorschlag der Folge-Tasks, Zuordnungsprüfung). **Freigabe durch den Nutzer steht aus** – vorher werden keine Folge-Tasks angelegt. Kein Energy2D-Quelltext und keine `.e2d`-Datei wurden gelesen; Einträge der Belegstufe [BA] stützen sich auf die vorhandene Bestandsaufnahme.

## Umsetzungsschritte

1. Research abschließen, Lückenliste fertigstellen.
2. Lückenliste und Vorschlag für Folge-Tasks dem Nutzer vorlegen; Entscheidungen (Reihenfolge, Nicht-Ziele) festhalten.
3. Folge-Tasks nach Template anlegen (mit „Research vorab“, wo Physik neu ist), `Roadmap/README.md` (Tabelle, Status) und ggf. `docs/project-brief.md` (Nicht-Ziele) anpassen.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Kein Anwendungscode → keine neuen Tests. Prüfung: Jeder Eintrag der Lückenliste hat einen Beleg (Quelle) und einen Status; jede Lücke mit Status „fehlt“ ist einem Folge-Task oder einer begründeten Ablehnung zugeordnet (Abgleich als Tabelle in der Aufarbeitung).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Aufarbeitung mit vollständiger, belegter Lückenliste liegt vor und ist verlinkt.
- Der Nutzer hat Lückenliste und Zuschnitt der Folge-Tasks freigegeben.
- Folge-Tasks liegen in `Roadmap/Tasks/`, `Roadmap/README.md` ist aktualisiert; geänderte Nicht-Ziele stehen in `docs/project-brief.md`.

## Offene Fragen / Annahmen

Ausführlich in der Aufarbeitung, Abschnitt 7 (F1–F10). Vor dem Anlegen der Folge-Tasks zu entscheiden:

- Offen (F1): Maßstab ist das klassische Energy2D – oder auch Energy2D 2.0 im Browser (Phasenwechsel, Elektrik, Starrkörper …; berührt mehrere Nicht-Ziele, eigener Abgleich nötig)?
- Offen (F2): Bleiben die von Energy2D nur angekündigten Funktionen (Phasenwechsel, chemische Reaktionen, mehrere Fluide) Nicht-Ziele? Vorschlag: ja.
- Offen (F3): Bleibt der `.e2d`-Import Nicht-Ziel? Vorschlag: ja.
- Offen (F4): Partikel nur mit Einweg-Kopplung (Task G) oder auch mit Rückwirkung, Partikelwärme und Thermophorese (Task H)?
- Offen (F5): Spiegelnde Reflexion nur für Sonnenlicht (Vorschlag) oder auch für die Wärmestrahlung zwischen Flächen?
- Offen (F6): Photovoltaik-Variante des Heliostaten als reiner Bilanzposten – oder weglassen (Elektrik ist Nicht-Ziel)?
- Offen (F7): Radiale Schwerkraft im selben Task wie Betrag/Richtung (zweite Stufe) oder eigener Task?
- Offen (F8): Eigene Bilder in Szenen: nur in der Datei, nicht im Teilen-Link?
- Offen (F9): Reihenfolge A → K hinter Task_31, oder Schwerkraft (A) bzw. Wärmetropfer (D) vorziehen?
- Offen (F10): Sollen die nur über die Bestandsaufnahme belegten Lücken (L10, L13, L14, L16, L32) umgesetzt werden?
- Annahme: Bilder/Clipart in Szenen werden selbst erstellt oder aus Quellen mit klarer Lizenz genommen.
- Annahme: Standardwerte neuer Szenenfelder lassen bestehende Szenen und Benchmarks bitgleich.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Sichtung am 2026-12-03 (beim Anlegen des Tasks): Die Seite `papers.html` ist eine Liste von ≈ 65 Forschungsarbeiten (2014–2020) mit sechs Beispielbildern in der Seitenleiste (`showcase3/4/5/6/7/8.png`): Partikel in Konvektionszellen mit Stromlinien und Geschwindigkeitspfeilen, Gebäudehülle mit Farbskala im Feld, Texturen, Clipart und Beschriftungen, Strahlungsschild mit Sichtfaktorlinien und eingeblendetem T-Graph, Emissionsgrad-Vergleich mit Textbeschriftung, Solar-Aufwindkraftwerk mit Sonnenstrahlen, Anemometern und Verglasung. Die erste, vorläufige Lückenliste stammte daraus.
- Research am 2026-12-03 abgeschlossen (ohne Umbenennen in `RUN_`, da nur Research/Planung im Auftrag des Hauptagenten): Das Handbuch von Energy2D ist unfertig, die Modellseiten enthalten kaum Text; ergiebigste öffentliche Quelle für einzelne Funktionen ist der Blog des Autors (molecularworkbench.blogspot.com, Links in der Aufarbeitung). Die Seiten von Energy2D 2.0 liefern dem Abruf keinen Text.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (2026-12-03; Freigabe durch den Nutzer steht aus)
- [x] Alle Akzeptanzkriterien erfüllt (kein Anwendungscode, keine neuen Tests; Zuordnungsprüfung in der Aufarbeitung, Abschnitt 8)
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Folge-Tasks Task_32–42 (Vorschläge A–K, Reihenfolge wie vorgeschlagen) nach Template angelegt, dazu Task_43 „Verlauf Stufe 2“ (Folge-Task aus Task_26). `Roadmap/README.md` (Tabelle, Ziel nach v1.0, Stand) aktualisiert. `docs/project-brief.md` verweist für Nicht-Ziele auf die README; die Nicht-Ziele bleiben unverändert und sind dort als „nach Task_28 bestätigt“ markiert.
- **Learnings & Stolpersteine:** Energy2D-Funktionen sind öffentlich fast nur über Modellseiten und den Blog des Autors belegt; das Handbuch ist unfertig. „Bewegte Körper“ heißen in Energy2D Partikel.
- **Wichtige Entscheidungen und ihre Gründe (per Delegation, Nutzer 2026-12-03 „Empfehlungen übernehmen, Task_28 legt die 11 Folge-Tasks an“):** F1 Maßstab = klassisches Energy2D (2.0 berührt mehrere Nicht-Ziele); F2/F3 Phasenwechsel, Reaktionen, mehrere Fluide und `.e2d`-Import bleiben Nicht-Ziele (Nutzerentscheidung); F4 Partikel in zwei Tasks (38 Einweg, 39 Kopplung); F5 spiegelnd nur Sonnenlicht; F6 Photovoltaik nur als Bilanzposten; F7 radiale Schwerkraft als zweite Stufe in Task_32; F8 eigene Bilder nur in der Datei, nicht im Teilen-Link; F9 Reihenfolge A → K hinter Task_31 (nichts vorgezogen); F10 L10 umgesetzt, L13/L14/L16/L32 als billige Zusätze.
- **Auswirkungen auf Folge-Tasks:** Task_38 setzt die Schwerkraft aus Task_32 voraus, Task_39 setzt Task_38 voraus, Task_41 nutzt Grafiken aus Task_34, Task_40 nutzt Strahlendarstellung aus Task_33. Jeder neue zustandstragende GPU-Puffer (Partikel!) gehört in `stateRegions()` (Verlauf, Task_26).
- **Hinweise zu Tests und Befehlen:** Kein Code. Prüfung: Abschnitt 8 der Aufarbeitung ordnet alle 33 Lücken genau einem Task zu.
