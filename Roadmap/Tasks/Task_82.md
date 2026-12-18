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
- Task-Testbefehl: beim Anlegen hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- keine (Empfehlungen oben übernehmen).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
