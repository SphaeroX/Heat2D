# Task_79: Beispielprojekt „Kombi gegen Kleinbus im Windkanal“ (A/B-Vergleich)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_79.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Ein neues Galerie-Beispiel mit Varianten zeigt zwei reale Fahrzeugsilhouetten im Windkanal als **A/B-Studie**: Variante A ein Kombi (Shooting Brake, flaches Heck), Variante B ein Kleinbus (Van, hohes, steiles Heck). Vergleich von Nachlauf, Wirbeln und Wärmeabfuhr eines warmen Motorraums. Auftrag des Nutzers (2026-12-17): „Wenn das mit dem CLA und so Tourneo geklappt hat, können wir die Autos so als Beispiel A-B-Studie vielleicht noch mit reinnehmen.“

**Bedingung:** Nur umsetzen, wenn die Konturen aus den Nutzerfotos mit Task_77 (Kantenfang) oder Task_78 (automatisch) sauber gelingen. Gelingt das nicht, Task mit Begründung im Abschnitt „Ergebnis“ als „nicht umgesetzt“ abschließen und dem Nutzer melden.

## Kontext & Abhängigkeiten

- **Stand aus Task_77 (2026-12-17):** Bedingung für den manuellen Weg **erfüllt mit Nacharbeit**: Mit Kantenfang allein liegen Dach (Weiß/Silber vor hellem Grund) und Radunterseiten nicht sauber (5–10 Bildpixel daneben), mit **Alt-Klicks** an diesen Stellen gelingen beide Silhouetten rundum auf ≈ 1–2 Bildpixel (Kombi 70, Kleinbus 92 Knoten). Empfehlung: Konturen so erzeugen (Bild sperren, heranzoomen, P, M, Alt an Dach und Rädern; Radunterseiten besser als Bogen A), danach vereinfachen. Ergebnis von Task_78 abwarten ist nicht nötig.
- **Stand aus Task_78 (2026-12-18):** Bedingung für den automatischen Weg **erfüllt**: „Bild nachzeichnen“ → **KI (ein Klick)**, Klick aufs Auto → IoU ≈ 0,96 gegen die Referenzkontur, mittlerer Randabstand 1,6 px (CLA) bzw. 2,4 px (Tourneo); Ausreißer an Antenne (Tourneo-Dach bis 11 px), Spiegel und Reifen vor dunklem Schatten (bis 8 px) mit Pfad-Werkzeug + Kantenfang nacharbeiten. Modell lädt beim ersten Gebrauch (≈ 21 MB, Internet nötig).
- **Hängt ab von Task_76–78.** Quellbilder (lokal, **nicht ins Repo**): `C:\Users\MGasc\Pictures\Screenshots\Screenshot 2026-12-17 181755.png` (weißer Mercedes CLA Shooting Brake) und `…\Screenshot 2026-12-17 182548.png` (Ford Tourneo/Transit Custom).
- **Ins Repo kommt nur die Geometrie** (Pfadformen der Silhouette), kein Foto, keine Marken- oder Modellnamen in Titel, Text, Formnamen oder Dateinamen (generisch „Kombi“ / „Kleinbus“; Grenze aus `AGENTS.md`: keine Fremdinhalte übernehmen). Silhouette vereinfachen (z. B. Detail/Höchstknoten), Fenster und Felgen nicht als eigene Körper.
- **Maßstab:** reale Länge über Task_76 (in der App „Maßstab …“ der Vorlagen-Leiste bzw. per Skript `image.scale` mit den Radmitten; Bezugsmaß Radstand: Kombi ≈ 2,73 m, Kleinbus lang ≈ 3,30 m – Werte im Research gegen Herstellerdaten prüfen und mit Quelle in den Task) – oder, wie beim bestehenden Beispiel „Auto im Windkanal“, als Modell im Windkanal-Maßstab (30–50 cm) mit begründeter Reynolds-Zahl. Entscheidung festhalten.
- **Vorbilder:** Beispiel `auto-windkanal.json` (Szene) und die Projekt-Beispiele in `src/core/project/examples/` (Format `heat2d-project` v1, Task_56; Galerie-Eintrag mit `project`).

## Umfang

1. Konturen beider Fahrzeuge mit den neuen Werkzeugen erzeugen, auf gleiche Bodenlinie und gleichen Abstand zum Einlass setzen.
2. Projektdatei mit zwei Varianten (A Kombi, B Kleinbus), identische Kanal-, Strömungs- und Motorwärme-Einstellungen; Sensoren (z. B. Thermometer im Nachlauf, Volumenstrom, Wärmestrom am Motorraum) in beiden Varianten an vergleichbaren Stellen.
3. Galerie-Eintrag in der Kategorie „Varianten und Optimierung“ (de/en Titel und Text, Badge „2 Varianten“), `docs/user-guide.md` (Beispielliste).
4. Plausibilität: Der Kleinbus zeigt den größeren Nachlauf und die stärkere Ablösung am Heck; das in Text und Test festhalten, ohne absolute Widerstandsbeiwerte zu behaupten (2D-Schnitt ≠ 3D-Auto, Hinweis im Beispieltext).

## Tests

- Unit: Projektdatei lädt und validiert, beide Varianten haben gleiche Einstellungen bis auf die Fahrzeugform (Vergleich über die vorhandene Änderungsliste „Änderungen gegenüber A“), Fahrzeugflächen und Längen gegen die im Task notierten Werte (±1 %).
- Galerie-Test analog zu den bestehenden Projekt-Beispielen.
- Lokale Sichtprüfung: beide Varianten rechnen, Bildschirmfoto der Vergleichsansicht in den Task.
- Task-Testbefehl: beim Anlegen hier eintragen.

## Entscheidungen per Delegation

(beim Abarbeiten eintragen)

## Offene Fragen

- keine (bei Misserfolg der Konturen: nicht umsetzen, melden).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
