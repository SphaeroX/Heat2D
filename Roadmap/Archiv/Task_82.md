# Task_82: Kantenfang-Punkte verschieben, einfügen und löschen

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_82.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Beim Nachzeichnen mit **Kantenfang** (Task_77) lassen sich die gesetzten Ankerpunkte nachträglich **verschieben** – die angrenzenden Kantenwege werden live neu gesucht –, außerdem einfügen und löschen. Auftrag des Nutzers (2026-12-18): „Bei den Kantenfang haben wir ja einzelne Punkte, wo die dann quasi markiert werden. Vielleicht können wir die einzelnen Punkte auch noch verschieben, weil manchmal sind die nicht akkurat da, wo sie sein sollten.“

## Kontext & Abhängigkeiten

- **Task_77** (Kantenfang im Pfad-Werkzeug: Anker rasten per eigener Rast-Regel, Linien-Abschnitte folgen dem Live-Wire-Weg, Übernahme als Polygonzug), **Task_80** (Glättung der Kantenwege, Toleranz 1,5 px; Kurven als Polygonzug mit 0,25 px Sehnenfehler), **Task_72/73** (Zustand `pts`/`segs`/`segMode`, `pushPoint`, Rücktaste).
- **Vorbild:** „Nachfahren“ im Dialog „Bild nachzeichnen“ (Task_46): Anker anfassen und ziehen, auch nach dem Schließen, der Weg schnappt neu (`src/core/trace/livewire.ts`, `wireRing`; UI `TracePreview.svelte`). Bedienmuster übernehmen.
- Nach der Übernahme als Form greift die normale Knotenbearbeitung – deren Knoten sind aber die vielen Polygonpunkte des Kantenwegs, nicht die Anker. Deshalb muss das Korrigieren **vor** der Übernahme bequem sein.

## Umfang

1. **Anker verschieben, solange der Umriss offen ist:** Zeiger über einem Anker zeigt einen Ziehgriff; Ziehen verschiebt ihn (rastet wieder per Kantenfang, Alt = frei), die beiden angrenzenden Abschnitte werden live neu berechnet (Live-Wire bei Linien-Abschnitten mit Kantenfang, sonst gerade/Spline/Bogen wie gezeichnet). Klick ohne Ziehen auf einen Anker setzt keinen neuen Punkt (Ausnahme: Startpunkt schließt wie bisher – Ziehen am Startpunkt verschiebt ihn).
2. **Anker einfügen:** Doppelklick bzw. Klick mit Strg auf einen Abschnitt fügt dort einen Anker ein (Abschnitt wird geteilt).
3. **Anker löschen:** Anker anwählen (Klick) + Entf, oder Rechtsklick → Löschen; die Nachbarabschnitte werden verbunden und neu gesucht. Rücktaste nimmt weiterhin den zuletzt gesetzten Punkt zurück.
4. **Nach dem Schließen nachbearbeiten:** Empfehlung: Ist beim Schließen Kantenfang aktiv, bleibt der geschlossene Umriss als **Entwurf** mit Ankern sichtbar und weiter verschiebbar, bis der Nutzer mit Enter / Knopf „Übernehmen“ bestätigt oder ein anderes Werkzeug wählt (dann automatisch übernehmen); Esc verwirft wie bisher. Entscheidung (Entwurfsmodus ja/nein, Einstellung) im Task festhalten. Ohne Kantenfang bleibt das bisherige Schließen unverändert.
5. **Touch:** Anker mit größerer Trefferfläche (Fangweiten wie Task_77: Maus 6, Stift 8, Touch 12 px).
6. **Undo/Redo im Entwurf** (Strg+Z/Strg+Y) für Ankeroperationen, solange nicht übernommen.
7. Doku: `docs/user-guide.md`, `docs/user-guide.en.md` (Kürzeltabelle), `docs/design.md` (Ziehgriff, Entwurfsleiste).

## Research vorab

Keiner nötig (Muster aus Task_46 „Nachfahren“).

## Tests

- Controller-Unit: Anker ziehen → Anker an neuer Stelle, nur die zwei Nachbarabschnitte geändert, übrige Abschnitte bitgleich; Live-Wire-Abschnitt nach dem Verschieben liegt auf der synthetischen Sollkante (mittlerer Abstand ≤ 1 px); Alt-Ziehen ohne Fang; Einfügen teilt einen Abschnitt, Löschen verbindet; Klick auf Anker setzt keinen Punkt; Ziehen am Startpunkt verschiebt statt zu schließen; Entwurf nach dem Schließen: Anker verschiebbar, Enter übernimmt eine Form, Esc verwirft, Werkzeugwechsel übernimmt; Undo/Redo im Entwurf; Bild wird nie ausgewählt.
- E2E: synthetisches Fahrzeugbild, mit Kantenfang nachzeichnen, einen absichtlich falsch gesetzten Anker an die richtige Stelle ziehen, übernehmen, Fläche gegen Sollfläche (≤ 2 %).
- Lokale Abnahme (nicht im Repo) an den Nutzerfotos `C:\Users\MGasc\Pictures\Screenshots\Screenshot 2026-12-17 181755.png` und `…182548.png`: Dachpartie und Radunterseite durch Verschieben einzelner Anker korrigieren, Overlay ins Scratchpad.
- Task-Testbefehl: `npx vitest run tests/unit/ui/editor/path-anchors.test.ts tests/unit/ui/editor/path-magnet-anchors.test.ts tests/unit/ui/editor/path-magnet.test.ts tests/unit/ui/editor/path-magnet-smooth.test.ts tests/unit/ui/i18n` und `npx playwright test tests/e2e/path-anchors.spec.ts tests/e2e/path-magnet.spec.ts --project=app`

## Entscheidungen per Delegation

- **Anker bearbeitbar, solange der Kantenfang an ist** (offener Umriss) bzw. im Entwurf nach dem Schließen. Ohne Kantenfang verhält sich das Pfad-Werkzeug unverändert (Klicks neben Punkten setzen weiter Punkte) – so bleiben alle bisherigen Pfad-Tests und Bedienmuster gültig.
- **Entwurf nach dem Schließen: ja, ohne Einstellung – aber die Form wird beim Schließen sofort angelegt** (wie bisher, eine Undo-Stufe), ihre Anker bleiben danach als Entwurf sichtbar und verschiebbar; Änderungen erscheinen als Vorschau. Enter/„Übernehmen“/anderes Werkzeug übernimmt sie als **eine** weitere Undo-Stufe (`updateShape` + `transformShape`), Esc/„Verwerfen“ verwirft nur die Nachbearbeitung (Form bleibt wie geschlossen; Strg+Z danach entfernt die Form). Grund: Der Task_77-Unit-Test und das E2E `path-magnet.spec.ts` erwarten nach dem Schließen genau eine angelegte Form; ein reiner Entwurf ohne Form hätte bestehende Tests geändert (Regel: bestehende Tests nie ändern). Klicks neben Anker/Abschnitt im Entwurf tun nichts (kein versehentliches Übernehmen).
- **Klick auf Anker:** Start- und letzter Anker eines offenen Umrisses behalten ihr bisheriges Klickverhalten (Start schließt, letzter beendet, Umschalt-Klick auf den letzten = Wand); innere Anker werden angewählt. Ziehen ab 3 px (Touch 6 px) verschiebt jeden Anker, auch den Startpunkt; der Griffversatz bleibt (der Anker springt nicht unter den Zeiger).
- **Alt-Ziehen = Anker ohne Fang**, die angrenzenden Kantenwege bleiben Kantenwege (werden neu gesucht). Gerade/Spline/Bogen-Abschnitte bleiben, was sie waren.
- **Einfügen** mit Strg+Klick (offen und Entwurf), Doppelklick nur im Entwurf (im offenen Umriss schließt der Doppelklick weiterhin); nur auf Linien-Abschnitten (mit oder ohne Kantenweg), der Weg bleibt bitgenau, wo er war. Spline-/Bogen-Abschnitte: nicht unterstützt.
- **Löschen:** Entf bzw. Rechtsklick → „Punkt löschen“ (kleines Kontextmenü, `.menu`); zwei Linien werden zu einer (Kantenweg neu gesucht, wenn einer der beiden der Kante folgte), sonst gilt der Typ des folgenden Abschnitts; geschlossen bleiben ≥ 3 Anker (Hinweis). Rücktaste im offenen Umriss wie bisher (letzter Punkt), im Entwurf löscht sie den gewählten Anker; Entf/Rücktaste löschen im Entwurf nie die Form selbst.
- **Undo/Redo:** eigener Stapel je Umriss für jede Änderung des Umrisses, solange der Kantenfang an ist (Punkte setzen, Rücktaste, Ankeroperationen) bzw. im Entwurf; Strg+Z/Strg+Y greifen zuerst darauf, erst bei leerem Stapel das bisherige Verhalten (Umriss verwerfen + Szenen-Undo). Beim Schließen beginnt der Entwurf mit leerem Stapel.
- **Darstellung:** Anker als runde Ziehgriffe (`.ol-anchor`) über den quadratischen Wegpunkten, Auswahlrahmen der neuen Form im Entwurf ausgeblendet, Entwurfsleiste mit Übernehmen/Verwerfen ersetzt Hinweis und Wand-Gruppe (Details `docs/design.md`).

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

- **Kern:** `src/ui/editor/anchors.ts` (rein, ohne DOM): `DraftPoint` (`wire`, neu `edge` = der in diesem Anker endende Linien-Abschnitt folgt der Kante; Startpunkt eines geschlossenen Umrisses = Schließkante), `toSections`/`fromSections` (bitgleich), `moveAnchor` (nur zwei Nachbarabschnitte; der folgende wird vom festen Nachbarn aus gesucht und umgedreht, damit beim Ziehen beide Wegekarten-Quellen fest bleiben), `insertAnchor`, `deleteAnchor`. `polygonClick` setzt `edge` beim Live-Wire-Abschnitt (auch wenn der Weg gerade geglättet wurde), die Schließkante setzt `edge` am Startpunkt.
- **Controller:** `down`/`up`/`doubleClick`/`removeLastPoint` laufen über `trackAnchors` (Rückgängig-Stapel nur bei Kantenfang/Entwurf); Pfad-Klicks über `pathDown` (vorher im `switch`), damit Klicks auf Start-/Endanker nachgespielt werden können. `edgeWire` = `magnetWire` ohne Schalter. Entwurf: `draft = { id, outline, changed }`, Vorschau über `placeCommand`, `setTool` übernimmt, `cancel` verwirft, `busy` ist im Entwurf true, `drawingPath` false.
- **Leistung:** Ziehen eines Ankers zwischen zwei Kantenwegen ≈ 3 ms je Mausbewegung (640 × 260, Node); der einfache LiveWire-Zwischenspeicher in `EdgeSnapper` (eine Quelle) reicht dank Umdrehen.
- **Testfallen:** Ein Umriss aus wenigen Dachpunkten lässt sich mit Kantenfang oft nicht schließen (der Kantenweg zurück läuft über den gezeichneten Zug → nicht einfach → kein Schließen, Klick setzt einen Punkt). Für Schließ-Tests den ganzen Umriss ums Auto (`CAR`) nehmen. Eingefügte Anker liegen auf dem geglätteten Weg (≤ 1,5 px neben der Sollkante, nicht ≤ 1 px).
- **Lokale Abnahme** (Nutzerfotos, nicht im Repo; Skripte `…\scratchpad\t82\accept82.mjs`, `eval82.mjs`, Ergebnis `abnahme82.txt`, Overlays `t82_*_overlay.png` grün = Referenz aus Task_79, magenta = Form): Nachzeichnen mit Kantenfang ohne Alt-Klicks, Schließen, dann im Entwurf Anker mit > 1,5 px Abstand auf die Referenz ziehen (Alt) und an den schlechtesten Wegstellen per Strg+Klick einfügen und ziehen (je 12×), Übernehmen:
  - Foto 181755 (Kombi): vorher d̄ 1,79 px, max 14,9 px, 23,7 % > 3 px → nur Ziehen (rastend) d̄ 1,24 / max 9,2 → Ziehen mit Alt d̄ 0,90 / max 6,1 → mit Einfügen **d̄ 0,58 px, max 3,8 px, 0,5 % > 3 px**.
  - Foto 182548 (Kleinbus): vorher d̄ 1,94 px, max 12,2 px, 25,6 % > 3 px → nur Ziehen d̄ 1,42 / max 10,8 → Alt + Einfügen **d̄ 0,65 px, max 3,2 px, 0,2 % > 3 px**.
  - Dach und Radunterseiten: rastendes Ziehen allein hilft dort wenig (der Weg bevorzugt weiter die Fensterkante bzw. den Felgenrand); Alt-Ziehen plus ein, zwei eingefügte Anker je Problemstelle korrigieren sie.
- **Bekannt, nicht von Task_82:** `tests/unit/ui/theme/design-copy.test.ts` „Block Konturauswahl und Nachfahren (Task_46)“ ist seit Task_78 (Commit cdd4d0f, CSS für den KI-Status im Trace-Block ohne Gegenstück in `docs/design/haupt-editor.html`) rot – vor dem nächsten Push beheben (Design-Kopie nachziehen, Freigabe des Nutzers).
- **Folgeideen:** Alt-Ziehen optional mit geraden Nachbarabschnitten; Einfügen auf Spline-/Bogen-Abschnitten; Ankerbearbeitung auch ohne Kantenfang; nach dem Übernehmen „Anker bearbeiten“ wieder öffnen (Anker in der Form merken).
