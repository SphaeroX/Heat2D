# Task_08: Materialbibliothek und Einheiten

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_08.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Eine kuratierte Materialbibliothek mit Quellenangaben (etwa 40–80 Stoffe: Metalle, Baustoffe, Dämmstoffe, Gläser, Kunststoffe, Holz, Fluide als Festkörper-Ersatz für reine Leitung) steht im Editor zur Auswahl; eigene Materialien sind anlegbar. Alle Ein- und Ausgaben laufen konsequent in SI-Einheiten, inklusive Tiefenparameter für die 2D-Annahme.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_07 archiviert.
- **Relevantes Vorwissen:** Bericht `reports/Energy2D Nachfolger Recherche und Plan.md`: „Randbedingungen, Stoffdaten und Zeitskalen“ (CoolProp für Fluide, ISO 10456 kostenpflichtig – keine Normtabellen kopieren), „Leitung ist normiert prüfbar“ (2D = pro Meter Tiefe). Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens.

- **Aus dem Szenenmodell (Task_06):** Materialien liegen **in der Szenendatei** (`scene.materials`: `name`, `k`, `rho`, `cp`, `phase` „solid“/„fluid“; Format `docs/scene-format.md`). Die Bibliothek füllt/ersetzt diese Einträge per Kommando `setMaterial` (Löschen nur unbenutzter Materialien, sonst `CommandError`); Formen referenzieren Materialien über den Schlüssel. Quellenangaben gehören in die Bibliothek, nicht ins Format (sonst Formatversion erhöhen + Migration). Die Testmaterialien der Beispielszene (`src/core/scene/examples/kupferstab.json`: PVC, Kupfer, Aluminium, Edelstahl) sind Lehrbuch-Größenordnungen ohne geprüfte Quelle – durch Bibliothekswerte ersetzen.
- **Aus dem Editor (Task_07):** Der Inspector (`src/ui/components/Inspector.svelte`, Tab Objekt) hat schon den Abschnitt Material: Design-Dropdown (`Select.svelte`) über `doc.materials` plus λ, ρ, c_p nur lesend; Änderung = `updateShape` mit `material`. Hier fehlen nur die Bibliothek als Quelle und der Link „Materialbibliothek öffnen“ (im Entwurf vorhanden, in Task_07 weggelassen). Neue Formen erhalten das Material der ausgewählten bzw. zuletzt gezeichneten Form (`defaultMaterial` in `App.svelte`) – mit der Bibliothek ggf. eine sinnvolle Vorgabe festlegen. Eingabefelder mit Einheiten: `UnitInput.svelte` + `src/ui/editor/units.ts` (SI intern, Anzeigeeinheiten mit Sprachformat). Dialoge/Popover nur aus Design-Komponenten; Auswahlfelder nie nativ.

## Umfang

**Gehört dazu:**

- Datensatz der Materialien (k, ρ, c_p, Emissionsgrad für später, Farbe/Muster) mit Quelle und Gültigkeitsbereich je Eintrag, als versionierte Datei im Repo.
- Materialauswahl im Inspector mit Suche und Kategorien; eigene Materialien anlegen, bearbeiten, in der Szene speichern.
- Einheitensystem: zentrale Umrechnung, Anzeigeeinheiten (°C/K, W/m vs. W bei Tiefe, mm/m), Eingabe mit Einheit.
- Tiefenparameter der Szene (Standard 1 m) mit Erklärung der 2D-Annahme in der UI.
- Randbedingungen des Gebiets im UI einstellbar (Dirichlet, Fluss, Übergangskoeffizient h mit Umgebungstemperatur, adiabat) je Seite.

**Gehört nicht dazu:**

- Temperaturabhängige Stoffwerte (nach v1.0).
- Strömungsrelevante Fluidwerte (μ, β) – werden in Task_13/14 ergänzt.

## Umsetzungsschritte

1. Materialliste aus offenen Quellen zusammenstellen (Quellen pro Eintrag notieren, keine Normtabellen kopieren).
2. Datenformat und Laden der Bibliothek implementieren.
3. Materialauswahl-UI und Editor für eigene Materialien bauen (vorher Artefakt um den Dialog ergänzen und abnehmen lassen, falls der Entwurf ihn nicht abdeckt).
4. Einheitenmodul mit Parser/Formatter implementieren und in allen Eingaben verwenden.
5. Tiefenparameter und Gebietsrandbedingungen in UI und Szene einbauen.
6. Tests schreiben.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- Jeder Bibliothekseintrag hat k > 0, ρ > 0, c_p > 0 und eine Quellenangabe (Datentest).
- Einheiten: Parser akzeptiert „0,04 W/(m·K)“, „20 °C“, „293,15 K“, „5 mm“ in DE und EN-Schreibweise; Rundreise Format→Parse verlustfrei.
- Leistung in W bei Tiefe 0,5 m entspricht 2·W pro Meter intern.
- Robin-Rand: 1D-Wand mit h-Werten gegen analytischen U-Wert-Fluss (über Referenzlöser).

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Im Editor lässt sich jedem Teil ein Bibliotheksmaterial zuweisen; die Simulation reagiert sofort.
- Liste der Materialien mit Quellen in `docs/materials.md` (oder generiert) dokumentiert.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Offen: rechtliche Einordnung von aus Fachliteratur übernommenen Stoffwerten – Annahme: Einzelwerte mit Quellenangabe sind unproblematisch, keine Tabellen kopieren.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [ ] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [ ] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

<!-- ERKENNTNISSE-OFFEN: Vor der Archivierung ausfüllen und diese Zeile löschen. -->

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):**
- **Learnings & Stolpersteine:**
- **Wichtige Entscheidungen und ihre Gründe:**
- **Auswirkungen auf Folge-Tasks:**
- **Hinweise zu Tests und Befehlen:**
