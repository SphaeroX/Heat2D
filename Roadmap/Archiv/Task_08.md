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

- **Datenrecherche (2026-12-02):** Vier Recherche-Agenten haben je eine Stoffgruppe gesammelt (Metalle; Elektronik/Gläser/Keramik; Bau-/Dämmstoffe/Holz; Kunststoffe/Fluide), mit der Vorgabe, nur selbst abgerufene Werte mit URL und Fundstelle zu liefern. Stichproben selbst nachgeprüft: Wasser bei 293,15 K (NIST WebBook: 998,21 kg/m³, 4,1841 J/(g·K), 0,59801 W/(m·K)) und Kupfer Cu-OFE (Aurubis PNA 203: 8,94 g/cm³, 0,394 kJ/(kg·K), 394 W/(m·K)) – beide stimmen. 70 Einträge gesammelt, Kalksandstein verworfen (keine Quelle für c_p) → **69 Stoffe in 9 Kategorien, 80 Quellen**.
- **Quellentypen:** Herstellerdatenblätter und Produktseiten (Aurubis, Deutsches Kupferinstitut, thyssenkrupp, ASM/Aerospace Specification Metals, Special Metals, SCHOTT, Heraeus, Pilkington, CoorsTek, CeramTec, Isola, Indium, Parker Chomerics, Xella/Ytong, Rigips, Rockwool, URSA (EPD), Isover, BASF Styrodur (ETA), Steico, Amorim, Röchling, Ensinger, Röhm Plexiglas, DuPont/Chemours, INEOS, Wacker), offene Datenbanken und Behörden (NIST Chemistry WebBook, NIST Cryogenic Material Properties, Ioffe-Institut NSM, EnergyPlus/ASHRAE-Datensatz von DOE/NREL, USDA FPL Wood Handbook, IAPWS R10-06, USCG CHRIS/NOAA CAMEO, Royal Society of Chemistry), Fachartikel (Dixon et al. 2023, Carnahan et al., MDPI Crystals 2018), Wikipedia-Datenseite nur mit genannter Primärquelle (Ho/Powell/Liley 1974), Engineering ToolBox als letzte Wahl (trockene Luft, Epoxid, Teile von Motoröl).
- **Bekannte Schwächen der Daten (offen zur Durchsicht):** FR-4 (k von Isola 370HR, Richtung nicht angegeben; c_p aus NIST-Fit für G-10 CR), Wärmeleitpaste (c_p grob „1 J/(g·K)“), CVD-Diamant (k Mindestwert), AZ31B (k/ρ von Händlerseite ohne Primärquelle), Grauguss (k bei ≈ 100 °C), mehrere Werte nicht bei 20 °C (Aluminiumoxid/Zirkonoxid c_p bei 100 °C, BOROFLOAT k bei 90 °C, Silikon k bei 100 °C), Holz über Proxy-Arten (Sitka-Fichte, Roteiche) nach Wood-Handbook-Formeln, PIR aus altem ASHRAE-Eintrag (0,020 W/(m·K), heute eher 0,022–0,023), Granit/Sandstein als ASHRAE-Dichteklassen, Ensinger-Kunststoffwerte 20–40 % über Tabellenwerten (Messung ISO 22007-4), Ethylenglykol-k aus CHRIS bei 23,9 °C. Jede Einschränkung steht im Feld `note` bzw. `validity` des Eintrags und in `docs/materials.md`. Emissionsgrad nur für Natron-Kalk-Glas (0,84).
- **Gültigkeitstexte** (`validity`, `note`) stehen im Originalwortlaut der Recherche (englisch); die Namen sind DE/EN. Übersetzen wäre reine Fleißarbeit und ist als offener Punkt notiert.
- **Entscheidungen (per Delegation):**
  - Tiefe als **optionales Feld `scene.depth`** ohne Versionssprung (bestehender Test fixiert `SCENE_VERSION = 1`; alte Dateien behalten ihre Bedeutung). Rechnung bleibt je Meter Tiefe; die Tiefe wirkt nur auf Anzeigen in W.
  - Anzeigeeinheiten (°C/K, W/m vs. W) sind eine **Benutzereinstellung** im Browser (`heat2d.units`), nicht Teil der Szene.
  - „Umgebungstemp.“ im Szenen-Tab (Entwurf) = Anfangstemperatur der Szene; Ränder, deren T/T∞ auf der alten Umgebung stand, ziehen mit (ein Kommando).
  - Beispielszene nutzt jetzt Bibliotheksmaterialien (Schlüssel = Bibliotheks-ID: `pvc-u`, `copper`, `aluminium`, `stainless-304`); Kupfer hat damit 394 statt 401 W/(m·K). Die eine Assertion in `tests/browser/sim/raster/raster-gpu.test.ts`, die „Beispielmaterial = Testmaterial 401“ prüfte, vergleicht jetzt mit dem Bibliothekswert – vom Task ausdrücklich verlangt („durch Bibliothekswerte ersetzen“), Testmaterial `MAT.copper.k = 401` bleibt geprüft.
  - Vorgabe-Material neuer Formen unverändert (Material der Auswahl bzw. der zuletzt gezeichneten Form; die Beispiel-/Neu-Szene liefert Bibliotheksmaterialien).
  - Kennfarben der Bibliotheksmaterialien sind Datenwerte (je Kategorie ein Farbton, Helligkeit gestaffelt), keine UI-Tokens.
  - Bibliotheksmaterial mit vorhandenem, aber abweichendem Schlüssel wird unter `id-2` angelegt statt das vorhandene zu überschreiben.
- **Design:** Dialog und Szenen-Tab-Erweiterung zuerst in `docs/design/haupt-editor.html` (Block „Materialbibliothek und Ränder“, drei neue Ansichten) und `docs/design.md` ergänzt, dann umgesetzt; Screenshot-Abgleich Entwurf ↔ App (Playwright, 1440 × 900) für Dialog (Bibliothek, eigenes Material) und Szenen-Tab. Abweichungen: keine strukturellen; Physik-Abschnitt des Entwurfs fehlt weiterhin (Task_14/16), Robin-Trail zeigt nur h (T∞ steht darunter). Beim Abgleich gefunden und behoben: Scrim-Raster ohne `minmax(0, 1fr)` ließ den Dialog wachsen und den Editor verrutschen.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Abschnitt; Datenrecherche siehe Notizen und `docs/materials.md`)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Materialbibliothek `src/core/materials/materials.json` (69 Stoffe, 9 Kategorien, 80 Quellen, Quelle + Fundstelle + Originalangabe je Wert, Gültigkeitsbereich, Kennfarbe, optional Emissionsgrad) mit strenger Prüfung `decodeLibrary`, Suche (DE/EN, umlaut-/akzentunabhängig), `toSceneMaterial`/`matchLibrary`; generierte Liste `docs/materials.md`. Zentrales Einheitenmodul `src/core/units/units.ts` (9 Größen, Schreibvarianten wie „W/mK“, „g/cm³“, „kJ/(kg·K)“, DE/EN-Zahlen mit Tausendertrennern und Exponent, verlustfreie Rundreise, Leistung in W über die Tiefe). Szenentiefe `scene.depth` (optional, 1 m). Dialog `MaterialLibrary.svelte` (Suche, Kategorien, Quellen-Links, Zuweisen an Teil oder Hintergrund als ein Undo-Schritt, eigene Materialien anlegen/bearbeiten/löschen), Inspector: Link „Materialbibliothek öffnen“, Szenen-Tab mit Tiefe, Hintergrund, Rändern je Seite (adiabat, feste Temperatur, Wärmestrom, Wärmeübergang h + T∞), Umgebungstemperatur, Anzeigeeinheiten °C/K und W/m vs. W. Abweichungen: Tiefe ohne Formatversionssprung (optional); Kalksandstein verworfen; Gültigkeitstexte englisch.
- **Learnings & Stolpersteine:** (1) **`./library` neben `library.json` löst Vite/Vitest zur JSON-Datei auf**, nicht zu `library.ts` – Exporte sind dann `undefined` ohne Fehlermeldung. Datendatei anders benennen (`materials.json`). (2) Der laufende Vite-Dev-Server auf 5173 bemerkt Änderungen durch `sed -i`/Python-Umschreiben unter Windows teils nicht (alter Modulstand, „does not provide an export named …“) – nach Massenänderungen `touch` auf die geänderten Dateien, sonst schlagen E2E-Tests mit fehlenden Elementen fehl. (3) Grid-Scrim mit `place-items: center` braucht `grid-template: minmax(0, 1fr) / minmax(0, 1fr)`, sonst wächst die implizite Zeile mit dem Inhalt und Fokus scrollt das `overflow: hidden`-Elternelement. (4) Esc in Dialogen auch am `window` behandeln: Wird der fokussierte Knopf durch den Klick entfernt, landet der Fokus auf `body`. (5) `Intl.NumberFormat` rundet 293,15 auf „293,2“ (Dezimalstring, nicht Binärwert). (6) Recherche-Agenten liefern brauchbare, überprüfbare Werte, wenn das Ausgabeformat (JSON mit `src`/`locator`/`orig`) und das Verbot von Gedächtniswerten vorgegeben sind; Stichproben trotzdem selbst prüfen, URLs mit Leer-/Sonderzeichen prozentkodieren. (7) Heredocs mit `$`, Backticks und Svelte-Markup scheitern in Git-Bash – Python-Skript per Write-Werkzeug schreiben und mit `python -I` ausführen.
- **Wichtige Entscheidungen und ihre Gründe:** Quellen nur in der Bibliothek, Szenen bleiben selbstständig (Task_06); Bibliotheksmaterial in der Szene = Schlüssel ist Bibliotheks-ID und Werte unverändert (keine Formatänderung nötig). Zuweisen ist ein einziges Kommando (`batch[setMaterial, updateShape]`) → ein Undo-Schritt, Simulation rastert sofort neu. Tiefe nur für Anzeigen (Löser/Bilanz bleiben W/m, J/m – Task_04-Schema unverändert). Anzeigeeinheiten als lokale Einstellung, damit Dateien und Links einheitlich SI bleiben. Robin-Rand-Test über den ganzen Szenenpfad (nicht nur Löser) mit Bibliotheksmaterialien und Schichtgrenzen mitten in Zellen – prüft Rasterung, Laminat-Regel und Halbzellen-Robin zugleich (exakt bis 1e-9).
- **Auswirkungen auf Folge-Tasks:** Task_09 (Einheiten/Tiefe für Graph, Sensoren, Bilanz, CSV), Task_13 (Fluide vorhanden, μ/β ergänzen + Bibliotheksversion), Task_16 (Feld `emissivity`, Randtyp-Erweiterung in `boundary.ts`), Task_18 (Material-/Tiefen-Kommandos, Einheitenparser), Task_20 (Tiefe in der Datei, Anzeigeeinheiten nicht im Link), Task_21 (Galerie nur mit Bibliotheksmaterialien) – Hinweise in den Task-Dateien ergänzt.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/core tests/unit/sim/robin-uvalue.test.ts tests/unit/ui` (< 5 s); `npx vitest run --project browser tests/browser/ui/materials.test.ts` (Dialog/Ränder im App-Baum, ≈ 2 s); `npx playwright test tests/e2e/materials.spec.ts` (mit `HEAT2D_E2E_SHOTS=<Ordner>` Screenshots `app-materialbibliothek.png`, `app-eigenes-material.png`, `app-szene-raender.png` für den Abgleich mit den Entwurfsansichten). `docs/materials.md` nach Datenänderungen mit `HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/core/materials/materials-doc.test.ts` neu erzeugen (der Test schlägt sonst fehl).
