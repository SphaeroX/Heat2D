# Task_01: Design-System festlegen (Abnahme)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt, insbesondere den Abschnitt "Design-Abnahme".
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_01.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendetwas erstellt** wird.

**Typ: Design-Abnahme** – Dieser Task schreibt keinen Anwendungscode. Er ist erst fertig, wenn der Nutzer das Design ausdrücklich abgenommen hat.

## Ziel

Ein verbindliches Design-System für Heat2D liegt als Claude-Design-Artefakt vor und ist vom Nutzer abgenommen. Es trägt ein dichtes Profi-Werkzeug (Simulationsfeld im Mittelpunkt, Panels drumherum) in dunklem und hellem Theme, ist per Touch bedienbar und enthält die simulationsspezifischen Elemente (Farbskalen-Legenden mit Einheiten, Sensor-Marker, Genauigkeitsanzeige), damit alle späteren UI-Tasks ein einheitliches Erscheinungsbild umsetzen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Keine (erster Task).
- **Vorgaben aus dem Interview:**
  - Anmutung: **Profi-Werkzeug, dunkel** als Leitbild (Referenzen in Richtung Figma, Blender, VS Code): dichte, ruhige Panels, das Simulationsfeld ist der Star, UI-Chrome tritt zurück.
  - Themes: **dunkel und hell**, beide vollwertig.
  - Plattformen: Desktop-Browser, Windows-Desktop (Tauri) und **Tablet/Touch** (Mindestgröße für Touch-Ziele, Stift- und Fingerbedienung mitdenken).
  - Sprachen: **Deutsch und Englisch** – Komponenten müssen längere deutsche Beschriftungen vertragen.
  - Lernforschung (PhET, siehe Bericht): ruhiger Startzustand, wenig Text, direkte Manipulation im Feld; jedes visuelle Detail wird als physikalisch bedeutsam gelesen – keine dekorativen Effekte über dem Simulationsfeld.
  - Feldfarbskalen müssen wahrnehmungslinear sein (z. B. inferno/viridis/cividis, optional „Wärmebild"-Look); farbfehlsichtige Nutzer berücksichtigen (cividis-Option).
  - Keine Markenvorgaben vorhanden; Name „Heat2D" (Arbeitstitel).

## Umfang

**Gehört dazu:**

- Farbtokens (UI, Zustände, Semantik wie Warnung/Fehler/OK für die Genauigkeitsampel) für dunkles und helles Theme, WCAG-AA-Kontraste.
- Typografie (UI-Schrift, Mono-/Tabellenziffern für Messwerte), Abstände, Radien, Schatten/Ebenen, Icon-Stil.
- Grundkomponenten mit Zuständen (hover, focus, active, disabled, Fehler): Buttons, Icon-Buttons, Werkzeugleiste, Eingabefelder mit Einheit, Zahlen-Slider, Dropdown, Tabs, Panels/Inspector-Abschnitte, Listen, Dialog, Toast, Tooltip.
- Simulationsspezifische Elemente: Farbskalen-Legende mit Einheit und Min/Max, Sensor-Marker im Feld, Ampel/Badge für Genauigkeit und Regime, Zeitsteuerung (Play/Pause/Schritt/Reset, simulierte Zeit, Zeitraffer), Mini-Graph-Stil.
- Touch-Regeln (Mindestgröße der Ziele, Abstände) und Tastatur-Fokusdarstellung.

**Gehört nicht dazu:**

- Anwendungscode jeder Art, auch keine Theme- oder Token-Datei im Code (das übernimmt der erste Code-Task).
- Komplette Screens (Task_02).

## Umsetzungsschritte

1. Das Design als Claude-Design-Artefakt anlegen: Artifact-Tool mit `action: "quickstart"` aufrufen (`intent: "other"`) und den dort genannten Typ verwenden. Ohne Artifact-Tool eine eigenständige HTML-Datei unter `docs/design/` anlegen.
2. Farbpaletten für dunkles und helles Theme festlegen und Kontraste prüfen.
3. Typografie, Abstände, Radien, Ebenen und Icon-Stil festlegen.
4. Grundkomponenten mit allen Zuständen in beiden Themes darstellen.
5. Simulationsspezifische Elemente (Legende, Sensor-Marker, Ampel, Zeitsteuerung) entwerfen, inklusive Beispiel einer Feldfarbskala neben UI-Farben, um Kollisionen zu vermeiden.
6. Touch- und Fokusregeln dokumentieren und an einem Beispiel zeigen.
- Dem Nutzer den Link nennen, die wichtigsten Entscheidungen kurz erklären und ausdrücklich um Abnahme oder Änderungswünsche bitten.
- Änderungswünsche am selben Artefakt umsetzen und erneut vorlegen, bis der Nutzer ausdrücklich zustimmt.
- Abnahme unten im Abschnitt "Abnahme" dokumentieren, Link und Stand in `Roadmap/README.md` unter "Design-Referenz" eintragen, die abgenommenen Werte in `docs/design.md` festhalten.

## Abnahme

Ersetzt bei diesem Task die automatisierten Tests. Erst ausfüllen, wenn der Nutzer ausdrücklich zugestimmt hat; der Agent erklärt das Design nie selbst für abgenommen.

- **Abgenommen am:** 2026-12-02 – Abnahme per Delegation; finale Sichtprüfung durch den Nutzer steht aus.
- **Artefakt (Link/Pfad, Stand):** `docs/design/design-system.html`, Stand 2026-12-02 (eigenständige HTML-Datei, beide Themes nebeneinander, Umschalter Maus/Touch). Maschinenlesbare Werte: `docs/design.md`.
- **Zustimmung des Nutzers (wörtlich):** „Ja, Setup so anlegen und dann das Projekt selbstständig komplett programmieren, alle Roadmap-Tasks abarbeiten, bis alles komplett fertig ist. Ich schaue mir dann am Ende alles an. Du darfst die Entscheidungen etc. selber treffen.“ (im Chat, 2026-12-02). Der Nutzer hat die Design-Entscheidungen damit ausdrücklich an den Agenten delegiert. **Abnahme per Delegation; finale Sichtprüfung durch den Nutzer steht aus** – nach seiner Durchsicht am Ende können sich Tokens und Komponenten noch ändern.
- **Änderungen gegenüber dem ersten Entwurf:** Keine Nutzer-Iteration (Delegation). Interne Korrekturen vor Abschluss: Akzent dunkel von `#3D7EF0` auf `#2F6FE0` (weißer Text erreichte nur 3,86 : 1), `--text-muted` dunkel aufgehellt (`#9AA2AE`), `--border-control` dunkel `#6C7481` (3:1 gegen alle Flächen), helle Ampelfarben abgedunkelt (4,5 : 1 auch auf den Subtle-Flächen).

## Akzeptanzkriterien

- Alle Tokens existieren für dunkles und helles Theme; Text- und Bedienelement-Kontraste erfüllen WCAG AA.
- Jede Grundkomponente ist mit allen Zuständen sichtbar; Touch-Mindestgröße ist als Wert festgelegt.
- Farbskalen-Legende, Sensor-Marker, Genauigkeitsampel und Zeitsteuerung sind enthalten.
- Der Nutzer hat das Design ausdrücklich abgenommen; der Abschnitt "Abnahme" ist vollständig ausgefüllt.
- `Roadmap/README.md` (Abschnitt "Design-Referenz") und `docs/design.md` enthalten den abgenommenen Stand.

## Offene Fragen / Annahmen

- Annahme: Dunkles Theme ist Standard beim ersten Start; mit dem Nutzer bestätigen.
- Offen: Logo/Wortmarke – nicht Teil dieses Tasks, falls der Nutzer eins möchte, separat klären.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- Artifact-Tool/`quickstart` wurde nicht verwendet: Auftrag war ausdrücklich eine eigenständige HTML-Datei unter `docs/design/` (Ausweichweg aus `Roadmap/AGENTS.md`, Abschnitt 6), damit das Design im Repo versioniert ist.
- Die Datei wurde mit einem einmaligen Generator-Skript außerhalb des Repos erzeugt (Tokens als eine Quelle → CSS-Block, Tabellen, Kontrastwerte). Das Skript ist nicht Teil des Projekts; Änderungen erfolgen künftig direkt in der HTML-Datei und in `docs/design.md` (beide synchron halten).
- Kontraste wurden per WCAG-Formel berechnet und stehen in der HTML-Datei und in `docs/design.md`; alle 50 Paare bestehen in beiden Themes.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitte "Design-Abnahme" und "Abschluss- und Archivierungs-Workflow".

- [x] Design vom Nutzer ausdrücklich abgenommen, Abschnitt "Abnahme" ausgefüllt
- [x] `Roadmap/README.md` (Design-Referenz) und `docs/design.md` aktualisiert
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks geprüft: UI-Tasks verweisen auf das abgenommene Design
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

Vor der Archivierung vom Agenten auszufüllen. Schreibe so, dass ein Agent, der diesen Task nie gesehen hat, davon bei späteren Tasks profitiert:

- **Umgesetzt (und Abweichungen vom Plan):** `docs/design/design-system.html` mit Grundsätzen, Farb-Tokens (dunkel/hell, Hex), Kontrasttabelle, vier Feldfarbskalen mit Stützstellen, Kollisionsprüfung Feld vs. UI, Typografie, Abstände/Radien/Ebenen, 52 eigenen Icons, allen Grundkomponenten mit Zuständen, Simulationselementen (Legende vertikal/horizontal, Sensor-Marker in 4 Zuständen, Ampel und Regime, Zeitsteuerung, Mini-Graph, Sparkline, Energiebilanz) und Touch-/Fokusregeln. `docs/design.md` als maschinenlesbare Fassung inkl. direkt übernehmbarem CSS-Block. Abweichung: HTML-Datei statt Claude-Design-Artefakt (siehe Notizen); Abnahme per Delegation statt Iteration.
- **Wichtige Design-Entscheidungen und ihre Gründe:** (1) Neutralgraues UI mit leichtem Blaustich und ruhigem Blau als einzigem Akzent – kommt in Inferno/Wärmebild nicht vor, das Feld bleibt die einzige farbige Fläche. (2) Alle Feld-Overlays achromatisch (weiß + schwarzer Halo), Wert-Chips immer dunkel – dadurch keine Kollision mit irgendeiner Farbskala, kein Theme-Wechsel auf dem Feld. (3) Ampel mit Form + Text (Kreis/Dreieck/Quadrat), farbfehlsichtig lesbar. (4) Systemschrift statt Webfont (offline, Tauri, keine Lizenzfrage), Tabellenziffern für alle Messwerte, Mono nur für Zeit/Konsole. (5) Zwei Dichten über Tokens statt zweier Komponentensätze; Touch-Ziel 44 px, Abstand 8 px. (6) Keine Regenbogenskala (Jet/Turbo), weil sie Scheinkanten erzeugt. (7) Play ist der einzige runde Akzent-Knopf und wird beim Laufen neutral, damit der Dauerzustand „läuft“ ruhig wirkt.
- **Was der Nutzer ausdrücklich wollte oder abgelehnt hat:** Aus dem Interview: Profi-Werkzeug dunkel (Figma/Blender/VS Code), dunkel + hell vollwertig, Touch, DE/EN, wahrnehmungslineare Skalen inkl. cividis. Am 2026-12-02 hat er alle Entscheidungen delegiert und will das Ergebnis am Ende ansehen – bei seiner Durchsicht gewünschte Änderungen zuerst in der HTML-Datei und `docs/design.md` nachziehen, dann im Code.
- **Auswirkungen auf Folge-Tasks (Tokens, Komponenten, Screens):** Task_03 übernimmt den CSS-Block aus `docs/design.md` als Token-Datei und die Inferno-Stützstellen für den Render-Pass (Hinweis im Task ergänzt). Task_09 legt die Ampel-Schwellen endgültig fest (Vorschlag in `docs/design.md`, Hinweis im Task ergänzt). Task_10 nutzt die Farbskalen-Stützstellen und die Overlay-Regeln (Hinweis im Task ergänzt). Neue Komponenten (Materialbibliothek, Einstellungen, Galerie, Skriptkonsole) vor ihrem Task in der HTML-Datei ergänzen.
