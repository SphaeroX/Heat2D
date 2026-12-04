# Task_24: Hinweis im Leitungs-Zeitraffer bei eingeschalteter Strömung

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_24.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Der Leitungs-Zeitraffer rechnet nur Wärmeleitung: Die Strömung ist eingefroren, und die eingefrorene Strömung transportiert **keine** Wärme (Advektion aus, Entscheidung aus Task_15). Hat der Nutzer in der Szene Strömung eingeschaltet, liefert diese Betriebsart also bewusst ein anderes Ergebnis als die gekoppelte Rechnung – Konvektion fehlt. Das muss **deutlich und verständlich** angezeigt werden, nicht nur als unauffälliges Statusleisten-Badge. Niemand soll ein Ergebnis ohne Konvektion für ein Konvektionsergebnis halten.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_23 archiviert.
- **Relevantes Vorwissen:**
  - **Task_15 (Zeitraffer):** Zeit-Betriebsart `transient | conduction` (`ApiTimeMode`, `src/api/host.ts`; `sim.setTimeMode` in `src/api/catalog.ts`), Auswahl `Select` mit Testid `time-mode` nur in Strömungsszenen (`App.svelte`, `TimeControls.svelte`). Im Leitungs-Zeitraffer wird das Statusleisten-Element der Strömung zum `badge--outline` „Strömung eingefroren · nur Leitung“ (`docs/design.md`, Abschnitt „Strömungsvisualisierung und Zeitraffer“). **Advektion ist im Leitungs-Zeitraffer aus** (Erkenntnisse Task_15). Tests: `tests/browser/ui/time-lapse.test.ts`, E2E `tests/e2e/flow-overlay.spec.ts` (Screenshot `app-leitungs-zeitraffer.png`).
  - **Einstellung im Browser:** Die Betriebsart liegt in `heat2d.time` (localStorage), nicht in der Szene. Wer einmal den Leitungs-Zeitraffer gewählt hat und danach eine Strömungsszene (z. B. aus der Galerie oder per Teilen-Link) öffnet, rechnet sofort ohne Konvektion – genau hier ist der Hinweis am wichtigsten.
  - **Kommando-API/MCP (Task_18/19):** KI-Clients lesen den Zustand über `sim.stats`/Laufzeitzustand; auch dort muss erkennbar sein, dass Konvektion nicht gerechnet wird (Warnfeld), damit ein Modell das Ergebnis nicht falsch auswertet.
  - **Genauigkeitsampel (Task_09/14):** Kennzahlen und Regime-Warnungen im Messbereich (`MeasurePanel.svelte`) – prüfen, ob der Hinweis dort zusätzlich erscheint (z. B. Ampel „prüfen“ mit Grund „Konvektion nicht gerechnet“).
  - **Design:** Abgenommenes Design: `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens. Für Hinweise gibt es Toast und Meldungskarte bzw. `badge--warn` – vorhandene Komponenten nutzen; neue Platzierung zuerst im Artefakt `docs/design/haupt-editor.html` ergänzen.

## Umfang

**Gehört dazu:**

- Sichtbarer Hinweis, solange **Strömung eingeschaltet** und **Leitungs-Zeitraffer aktiv** ist, z. B.: „Leitungs-Zeitraffer: Strömung ist eingefroren, Wärmetransport durch Konvektion wird nicht gerechnet. Für Konvektion auf „Transient“ wechseln.“ mit Aktion „Zu Transient wechseln“ (Muster wie „Zu „Genau“ wechseln“ aus Task_11).
- Hinweis beim **Umschalten** auf den Leitungs-Zeitraffer und beim **Laden/Öffnen** einer Strömungsszene, wenn die gespeicherte Betriebsart der Leitungs-Zeitraffer ist (inkl. Galerie, Teilen-Link, Einbettung per iframe).
- Statusleisten-Badge von `badge--outline` auf eine Warnstufe (`badge--warn`) heben oder dauerhaften Hinweis neben der Betriebsart-Auswahl – Entscheidung im Design-Schritt.
- Kein Hinweis in Szenen ohne Strömung (dort gibt es die Auswahl gar nicht) und keiner im Modus „Transient“.
- Warnfeld im Laufzeitzustand der Kommando-API (z. B. `warnings: ["convectionOff"]`), `docs/api.md` neu erzeugen.
- Texte DE/EN (i18n), Kurzanleitung `docs/user-guide.md` (Abschnitt Zeitraffer) präzisieren: „nur Leitung, keine Konvektion“.

**Gehört nicht dazu:**

- Advektion mit eingefrorener Strömung im Leitungs-Zeitraffer nachrüsten (eigener Research-Task, falls gewünscht – CFL-Grenze der Advektion bei großen Leitungsschritten).
- Änderungen an Löser oder Physik.

## Umsetzungsschritte

1. Hinweisform und Platzierung im Design-Artefakt ergänzen (Desktop, Tablet, hell/dunkel, DE/EN) und in `docs/design.md` festhalten; abnehmen lassen.
2. Zustandsableitung ohne DOM (TDD): reine Funktion „Konvektion wird nicht gerechnet“ aus Szene (Strömung an) und Betriebsart; gemeinsam für Oberfläche und API.
3. Oberfläche: Hinweis/Toast mit Aktion, Badge-Stufe, Auslösen beim Umschalten und beim Laden; Wiederholungen vermeiden (nicht bei jedem Bild, nur bei Zustandswechsel), aber dauerhaft sichtbare Kennzeichnung solange der Zustand gilt.
4. API-Warnfeld, `docs/api.md`, i18n, Kurzanleitung.
5. Tests.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- **Unit:** Zustandsfunktion liefert „Konvektion aus“ genau für (Strömung an ∧ Leitungs-Zeitraffer), sonst nicht.
- **Browser/App:** Umschalten auf Leitungs-Zeitraffer in einer Strömungsszene zeigt den Hinweis; Aktion „Zu Transient wechseln“ stellt die Betriebsart um und der Hinweis verschwindet; Szene ohne Strömung zeigt keinen Hinweis.
- **Laden mit gespeicherter Betriebsart:** `heat2d.time` = `conduction` vorbelegt, Strömungsbeispiel aus der Galerie öffnen → Hinweis erscheint sofort.
- **API:** Laufzeitzustand enthält das Warnfeld genau im betroffenen Zustand.
- **E2E:** Screenshot des Hinweises (Desktop, hell/dunkel) für den Design-Abgleich; bestehende Tests `time-lapse.test.ts` und `flow-overlay.spec.ts` bleiben grün.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Bei eingeschalteter Strömung im Leitungs-Zeitraffer ist jederzeit sichtbar, dass Konvektion nicht gerechnet wird; beim Umschalten und beim Laden erscheint der Hinweis mit Aktion zum Zurückwechseln.
- Die Kommando-API meldet den Zustand maschinenlesbar.
- `docs/design.md`, `docs/api.md`, `docs/user-guide.md` aktualisiert.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

- Annahme: „Strömung eingestellt“ = die Szene hat Strömung (`flow`) eingeschaltet; Ventilatoren oder Strömungsränder zählen dazu, weil sie nur mit Strömung wirken.
- Offen: Soll die Ampel im Messbereich in diesem Zustand zusätzlich auf „prüfen“ gehen, oder reicht der Hinweis? Vorschlag: Ampel unverändert lassen (sie bewertet numerische Genauigkeit, nicht die gewählte Physik), dafür eigener Hinweis.
- Offen: Soll der Leitungs-Zeitraffer beim Öffnen einer Strömungsszene automatisch auf „Transient“ zurückgesetzt werden, statt nur zu warnen? Vorschlag: nicht automatisch umschalten, aber warnen.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt (kein Research-Abschnitt; kleiner Task)
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Reine Zustandsfunktion `convectionOff`/`runtimeWarnings` in `src/sim/modes.ts` (Re-Export in `src/ui/time-control.ts`), gemeinsam für App und API. App: `toast--warn` „Konvektion wird nicht gerechnet“ mit Aktion „Zu „Transient“ wechseln“ (`convection-toast`, `switch-transient`) beim Eintritt in den Zustand und beim Laden (`loadDoc` setzt das Schließen zurück; gilt für Galerie, Datei, Teilen-Link, Einbettung); Warnsymbol `badge--warn .conv-flag` neben der Betriebsart (`convection-flag`); Statusleisten-Element von `badge--outline` auf `badge--warn` mit erklärendem Tooltip. API: `sim.status.warnings` (`["convectionOff"]`), `docs/api.md` neu erzeugt. Design-Artefakt: Rahmen „Ohne Konvektion“ (dunkel DE) und „No convection light (EN)“.
- **Learnings & Stolpersteine:** Die Kopfleiste ist bei 1440 px voll – ein Textbadge „ohne Konvektion“ neben „Leitungs-Zeitraffer“ überlappte „Stationär lösen“ (App und Artefakt). Daher nur Warnsymbol mit zugänglichem Namen und Tooltip; der Text steht in Toast und Statusleiste. `$derived` mit Bezug auf später deklarierte `let`-Zustände in App.svelte weiter unten (bei `accuracyToast`) anlegen, sonst meldet svelte-check „used before declaration“. Theme-Wechsel im E2E: kurz warten, sonst fängt der Screenshot Farbübergänge (schwarze Knöpfe).
- **Wichtige Entscheidungen und ihre Gründe:** (Entscheidung per Delegation, Empfehlungen des Tasks) Ampel unverändert (bewertet Numerik, nicht die gewählte Physik); kein automatisches Umschalten auf „Transient“, nur Warnung. CPU-Modus ohne Hinweis (Strömung läuft dort gar nicht; eigener CPU-Hinweis). Toast auch in der Einbettung (wichtigster Fall: fremder Link mit gespeichertem Leitungs-Zeitraffer).
- **Auswirkungen auf Folge-Tasks:** Weitere maschinenlesbare Einschränkungen gehören in `runtimeWarnings` (z. B. Task_26 Verlaufspuffer, Task_29 Berichte: Warnungen in den Bericht übernehmen).
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/ui/convection-off.test.ts tests/unit/api/api.test.ts`; Browser `npx vitest run --project browser tests/browser/ui/convection-notice.test.ts tests/browser/ui/time-lapse.test.ts`; E2E `npx playwright test tests/e2e/flow-overlay.spec.ts` (Screenshots mit `HEAT2D_E2E_SHOTS=<Ordner>`).
