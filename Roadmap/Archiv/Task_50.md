# Task_50: Projekt mit Varianten (Fälle) – Kernmodell, Dateiformat, Variantenleiste

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_50.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Eine Simulation kann mehrere **Varianten** (Fälle) enthalten: Der Nutzer dupliziert den aktuellen Stand als neue Variante, ändert sie und wechselt zwischen den Varianten hin und her. Das ist das Fundament der Task-Reihe 50–55 (Vergleich, mehrere 3D-Schnitte, Vergleichsbericht, Optimierer). Auftrag des Nutzers (2026-12-11): „mehrere Versionen einer Simulation machen und die miteinander vergleichen … so quasi wie ein Cases-Fall. Aber nicht nur, wenn ich Objekte importiere, auch wenn ich was selber Gezeichnetes habe.“

## Kontext & Abhängigkeiten

- **Dokumentmodell (Task_06/18):** `src/core/scene/` (`types.ts`, `serialize.ts`, `validate.ts`, `history.ts`, `commands.ts`); Format v1 in `docs/scene-format.md`. Die App hält heute genau ein Dokument mit einer Undo-Historie; Laden ersetzt das Dokument (`src/ui/scene-file.ts`, `src/ui/runtime.ts`, `sim-runtime.ts`, `cpu-runtime.ts`).
- **Szenenwechsel in der Laufzeit:** `replaceScene` (Task_43, Verlauf Stufe 2) – Vorbild für den Wechsel der Variante ohne Neustart der App.
- **API (Task_18/19):** Katalog `src/api/catalog.ts`, `docs/api.md` generiert, MCP-Werkzeuge 1:1 aus dem Katalog.
- **Teilen (Task_20):** Link enthält eine Szene; Grenze 32 000 Zeichen.
- **Design:** Entscheidungen per Delegation (Nutzer, 2026-12-03); Ergänzung in `docs/design.md` und `docs/design/haupt-editor.html`, nur Tokens.
- **Folge-Tasks:** 51 (Ursprungs-Überlagerung, Änderungsliste), 52 (Ergebnisse und Vergleich), 53 (mehrere 3D-Schnitte), 54 (Vergleichsbericht), 55 (Optimierer) bauen auf den hier festgelegten Typen auf – Schnittstellen sauber und dokumentiert halten.

## Umfang

**Gehört dazu:**

- **Kern `src/core/project/` (ohne DOM):** Typ `Project` = Name, Liste von Varianten, aktive Variante. Variante = `id` (stabil, eindeutig), `name`, `note` (Freitext), `basedOn` (ID der Ursprungsvariante oder fehlt), `scene` (vollständiges Szenendokument, Format v1 unverändert) und ein optionales, erweiterbares Feld `origin` (für Task_53: Herkunft aus einem 3D-Schnitt) – hier nur als geprüftes, durchgereichtes Objekt anlegen. Reine Funktionen: Variante anlegen (leer / als Kopie einer Variante), umbenennen, Notiz setzen, löschen (mindestens eine bleibt; `basedOn` der Nachfolger wird auf den Vorgänger der gelöschten umgehängt bzw. entfernt), umsortieren, aktive wählen. **Kopie behält die Form-, Sensor- und Objekt-IDs** der Ursprungsvariante (Grundlage für Änderungsliste und Vergleich in Task_51/52).
- **Dateiformat Projekt:** `format: "heat2d-project"`, `version: 1`, Endung `.heat2d-project.json`; jede Variante enthält ihre Szene im bestehenden Szenenformat (strikte Prüfung, Migration der Szene wie bisher, Fehlerpfade `cases[1].scene.shapes[0]…`). Rundreise deterministisch. Eine einzelne Szenendatei lädt weiterhin (wird zu einem Projekt mit einer Variante); ein Projekt mit einer Variante darf wie bisher als Szene gespeichert werden; „Variante als Szene exportieren“ für jede Variante. Doku `docs/project-format.md` (+ Verweis in `docs/scene-format.md` und `AGENTS.md`-Dokuliste).
- **Laufzeit/Editor:** Jede Variante hat ihre eigene Undo-Historie (bleibt beim Wechsel innerhalb der Sitzung erhalten). Wechsel der Variante übernimmt die Szene in die Laufzeit (Simulation startet für diese Variante bei t = 0 neu, Sensorverlauf und Verlauf der vorherigen Variante werden nicht vermischt); GPU- und CPU-Modus.
- **Oberfläche – Variantenleiste:** Leiste mit Reitern (eine Zeile, scrollt bei vielen Varianten; nur sichtbar, sobald es mehr als eine Variante gibt, sonst ein Knopf „Variante anlegen“ im Datei-/Bearbeiten-Menü): Wechseln, „Duplizieren“, „Neu (leer)“, Umbenennen (Doppelklick/F2), Notiz, Löschen mit Rückfrage, Ziehen zum Umsortieren, Kennzeichnung der Ursprungsvariante („von A“). Tastatur und Touch bedienbar, i18n de/en, vier Breakpoints.
- **Speichern/Laden:** Datei-Menü speichert bei mehr als einer Variante als Projekt; Laden erkennt beide Formate. Ungespeichert-Hinweis wie bisher.
- **Teilen-Link:** teilt die aktive Variante (Hinweis im Dialog, dass weitere Varianten nur in der Projektdatei stehen).
- **API/MCP:** `case.list`, `case.add` (leer oder `from`), `case.select`, `case.rename`, `case.setNote`, `case.delete`, `project.get`, `project.load`; alle bestehenden Kommandos wirken auf die aktive Variante.
- **Doku:** `docs/architecture.md`, `docs/project-format.md`, `docs/user-guide.md` (+ `.en`), `docs/design.md` (+ Artefakt), `docs/testing.md`, `docs/api.md` (generiert), Changelog.

**Gehört nicht dazu:**

- Überlagerung der Ursprungsvariante und Änderungsliste (Task_51), gespeicherte Ergebnisse und Vergleichsansicht (Task_52), 3D-Schnitt-Serien (Task_53), Vergleichsbericht (Task_54), Optimierer (Task_55).
- Gleichzeitiges Rechnen mehrerer Varianten, Delta-Speicherung (Varianten sind vollständige Kopien), Cloud-Ablage.
- Änderungen an Physik, Lösern oder am Szenenformat v1.

## Research vorab

- Keine eigene Recherche nötig. Festgelegt: Varianten als vollständige Szenenkopien mit stabilen IDs (einfach, robust, jede Variante einzeln als Szene nutzbar); Unterschiede werden bei Bedarf über die IDs berechnet (Task_51).

## Umsetzungsschritte

1. Bestandsaufnahme: wie Dokument, Historie und Laufzeit in `App.svelte`/`runtime.ts` verdrahtet sind; `replaceScene`.
2. Kern (TDD): `src/core/project/` – Typen, Operationen, Serialisierung/Prüfung.
3. Laufzeit: Variantenwechsel mit eigener Historie je Variante (GPU und CPU).
4. Design-Ergänzung, Variantenleiste, Menüeinträge, i18n.
5. Speichern/Laden beider Formate, Teilen-Hinweis.
6. API/MCP, `docs/api.md` neu erzeugen.
7. Browser-/E2E-Tests, Doku, Changelog.

## Tests

- **Unit (Kern):** Kopie ist tief (Ändern der Kopie ändert das Original nicht) und behält IDs; Löschen hängt `basedOn` korrekt um; letzte Variante nicht löschbar; eindeutige Varianten-IDs; Rundreise `parseProject(serializeProject(p))` identisch und deterministisch; Fehlerpfade mit Variantenindex; Szenendatei → Projekt mit einer Variante; Projekt mit kaputter Szene in Variante 2 wird mit Pfad abgelehnt; unbekannte Felder abgelehnt.
- **Laufzeit (Unit/Browser):** Wechsel A → B → A: Dokument A unverändert, Undo in A wirkt nur auf A; Simulation von B beginnt bei t = 0 mit Anfangstemperaturen von B; Ergebnis einer Variante nach Wechsel und Rückwechsel bei gleicher Schrittfolge identisch zum Lauf ohne Wechsel (CPU bitgleich – Orakel ist der Lauf der Einzelszene im f64-Referenzlöser, nicht die GPU).
- **API:** Schema und Fehlerfälle für alle `case.*`/`project.*`-Kommandos; bestehende Kommandos wirken nur auf die aktive Variante.
- **E2E:** Variante duplizieren, Form verschieben, zurückwechseln (Original unverändert), als Projekt speichern und laden (beide Varianten da), Szenendatei laden (eine Variante).
- Bestehende Tests bleiben unverändert grün.

## Entscheidungen per Delegation

- **Namen und IDs:** neue Varianten heißen nach dem ersten freien Buchstaben (A, B, C …, nach Z: AA …), IDs `C1`, `C2` … (`C<höchste Nummer + 1>`; nach dem Löschen der höchsten kann deren ID wieder vergeben werden). Eine Szenendatei wird zu `C1`/„A“.
- **Neue Varianten am Ende** der Leiste; „Variante anlegen“ (Menü) und „Duplizieren“ kopieren die aktive Variante. `case.add` wählt die neue Variante standardmäßig aus (`select: false` lässt die aktive), die Oberfläche ebenso.
- **Leere Variante** behält die Einstellungen der Vorlage (Gebiet, Gitter, Ränder, Hintergrund, Materialien, Physik), ohne Formen, Sensoren, Beschriftungen, Partikel, Zuführungen, Verschatter; ohne `basedOn`.
- **`origin` wird beim Kopieren nicht vererbt** (die Kopie stammt nicht aus dem Schnitt); Prüfung nur: JSON-Objekt mit nicht leerem `kind`.
- **Zusätzliches Kommando `case.move`** (Umsortieren auch per API, sonst wäre die Leiste nicht vollständig skriptbar).
- **`scene.load` ersetzt nur die aktive Variante** (bestehende Skripte bleiben gültig); Datei → Neu, Öffnen, Galerie, Lektionen und Link ersetzen das ganze Projekt.
- **Projektkopf mit `sceneVersion`** (Szenenversion der eingebetteten Szenen) und `units`; jede Szene läuft durch dieselben Migrationen wie eine Szenendatei.
- **Ungespeichert-Hinweis:** vergleicht die Variantenliste mit dem Stand beim Speichern/Laden; Umbenennen, Notiz, Umsortieren, Anlegen und Löschen zählen als Änderung, reines Wechseln nicht. Speichern mit einer Variante bleibt eine Szenendatei.
- **Leiste:** eigene Zeile unter der Ansicht-Leiste (alle Breakpoints, nie in der Einbettung), Aktionen als Icon-Knöpfe statt Kontextmenü (Touch ohne langes Drücken), Löschen nur mit Rückfrage. Gestaltung in `docs/design.md`, „Varianten (Task_50)“.
- **Testhelfer `tests/unit/api/fake-host.ts` erweitert** (keine Assertion geändert): hält jetzt eine `ProjectSession` mit zwei Varianten (C1 „A“ aktiv, C2 „B“ `basedOn` C1), damit die Katalogbeispiele (`case.select {id:"C2"}`, `case.delete`) auf einem frischen Host laufen.

## Offene Fragen

- **Archiviert am 2026-12-11 durch die Hauptsitzung** (eigene Tests grün, Fehlschlag unten ist älter als der Task; Liste der Altfehler in `Roadmap/README.md`). Ursprüngliche Notiz: `tests/e2e/share.spec.ts` („Teilen-Link und iframe-Einbettung“, Zeile 50: Zeit bleibt nach Klick auf Start bei 00:00:00,0) schlägt fehl, auch auf dem Commit `b2294fe` ohne Task_50 (in einem temporären Worktree geprüft). Ursache vermutlich: die Einbettung startet per Autoplay, der Klick hält sie an, bevor der erste Schritt gerechnet ist. Nicht Teil von Task_50; Nutzer entscheidet, ob der Task trotzdem archiviert wird.
- Nicht durch einen eigenen Test abgedeckt: Beim Umschalten in den CPU-Modus (`useCpu`) werden jetzt alle Varianten heruntergerechnet (vorher nur die eine Szene).

## Erkenntnisse für Folge-Agenten

- **Schnittstellen:** `src/core/project/types.ts` (`Project`, `ProjectCase`, `CaseOrigin`), `project.ts` (`projectFromScene`, `addCase`, `renameCase`, `setCaseNote`, `setCaseScene`, `selectCase`, `moveCase`, `deleteCase`, `findCase`, `activeCase`, `emptyScene`, `decodeOrigin`, `nextCaseName`, `nextCaseId`, `ProjectError`), `serialize.ts` (`serializeProject`, `parseProject`, `decodeProjectFile`, `parseProjectOrScene`, `PROJECT_FORMAT`/`PROJECT_VERSION`/`PROJECT_FILE_EXTENSION`, `ProjectFormatError`, `PROJECT_MIGRATIONS`), `session.ts` (`ProjectSession`). In `src/core/scene/serialize.ts` neu exportiert: `migrateScene`, `checkSceneUnits`.
- **App:** Die Variable `history` in `App.svelte` ist jetzt eine `ProjectSession` (gleiche Methoden wie `SceneHistory` für die aktive Variante). `loadDoc` ersetzt nur die aktive Variante (API `scene.load`), `loadProject` das ganze Projekt (Datei, Neu, Galerie, Link). Der Wechsel läuft über `subscribe(fn(doc, switched))` → `onCaseSwitched` (Editorzustand leeren, `runtime.loadScene`). Alle Aktionen der Leiste gehen über `api.callSync("case.*")`, damit Oberfläche und API dieselben Wege nehmen.
- **Neue optionale Felder einer Variante** (z. B. Ergebnisse, Task_52) an vier Stellen ergänzen: `ProjectCase`, `orderCase` (`project.ts`), `caseJson` und `CASE_KEYS`/`decodeCase` (`serialize.ts`).
- **Tests:** Zeichnen in E2E-Tests mit leerer Szene nicht in der Feldmitte (Karte „Zeichne den ersten Körper“ fängt die Zeiger ab). Im ersten GPU-App-Test einer Datei kommen Einzelschritte erst nach dem Kompilieren an – Helfer `steps()` in `tests/browser/ui/cases.test.ts` wiederholt `stepOnce`, bis die Schrittzahl steigt. `updateShape` ignoriert `transform`; verschieben mit `transformShape`.
- **Grenzen:** keine Ergebnisse je Variante (jeder Wechsel rechnet ab t = 0), kein Nebeneinander-Vergleich, Teilen-Link nur aktive Variante.
