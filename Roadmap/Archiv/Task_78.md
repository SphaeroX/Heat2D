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
- Task-Testbefehl: `npx vitest run tests/unit/core/trace tests/unit/ui/editor/path-magnet.test.ts tests/unit/ui/sam tests/unit/api/trace-ai-api.test.ts tests/unit/api/trace-api.test.ts tests/unit/api/api-doc.test.ts tests/unit/ui/i18n`

## Entscheidungen per Delegation

- **Nutzerentscheidung 2026-12-17/18: Option B** aus `docs/research/Task_78-fahrzeugkontur.md` – Stufe 1 klassisch (seitenbewusste Kantenkosten, Band-DP-Randverfeinerung, Räder als Kreise + Bodenlinie, Hochskalieren < 640 px) **plus** kleines KI-Modell (SlimSAM-77 oder EdgeTAM, Code und Gewichte Apache-2.0) über `onnxruntime-web` (MIT), beim ersten Gebrauch nachgeladen (≈ 25–30 MB), SHA-256-geprüft im Cache Storage, offline danach; Maske wird per Band-Verfeinerung auf die Bildkante gelegt. Neue Abhängigkeit `onnxruntime-web` ist damit freigegeben. YOLO (AGPL-3.0) verworfen. Wahl SlimSAM vs. EdgeTAM per Vorversuch an den Nutzerbildern gegen die Referenzkonturen aus Task_77.

- **Hauptsitzung (delegiert) 2026-12-18 – Schranken der neuen Stufe-1-Tests** (`tests/unit/core/trace/vehicle.test.ts`; ältere Tests unverändert):
  - **Szene E / E′ nur Stufe 1 (Pinsel ohne Maske):** Der graue Schweller vor gleich hellem Pflaster (143 gegen 150) mit lackfarbenem Wandstreifen darunter ist ohne Objektwissen nicht trennbar (Research Abschnitt 4). Dach-Schranken bleiben (E Dach d̄ 0,28 / max 0,58 px); global gemessener Wert + Marge: E d̄ ≤ 2,5, p95 ≤ 7,5 px (gemessen 7,0), IoU ≥ 0,95 (0,955); E′ Dach d̄ ≤ 1,5, max ≤ 6,5 px (6,0), IoU ≥ 0,95 (0,953). Die Research-Schranken (global p95 ≤ 4, IoU ≥ 0,97; E′ Dach max ≤ 4, IoU ≥ 0,96) hält die **Gesamtkette** Maske + Verfeinerung (neue Tests „Gesamtkette E/E′“).
  - **Maske (Befund „Maske E p95 11,8“ war ein echter Fehler):** Die Verfeinerung darf eine gute Maske nicht verschlechtern → schmales Band ± 3 px, Zug zur Maskenlage `prior` 6 und ruhigerer Rand `smooth` 4 (`src/core/trace/mask.ts`): ohne tragfähige Kante bleibt der Rand auf der Maske. Prior 12 hielt die synthetischen 3-px-Verschiebungen (Szene H, Gesamtkette) nicht; 6/4/3 hält alle Masken- und Kettentests und ist an den Nutzerfotos nahezu neutral. Schranken der Masken-Tests unverändert. Zwei echte Fehler dabei behoben (je mit Test): Konturen kürzer als das Stichprobenfenster (negativer Modulo) und Masken bis an den Bildrand (Stationen ohne gültigen Versatz → Kontur verworfen; jetzt bleibt die Startkontur).
  - **Räder:** Formvorwissen statt Lockerung – unterhalb der Achse gilt im Bogen 25°–155° der gefittete Reifenkreis, daneben bis 0,3 r außerhalb wird nur abgetragen (Schatten neben dem Reifen). Schranke Radunterseite max ≤ 2,5 px bleibt.
  - **Laufzeit:** ≤ 1000 ms zusätzlich bei 1024 × 416 (Research: 300 ms), weil die Verfeinerung nur auf Anforderung im Dialog läuft (Schalter „Rand verfeinern“, im KI-Modus immer), asynchron mit Fortschritt.
  - **Belegtest:** Strichversatz 7 px statt 5 px – entspricht dem realen Befund (6–8 px an den Nutzerbildern); mit 5 px belegte der Fall den Fehler nicht (Korrektur des Testfalls).
  - **Pinsel-Standard `refine: false`** (bestehende Pinsel-Tests aus Task_46 bleiben unverändert grün), ×2-Hochskalieren nur mit Verfeinerung. Dialog: Schalter „Rand verfeinern“ beim Pinsel (darunter „Räder als Kreise“); im KI-Modus immer verfeinert. API: `image.trace` Pinsel mit `refine`, `wheels`.
  - **Kantenfang (Task_77):** `EdgeSnapper.path` nutzt lokal normierte Kosten (`localEdgeCost`, Gradient relativ zum unteren Quartil im 16-px-Block); Schranke unverändert.
- **Modellwahl (Vorversuch 2026-12-18 an beiden Nutzerbildern, Node + onnxruntime-web WASM, ein Thread, gegen die Referenzkonturen aus Task_77): EdgeTAM fp16.** SlimSAM-77 (`Xenova/slimsam-77-uniform`): Rahmen-Prompt mit diesem Export unbrauchbar (Rahmen als Eckpunkte Label 2/3 → IoU 0), Encoder 4,9–6,8 s. EdgeTAM (`onnx-community/EdgeTAM-ONNX`, Apache-2.0): Encoder ≈ 1,4 s, Decoder ≈ 0,2 s, Rahmen-Prompt nativ, Rohmaske IoU 0,96–0,97, d̄ 1,4–2,2 px; Download 20,6 MB (vier Dateien, fp16).
- **Auslieferung: vom Herausgeber geladen, kein Build-/CI-Schritt.** URL `https://huggingface.co/onnx-community/EdgeTAM-ONNX/resolve/9c77c7bff7fd0f3079585fa17af7f730ddc531ed/onnx/…` (Commit gepinnt), SHA-256 je Datei im Manifest `src/ui/sam/model-store.ts`, Ablage im Cache Storage `heat2d-models-v1`. Begründung: Pages-Artefakt und PWA-Vorab-Cache bleiben klein (nur wer die KI nutzt, lädt 21 MB), Pin + Prüfsumme sichern den Inhalt wie ein CI-Schritt, kein Lizenz-/Größenproblem im Repo. Tauri nutzt denselben Weg (CSP `null`, Cache Storage der WebView). ORT-WASM (14,8 MB) aus dem Vorab-Cache ausgenommen (`globIgnores`), Laufzeit-Cache `heat2d-ort-wasm` (CacheFirst). Vorab-Cache danach 61 Einträge, 4265 KiB.
- **Prompt ohne Klick:** Klick in die Bildmitte statt „ganzes Bild als Rahmen“ – gemessen ganzes Bild IoU 0,57 (CLA) / 0,64 (Tourneo), Bildmitte 0,965 / 0,964, Rahmen mit 5 % Einzug 0,966 / 0,950. Mit Rahmen: der Rahmen allein; mit Klicks: Klicks (+ Rahmen).
- **Größenhinweis vor dem ersten Laden** (ohne Zustimmung kein Download), danach Fortschritt in Prozent; liegt das Modell im Cache, entfällt der Hinweis. Über die API (MCP in der App) lädt `segmentImage` ohne Hinweis – der Aufruf ist dort die Anforderung; kopflos `unavailable`.

## Offene Fragen

- ~~ML-Modell ja/nein~~ → entschieden: Option B (siehe oben).

## Ergebnis (2026-12-18)

- **Task-Tests:** `npx vitest run tests/unit/core/trace tests/unit/ui/editor/path-magnet.test.ts tests/unit/ui/sam tests/unit/api/trace-ai-api.test.ts tests/unit/api/trace-api.test.ts tests/unit/api/api-doc.test.ts tests/unit/ui/i18n` → 17 Dateien, 166 Tests grün. `npm run check` 0 Fehler, `npm run build` grün (Vorab-Cache 61 Einträge, 4265 KiB; ORT-WASM nicht darin).
- **Synthetisch (vehicle.test):** F IoU 0,989, Räder max 0,89 px; G Räder max 0,58; H IoU 0,981, p95 2,99; E (nur Stufe 1) IoU 0,955, p95 6,97, Dach max 0,58; E′ Dach max 6,0; **Gesamtkette E** IoU 0,991, p95 0,92, Dach max 1,50; **Gesamtkette E′** IoU 0,991, Dach max 3,08 (Schranke 4); Laufzeit +≈ 770 ms bei 1024 × 416.
- **Abnahme an den Nutzerfotos** (lokal, Bilder nicht im Repo; `SamEngine` mit EdgeTAM fp16, Gewichte SHA-256-geprüft → `maskTrace`; Abstand in Bildpixeln gegen die Referenzkontur aus Task_77, d̄ / max):

  | Bild | Prompt | IoU | gesamt d̄ / p95 | Dach d̄ / max | Räder d̄ / max |
  |---|---|---|---|---|---|
  | CLA (436 × 217) | ohne Klick (Bildmitte) | 0,963 | 1,60 / 5,66 | 1,61 / 7,4 | 2,19 / 8,6 |
  | CLA | Klick aufs Auto | 0,963 | 1,62 / 5,61 | 1,66 / 7,6 | 2,11 / 6,6 |
  | CLA | Rahmen (4 % Rand) | 0,963 | 1,62 / 5,66 | 1,66 / 7,4 | 2,12 / 6,3 |
  | Tourneo (528 × 235) | ohne Klick (Bildmitte) | 0,964 | 2,48 / 7,20 | 2,39 / 15,3 | 3,17 / 8,0 |
  | Tourneo | Klick aufs Auto | 0,965 | 2,39 / 7,27 | 1,99 / 11,5 | 3,12 / 7,8 |
  | Tourneo | Rahmen (4 % Rand) | 0,951 | 4,32 / 17,1 | 1,41 / 6,5 | 3,07 / 8,2 |

  Rohmaske ohne Verfeinerung zum Vergleich: CLA Klick 0,968, 1,37 / 5,21; Tourneo Klick 0,963, 2,15 / 7,59. Die Verfeinerung ist an echten Fotos etwa neutral (die Referenz selbst ist nur auf ± 1–2 px genau). Maxima: Dach Tourneo = Antenne (in der Referenz weggelassen) bzw. Spiegel; Räder = dunkler Reifen vor dunklem Schatten. Rahmen beim Tourneo läuft links in die Fassade (Rahmen größer als das Auto) – Klick ist der robustere Standard. „Räder als Kreise“ ändert an beiden Fotos nichts (Maske folgt den Reifen bereits). Laufzeit: KI 1,5 s erstes Mal je Bild, 0,2 s je weiterer Klick; Verfeinerung 0,5–1,2 s.
- Overlays (grün Referenz, gelb Rohmaske, magenta verfeinert) nur im Scratchpad der Sitzung, nicht im Repo.

## Erkenntnisse für Folge-Agenten

- **KI-Segmentierer:** `src/core/trace/sam.ts` (rein, testbar) + `src/ui/sam/` (Modellspeicher, ORT-Ablauf, Worker, Client). Neues Modell = neue `SamModelSpec` + Manifest (URL mit Commit, Größe, SHA-256) + Cache-Name hochzählen. `SamEngine` cached die Embeddings je Bild (Fingerabdruck), weitere Klicks kosten nur den Decoder.
- **EdgeTAM-Export:** Eingänge `pixel_values` [1,3,1024,1024] (gestaucht, nicht gepolstert, ImageNet-Normierung); Decoder `input_points` [1,1,n,2], `input_labels` int64, `input_boxes` [1,nb,4] (leer = [1,0,4]), `image_embeddings.0/1/2`; Ausgänge `iou_scores` [1,1,3], `pred_masks` [1,1,3,256,256]. Externe Gewichte über ORT `externalData: [{ path: <Dateiname>, data }]` – der Pfad muss dem Namen im Graphen entsprechen.
- **SlimSAM (Xenova-Export)** nimmt keinen Rahmen (Labels 2/3 wirkungslos) – nur Punkte.
- **Prompt:** „ganzes Bild als Rahmen“ greift daneben; ohne Angabe die Bildmitte klicken.
- **Node-Messungen mit ORT:** `onnxruntime-web/dist/ort.node.min.mjs`, `numThreads = 1`; Skripte mit `rolldown --platform node --external <ort-URL>` bündeln, sonst findet ORT seine WASM nicht.
- **Maske → Kontur:** Band 3 / Prior 6 / Glätte 4 ist ein Kompromiss; stärkerer Prior hält Maskenfehler fest, schwächerer zieht in Wand-/Pflasterkanten. Echte Fotos: Verfeinerung ≈ neutral, die Qualität bestimmt die Maske.
- **PWA:** Große, nur selten genutzte Dateien (> 12 MB) per `globIgnores` + `runtimeCaching` statt Vorab-Cache; Modellgewichte gehören in einen eigenen Cache mit Prüfsumme, nicht in den Service Worker.
- **Task_79:** Konturen der beiden Nutzerfotos gelingen jetzt automatisch (Klick aufs Auto, IoU ≈ 0,96, d̄ 1,6–2,4 px); Nacharbeit an Antenne/Spiegel/Reifen mit Pfad-Werkzeug + Kantenfang.
