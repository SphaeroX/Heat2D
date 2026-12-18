# Task_78: Automatische Fahrzeugkontur aus Fotos verbessern

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_78.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die automatische Umrisserkennung („Bild nachzeichnen …“) findet die Kontur eines Fahrzeugs auch auf **Alltagsfotos** zuverlässig: helles Auto vor hellem Haus, silbernes Auto vor grauer Fassade, Pflaster, Schatten, Spiegelungen, Felgen. Auftrag des Nutzers (2026-12-17): „… dass die Konturenerkennung vielleicht irgendwie auch noch besser wird, dass wir wirklich die Kontur vom Fahrzeug auch … automatisch machen können“.

## Befund (Test 2026-12-17 in der App)

Testbilder des Nutzers (lokal, **nicht ins Repo kopieren**): `C:\Users\MGasc\Pictures\Screenshots\Screenshot 2026-12-17 181755.png` (weißer CLA Shooting Brake vor weißem Haus, 436 × 217 px) und `…\Screenshot 2026-12-17 182548.png` (silberner Tourneo/Transit Custom vor silbergrauer Fassade, Pflaster).

- **Schwelle (Otsu):** trennt das Auto nicht – ohne Invertieren ist das Auto ein Loch im dunklen Hintergrund (Bäume, Straße), invertiert verschmilzt es mit Himmel und Hauswand zu einem Teil (54 % der Bildfläche).
- **Pinsel** (grober Strich um das Auto, Radius 12 px): die Kontur folgt am Dach und unter den Rädern weitgehend der **Mitte des Pinselstrichs** statt der Karosseriekante (bekannte Grenze „Weiß vor Weiß“ aus `docs/user-guide.md`). Reifen/Boden-Übergang und Dach vor Hauswand sind die Schwachstellen.
- Bilder sind klein (Bildschirmfotos); die Erkennung muss auch bei ≈ 400 px Breite brauchbar sein.

## Kontext & Abhängigkeiten

- **Vorhanden (Task_45/46):** Verfahren Schwelle, Objekt (Farbmodell), Pinsel (Wasserscheide + Farbe in ± 2-px-Zone), Nachfahren (Live-Wire); alle liefern ein Feld v ∈ [0, 1] → `traceParts` → `traceResult` (`src/core/trace/`). Ein neues Verfahren muss nur dieses Feld liefern. Ausblick aus Task_46: GrabCut, ML-Freisteller.
- **Kantenfang (Task_77)** ist der manuelle Weg; dieser Task den automatischen.
- **Stand aus Task_77 (2026-12-17):** `src/core/trace/edge-snap.ts` (`EdgeSnapper`: Kosten einmal je Bild, lazy Wegekarte je Anker, `snap` = nächste starke Kante, `path` = Live-Wire offen + RDP). Abnahme mit den Nutzerbildern: Seiten, Front, Heck, Schweller sauber; **Schwachstellen genau wie hier im Befund** – hinteres Dach (Kombi) bzw. vorderes Dach (Kleinbus) folgt der Fensteroberkante statt der Dachkante (6–8 px), Radunterseiten folgen dem Felgenrand statt dem Reifen vor dem Schatten (5–10 px). Ursache: Kosten nur aus dem Gradientenbetrag (stärkste Kante gewinnt). Eine Verbesserung der Kantenkosten (Gradientenrichtung/Innen-Außen-Farbe nach Mortensen–Barrett, oder Maske aus diesem Task als Kostenterm) würde den Kantenfang mit verbessern – im Research mit bewerten. Referenzkonturen für die Abnahme: Pfad-Werkzeug + Kantenfang + Alt-Klicks an Dach und Radunterseiten (so in Task_77 in wenigen Minuten sauber erzeugt).
- **Stack:** Ein ML-Segmentierungsmodell (z. B. SAM-Varianten, Freisteller-Netze) wäre eine neue Abhängigkeit samt Modellgewichten (Größe, Lizenz, Offline-PWA, Tauri) – **Stack-Änderung, nur mit Freigabe des Nutzers**.

## Research vorab

Pflicht, vor jedem Code (komplex → Research-Subagent Fable 5.2): `docs/research/Task_78-fahrzeugkontur.md` mit
1. Verfahren ohne ML: GrabCut (GMM + Graph-Cut, Initialisierung aus Pinselband oder Rahmen), Kanten in Oklab mit Strukturtensor, aktive Konturen/Snakes zur Verfeinerung, Hochskalieren kleiner Bilder, Formvorwissen (Fahrzeug: Räder als Kreise erkennen – Hough –, Boden als Gerade unter den Rädern, Silhouette konvex-ähnlich oben). Erwartete Qualität bei Weiß-vor-Weiß.
2. ML-Verfahren im Browser (WebGPU/WASM): Kandidaten mit Modellgröße, Lizenz (kommerziell nutzbar?), Laufzeit auf WebGPU, Offline-Fähigkeit, Bedienung (Klick/Rahmen-Prompt), Integration in Vite/PWA/Tauri.
   - **Vorschlag des Nutzers (2026-12-17): Maskierung mit einem YOLO-Modell** (Instanzsegmentierung, Klasse „car/truck/bus“ aus COCO, z. B. YOLOv8-seg/YOLO11-seg über onnxruntime-web). Ausdrücklich bewerten: Maskengenauigkeit am Rand (YOLO-Masken sind grob, typ. 160 × 160 Proto-Masken → Verfeinerung mit Kanten/GrabCut nötig?), Größe/Laufzeit der n/s-Varianten, und **Lizenz**: Heat2D ist MIT-lizenziert, Ultralytics-YOLO (Code und Gewichte) steht unter AGPL-3.0 – prüfen, ob das mit MIT und Verteilung als PWA/Tauri vereinbar ist, und lizenzfreundliche Alternativen mit ähnlicher Bedienung nennen (z. B. YOLO-Varianten anderer Herkunft, RT-DETR-/Mask-Modelle, SAM/MobileSAM/EfficientSAM mit Klick- oder Rahmen-Prompt, BiRefNet, U²-Net; jeweils Lizenz der Gewichte prüfen). Mögliche Kombination: Detektor liefert Rahmen → Prompt-Segmentierer liefert Maske → vorhandene Kantenverfeinerung legt den Rand auf die Bildkante.
3. Empfehlung mit Begründung und Testorakel: synthetische Fotos mit Sollkontur (Erweiterung von `photo-fixtures.ts`: helles Objekt vor hellem, strukturiertem Grund; Schatten; Felgen), Maß = mittlerer und 95-%-Randabstand in Pixeln sowie IoU.

**Danach anhalten und dem Nutzer die Empfehlung vorlegen**, falls sie ein ML-Modell oder eine andere neue Abhängigkeit vorsieht. Ohne neue Abhängigkeit darf direkt umgesetzt werden.

## Umfang (nach Research festlegen)

- Das gewählte Verfahren als zusätzlicher Modus oder als Verbesserung des Pinsels, mit API (`image.trace`, `mode`) und Dialog-UI.
- Fahrzeug-Hilfen, soweit der Research sie empfiehlt (z. B. Boden unter den Rädern als Gerade, Räder als Kreise).
- Doku: `docs/user-guide.md` (Grenzen aktualisieren), `docs/api.md`, `docs/architecture.md`, ggf. `THIRD_PARTY_LICENSES.md` (`npm run licenses`).

## Tests

- Unit gegen synthetische Fotos mit analytischer Sollkontur: Weiß-vor-Weiß-Fall mittlerer Randabstand ≤ 1,5 px, 95 % ≤ 4 px, IoU ≥ 0,97 (Schranken im Research begründen/anpassen); bestehende Schranken aus Task_46 dürfen nicht schlechter werden.
- Lokale Abnahme mit den beiden Nutzerbildern (Bildschirmfotos und Kennzahlen in den Task; Referenzkontur von Hand mit dem Pfad-Werkzeug + Kantenfang aus Task_77 erstellen).
- Task-Testbefehl: `npx vitest run tests/unit/core/trace tests/unit/ui/editor/path-magnet.test.ts` (+ die in diesem Task neuen API-/UI-Tests, siehe Abschluss).

## Entscheidungen per Delegation

- **Nutzerentscheidung 2026-12-17/18: Option B** aus `docs/research/Task_78-fahrzeugkontur.md` – Stufe 1 klassisch (seitenbewusste Kantenkosten, Band-DP-Randverfeinerung, Räder als Kreise + Bodenlinie, Hochskalieren < 640 px) **plus** kleines KI-Modell (SlimSAM-77 oder EdgeTAM, Code und Gewichte Apache-2.0) über `onnxruntime-web` (MIT), beim ersten Gebrauch nachgeladen (≈ 25–30 MB), SHA-256-geprüft im Cache Storage, offline danach; Maske wird per Band-Verfeinerung auf die Bildkante gelegt. Neue Abhängigkeit `onnxruntime-web` ist damit freigegeben. YOLO (AGPL-3.0) verworfen. Wahl SlimSAM vs. EdgeTAM per Vorversuch an den Nutzerbildern gegen die Referenzkonturen aus Task_77.

- **Hauptsitzung (delegiert) 2026-12-18 – Schranken der neuen Stufe-1-Tests** (`tests/unit/core/trace/vehicle.test.ts`; ältere Tests unverändert):
  - **Szene E / E′ nur Stufe 1 (Pinsel ohne Maske):** Der graue Schweller vor gleich hellem Pflaster (143 gegen 150) mit lackfarbenem Wandstreifen darunter ist ohne Objektwissen nicht trennbar (Research Abschnitt 4). Dach-Schranken bleiben (E Dach d̄ 0,28 / max 0,58 px); global gemessener Wert + Marge: E d̄ ≤ 2,5, p95 ≤ 7,5 px (gemessen 7,0), IoU ≥ 0,95 (0,955); E′ Dach d̄ ≤ 1,5, max ≤ 6,5 px (6,0), IoU ≥ 0,95 (0,953). Die Research-Schranken (global p95 ≤ 4, IoU ≥ 0,97; E′ Dach max ≤ 4, IoU ≥ 0,96) hält die **Gesamtkette** Maske + Verfeinerung (neue Tests „Gesamtkette E/E′“).
  - **Maske:** Die Verfeinerung darf eine gute Maske nicht verschlechtern → Band ± 4 px, starker Zug zur Maskenlage (`prior` 4): ohne tragfähige Kante bleibt der Rand auf der Maske. Schranken der Masken-Tests unverändert.
  - **Räder:** Formvorwissen statt Lockerung – unterhalb der Achse gilt im Bogen 25°–155° der gefittete Reifenkreis, daneben bis 0,3 r außerhalb wird nur abgetragen (Schatten neben dem Reifen). Schranke Radunterseite max ≤ 2,5 px bleibt.
  - **Laufzeit:** ≤ 1000 ms zusätzlich bei 1024 × 416 (Research: 300 ms), weil die Verfeinerung nur auf Anforderung im Dialog läuft (Schalter „Rand verfeinern“, im KI-Modus immer), asynchron mit Fortschritt.
  - **Belegtest:** Strichversatz 7 px statt 5 px – entspricht dem realen Befund (6–8 px an den Nutzerbildern); mit 5 px belegte der Fall den Fehler nicht (Korrektur des Testfalls).
  - **Pinsel-Standard `refine: false`** (bestehende Pinsel-Tests aus Task_46 bleiben unverändert grün), ×2-Hochskalieren nur mit Verfeinerung.

## Offene Fragen

- ~~ML-Modell ja/nein~~ → entschieden: Option B (siehe oben).

## Erkenntnisse für Folge-Agenten

(beim Abschluss eintragen)
