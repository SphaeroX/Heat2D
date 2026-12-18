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
- Task-Testbefehl: `npx vitest run tests/unit/gallery/vehicle-ab.test.ts tests/unit/gallery/project-examples.test.ts tests/unit/gallery/gallery.test.ts` und `npx vitest run --project browser tests/browser/ui/vehicle-ab.test.ts` (GPU, ≈ 50 s).

## Entscheidungen per Delegation

- **Konturen (Bedingung erfüllt):** Ausgang sind die Referenzkonturen aus der Abnahme Task_77/78 (Kantenfang `EdgeSnapper` zwischen gesetzten Ankern, Alt-Anker an Dach und Rädern; die KI-Maske aus Task_78 liegt mit IoU ≈ 0,96 daneben). Daraus von Hand **glatte Pfade** mit dem Pfad-Werkzeug-Kern (`pathFromSegments`, Task_72/73): Geraden für Schweller, Heckklappe und flache Dachpartien, Hobby-Splines für Front, Haube, Dach und Heckrundungen, Kreisbögen (durch den Aufstandspunkt) für die Räder; Antenne, Außenspiegel und Reifenschatten weggelassen, gemeinsame Bodenlinie y = 0, gleicher Abstand der Front zum Einlass (0,30 m). Fenster und Felgen keine eigenen Körper. Nachtrag des Nutzers (glatt, keine Zacken) damit umgesetzt.
- **Glätte und Abweichung (Bildpixel der Fotos, gegen die Referenzkontur, Bildunterkante ausgenommen):** Kombi **24 Knoten**, Abweichung Mittel **1,35 px**, p95 5,2 px, max 7,8 px; Kleinbus **23 Knoten**, Mittel **1,34 px**, p95 4,6 px, max 8,2 px. Die Maxima liegen an den Reifenflanken (Kreis statt der im Foto leicht elliptischen Räder) und an den weggelassenen Spiegeln/Antenne. Knicke (Tangentensprung > 1°): Kombi 6, Kleinbus 9 (Haube/Scheibe, Heckkante, Radläufe); Unit-Test prüft ≤ 40 Knoten, Stücke ≥ 2 mm, ≤ 10 Knicke, Linienzug ohne Richtungssprung > 15° außerhalb der Knicke.
- **Maßstab: Windkanalmodell 1:20** (wie das bestehende Auto-Beispiel), nicht Realgröße: Bei 30 m/s und 5 m Länge wäre Re ≈ 10⁷ – mit 2D-Laminarlöser auf 1,25-mm-Gitter nicht darstellbar. Länge und Höhe sind **getrennt auf Herstellermaße** skaliert, weil die Fotos nicht verzerrungsfrei sind (Länge/Radstand im Kombi-Foto 1,53 statt 1,72): Kombi Länge 4,692 m, Höhe 1,433 m, Radstand 2,729 m (ADAC-Autokatalog, Facelift 2023–2025, Herstellerangaben); Kleinbus Länge 5,050 m, Radstand 3,100 m (Hersteller-Maßblatt Preisliste 04/2024, L1), Höhe 1,958 m (ADAC-Autokatalog, L1). Modell: Kombi **0,2339 m × 0,0716 m, Fläche 0,011766 m²**; Kleinbus **0,2524 m × 0,0971 m, Fläche 0,018738 m²** (Testwerte ±1 %).
- **Kanal und Strömung:** Gebiet 1,2 m × 0,4 m, Gitter 960 × 320 (Δx = 1,25 mm, Motorraum 11,2 Zellen dick), Versperrung Kleinbus 24 %. Einlass 0,10 m/s → Re_L ≈ 1700 (Kleinbus, ν = 1,506·10⁻⁵ m²/s), Re_H ≈ 640. **Auftrieb aus** (Schwerkraft 0): Erster Versuch mit Erdschwere (0,08 m/s, Motor 80 °C) gab Ri = gβΔT·H/U² ≈ 30, die Motorfahne trieb die Strömung (u_max 0,3 m/s statt 0,08) – auf der Straße ist Ri ≈ 0, die Wärme wird nur mitgetragen. Motorraum fest 80 °C (Edelstahl) im Aluminiumkörper; Lauf „Dauer 20 s, Interaktiv“ (≈ 2 Durchströmzeiten hinter dem Fahrzeug). GPU-Wandzeit beider Varianten zusammen ≈ 50 s (Vitest-Browser, echte GPU), Ampel „ok“ (Auflösung 11,2 Zellen, Zeitschritt, Bilanz < 0,001 %).
- **Sensoren:** U1 Anemometer über dem Dach (x = 0,45 m, y = 0,15 m), T1 Thermometer im Nachlauf (x = 0,65 m, y = 0,03 m), V1 Volumenstrom durch die senkrechte Linie im Nachlauf 0–15 cm (x = 0,65 m). Ein Anemometer **im** Nachlauf war ungeeignet (Betrag im schwankenden Ablösegebiet) und wurde nach oben verlegt.
- **Plausibilität (GPU-Lauf, Mittel der zweiten Hälfte):** V1 Kombi 0,0098 m²/s, Kleinbus 0,0068 m²/s (−30 %: größerer Nachlauf/Ablösung am steilen Heck); U1 Kombi 0,134 m/s, Kleinbus 0,156 m/s (+16 %: Verdrängung über dem höheren Dach); T1 Kombi 22,5 °C, Kleinbus 21,1 °C (nicht behauptet). Keine absoluten cw-Werte; Beispieltext nennt 2D ≠ 3D und Re.
- **Galerie-Eintrag:** Kategorie „Varianten und Optimierung“, `gpu: true`, Badge „2 Varianten“. Die Karte zeigt wie alle Strömungsbeispiele das Badge „WebGPU“ mit Hinweis (`gpu: true`, `GalleryDialog.svelte`); geprüft im Unit-Test und in der App.
- **Bildschirmfoto:** `docs/screens/task79-kombi-kleinbus.png` (Vergleichsansicht nach „Alle rechnen“, keine Nutzerfotos).

## Angepasste bestehende Tests

Freigabe des Nutzers am 2026-12-18 (gewählte Option „Tests anpassen“). Begründung: Die Tests zählen die Galerie fest auf; das vom Nutzer beauftragte zusätzliche Beispiel macht sie zwangsläufig rot, an der Prüfabsicht ändert sich nichts.

1. `tests/unit/gallery/gallery.test.ts`: Obergrenze `GALLERY.length` 20 → 25 (Testname „10–25 Szenen“).
2. `tests/unit/gallery/project-examples.test.ts`, „Kategorie … mit den fünf Beispielen“: Kategorie-Liste und Projektliste um `kombi-kleinbus` ergänzt.
3. und 4. Gleiche Datei, „Jede Variante erfüllt die Galerie-Regeln“ (ohne Strömung, 100 f64-Schritte): gilt nur noch für Beispiele mit `gpu: false`; das Strömungsbeispiel prüfen `vehicle-ab.test.ts` (Materialien, Zellen) und die GPU-Smoke-Tests (`gallery-projects.test.ts`, `vehicle-ab.test.ts`).
5. `tests/e2e/gallery.spec.ts`: `toHaveCount(20)` → 21.

## Ergebnis

Umgesetzt. Task-Tests grün: `npx vitest run tests/unit/gallery/vehicle-ab.test.ts tests/unit/gallery/project-examples.test.ts tests/unit/gallery/gallery.test.ts` 75/75; Browser (GPU) `tests/browser/ui/vehicle-ab.test.ts`, `gallery-projects.test.ts`, `gallery.test.ts` 17 + 23 grün; E2E `npx playwright test tests/e2e/gallery.spec.ts --project app` 1/1; `npm run check` 0 Fehler; Biome auf den geänderten Dateien sauber. Sichtprüfung in der App (Playwright, echte GPU): Galerie → Öffnen → Vergleich → Alle rechnen (≈ 56 s), Bildschirmfoto `docs/screens/task79-kombi-kleinbus.png`.

## Erkenntnisse für Folge-Agenten

- **Glatte Silhouetten von Hand:** `pathFromSegments` mit Geraden, Hobby-Splines (`smooth` an den Übergängen) und Bögen über drei Punkte (Rad: hinterer Schwellerpunkt → Aufstandspunkt (cx, 0) → vorderer Schwellerpunkt) reicht für ≈ 24 Knoten bei Ø 1,3 px. Hülle danach mit `pathLocalBox`/`mapPath` exakt an Front und Boden legen und auf 1 µm runden. Ein Glätte-Maß als Vorlage für Task_80 steht in `vehicle-ab.test.ts`.
- **Fotos sind nicht verzerrungsfrei:** Länge/Radstand im Kombi-Foto 1,53 statt 1,72 (Hersteller). Länge und Höhe getrennt auf Herstellermaße skalieren; Räder dann als Kreis mit mittlerem Radius.
- **Auftrieb im langsamen Modell:** Bei 0,08 m/s und 80-°C-Motor ist Ri ≈ 30, die Motorfahne treibt die Strömung (u_max 0,3 m/s). Für Fahrtwind-Vergleiche Schwerkraft 0.
- **Sensoren im Nachlauf:** Ein Anemometer misst nur den Betrag und schwankt im Ablösegebiet – für den Nachlauf-Vergleich taugt ein Volumenstrom über eine senkrechte Linie (V1) viel besser.
- **Aluminiumkörper mit fester Motortemperatur** speichert anfangs zehntausende W/m („Zugeführt“ in der Bilanz); abgeführt werden nur wenige W/m. Für Wärmeabfuhr-Vergleiche wäre ein hohler bzw. schlecht leitender Körper mit Kühler an der Oberfläche besser.
- **Projekt-JSON und Biome:** nach `HEAT2D_WRITE_EXAMPLES=1` die Datei mit `npx biome format --write` nachformatieren (siehe README).
- **Sichtprüfung:** Der eingebaute Browser-Bereich drosselt verborgene Tabs (Lauf bleibt bei wenigen Schritten stehen); kopfloses Playwright mit `--use-angle=d3d11 --disable-dawn-features=use_dxc` gegen den Dev-Server funktioniert (Skript `…\scratchpad\t79\shot.mjs`).
- **Mangel (nicht behoben):** Die Achsbeschriftungen der Sensorkurven in der Vergleichsansicht zeigen ungerundete Zahlen (z. B. „0,128455892205238 … 0,157901391386986“, „t 0 … 19,9958538764622 s“) – sollten auf sinnvolle Stellen gerundet werden.
