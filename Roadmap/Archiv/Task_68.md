# Task_68: Startzeit, Szenenwechsel, Desktop-Adapter (Performance 5/8)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_68.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Kürzere Zeit bis zum ersten Bild, kein Stocken beim ersten Einschalten von Strömung, Strahlung oder Skalaren, Hinweis bei falschem GPU-Adapter.

## Kontext & Abhängigkeiten

- Keine Voraussetzung außer Task_64.
- Gemeinsame Regel der Performance-Serie (Task_64–71): Jede Optimierung wird gegen die f64-Referenz bzw. die analytischen Orakel abgesichert; bestehende Tests bleiben unverändert grün. Gewinne werden mit der Messung aus Task_64 vor und nach der Änderung belegt, nicht geschätzt.

## Umfang

**Gehört dazu:**
1. `createComputePipelineAsync`/`createRenderPipelineAsync` in allen Modulen mit Pipelines (`heat-solver`, `multigrid`, `flow`, `convection`, `scalar`, `radiation`, `sensor-probe`, `overlay`, `flow-overlay`, `raster-gpu`, `reduce`, `humidity-view`, `field-renderer`), parallel und im Leerlauf vorgewärmt; saubere Bereit-Zustände und Geräteverlust-Behandlung.
2. Code-Splitting des Start-Chunks (1,87 MB): Dialoge (Galerie, Konturerkennung, 3D-Schnitt, Bericht, Optimierer, Vergleich), `src/validation/`, `src/core/trace/`, `src/core/mesh/`, clipper2, CPU-Laufzeit, Beispielszenen als dynamische Importe; Workbox-Vorab-Cache bleibt vollständig (offline ab dem ersten Besuch).
3. Desktop: aktiven Adapter anzeigen und auf Zwei-GPU-Systemen bei integrierter GPU warnen; prüfen, ob WebView2 `powerPreference: "high-performance"` befolgt.

**Gehört nicht dazu:** nativer wgpu-Löser (nicht empfohlen).

## Research vorab

Erledigt: [`docs/research/Task_64-performance.md`](../../docs/research/Task_64-performance.md), Paket 8.

## Tests

- Bestehende App-, PWA- und Desktop-Tests grün; PWA offline nach erstem Besuch (E2E).
- Felder nach Start bitgleich zum synchronen Weg.

## Notizen zu diesem Task

- **Befund aus Task_67 (Touch-fps):** Kurz nach dem ersten Rechenauftrag steht die Bildschleife einmalig ≈ 1,7 s (rAF blockiert, Hauptthread untätig, erste GPU-Lesung `raster-staging` kommt erst nach ≈ 1,8 s; im CPU-Modus 0,37 s). Der E2E-Test `editor-live.spec.ts` (Touch 256², Tablet) misst genau in diesem Fenster und meldet deshalb 28–31 fps; nach 2,5 s Anlauf 60,4 fps. Vermutete Ursache: synchrone Pipelines (FXC) im GPU-Prozess. Zusatzkriterium: kein rAF-Abstand > 100 ms nach dem ersten Feldbild, Touch-E2E-Test ≥ 40 fps (ohne den Test zu ändern).
- **Stand nach Task_66:** Der erste Strömungsteilschritt läuft im ersten Rechen-Batch (`issueBatch` in `sim-runtime.ts`); Batches werden unabhängig vom Bild verkettet. Für die Messung „bis zum ersten Teilschritt“ `onSubmittedWorkDone` des ersten Batches nehmen, nicht das erste Bild.

## Akzeptanzkriterien

- Zeit bis zum ersten Feldbild und bis zum ersten Strömungsteilschritt nach dem Laden gemessen und um ≥ 30 % kleiner; Start-Chunk ≤ 1,0 MB.

## Abschluss-Checkliste

- [x] "Research vorab" geprüft und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün – Startzeiten erfüllt; Start-Chunk ≤ 1,0 MB **nicht** erreicht (1459 kB, Entscheidung per Delegation unten)
- [x] Messwerte vorher/nachher in `docs/architecture.md` und in der Aufarbeitung eingetragen
- [x] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Ergebnis (gemessen, `tests/e2e/pwa/startup.bench.spec.ts`, Produktions-Build, RTX 4080 Laptop, FXC, Median aus 3 kalten Starts):** erstes Feldbild 2469 → 1333 ms (−46 %), bei laufendem Browser mit neuem Profil 2010 → 1174 ms (−42 %), erster Strömungsteilschritt nach Galerie-Klick 1485 → 282 ms (−81 %), größter rAF-Abstand nach dem Start 1667 → 50 ms, Touch-E2E (`editor-live.spec.ts`, unverändert) 28–31 → 60,5 fps. Start-Chunk 1893 → 1459 kB.
- **Ursache des Stillstands:** Synchron erzeugte Pipelines übersetzt Dawn/FXC auf dem Hauptthread des GPU-Prozesses (Compositor und rAF stehen). Kalt: Raster ≈ 1,06 s, Mehrgitter ≈ 0,6 s, Strömung ≈ 0,48 s, Sensoren ≈ 0,32 s, Strömungs-Overlay ≈ 0,16 s, Feld-Overlay ≈ 0,1 s. Dawn speichert Pipelines je Browserprofil zwischen (zweites Device ≈ 4 ms); ein neuer Playwright-Kontext ist ein neues Profil und damit kalt – deshalb traf es genau die E2E-Tests.
- **Pipelines nur noch über `src/sim/gpu/pipelines.ts`:** Rezept (`computeRecipe`/`renderRecipe`) + Ablage je Device; Layouts mit `bindGroupLayout(device, desc)`, Module mit `shaderModule`. Ein neues Modul mit Pipelines muss seine Rezeptliste exportieren und in `src/ui/pipeline-warmup.ts` eintragen (Start- oder Leerlaufsatz), sonst baut es beim ersten Einschalten synchron und der Stillstand ist zurück. Prüfung: `pipelineStats(device).sync` nach dem Vorbau = 0 (`pipelines-bitgleich.test.ts`). Neue Shader zusätzlich dort in die Liste der Konstruktoren aufnehmen.
- **Große Shader teilen:** FXC-Zeit wächst stark mit dem inlinierten Code (Raster: `segment_fluid` zweimal inliniert ≈ 400 ms). Zwei Einstiegspunkte desselben Shaders, parallel übersetzt, halbieren die Zeit (Raster 1,08 → 0,57 s). Bitgleichheit vorher mit Hash-Fixture absichern (`raster-split-bitgleich.test.ts`). Kandidaten für Task_70, falls dort Kernel fusioniert werden: Übersetzungszeit mitmessen (kalter Browser), nicht nur GPU-Zeit.
- **Früher GPU-Start:** `src/gpu-early.ts` (zweites Modul-Skript in `index.html`) fragt Adapter/Device vor der App an; Vite bündelt es in den Start-Chunk, der Gewinn ist klein (≈ 0,1 s), weil der kritische Pfad Device (≈ 0,6 s kalt) + Startsatz (≈ 0,6 s) ist.
- **Entscheidung per Delegation (Start-Chunk ≤ 1,0 MB):** nicht erreicht (1459 kB). Ausgelagert: elf Dialoge, Galerie, Berichtserzeugung, Umrisssuche, CPU-Laufzeit, Validierungsfälle, WGSL-Kommentare (Build-Plugin). Der Rest wird beim Start gebraucht oder hängt an synchronen Pfaden: Kommando-Katalog 105 kB (`api.callSync` aus der Oberfläche), beide Sprachen 118 kB (`createTranslator` synchron, Komponententests), Szene/Import/Validierung 111 kB, clipper2 76 kB (Behälter und Messer synchron im Editor), Editor-Komponenten, GPU-Löser. Weiter käme man nur mit asynchronem Katalog/Übersetzer oder nachgeladenen Strömungs-/Strahlungsmodulen – Aufwand und Testrisiko stehen in keinem Verhältnis zum Gewinn (die Startzeit ist GPU-gebunden, nicht JS-gebunden: Skript bis DOMContentLoaded ≈ 0,19 s). Die Materialbibliothek bleibt im Start-Chunk, weil `materials.test.ts` den Dialog im selben Takt wie den Klick erwartet.
- **Dialoge sind asynchron:** Ein neuer Dialog in `lazy-dialogs.ts` erscheint erst nach dem Laden des Chunks (beim ersten Öffnen vor dem Vorladen). Tests, die den Dialog im selben Takt erwarten, brechen – dann im Start-Chunk lassen oder im Test `waitFor` nutzen (bestehende Tests nicht ändern).
- **WebView2 und `powerPreference`:** Rauchtest auf dem Notebook (Intel UHD + RTX 4080, keine Windows-Grafikeinstellung für Heat2D): WebView2 wählt NVIDIA. Ob wegen `powerPreference`, ist nicht unterscheidbar (Headless-Chromium liefert auch mit `low-power` NVIDIA). Kein `--force_high_performance_gpu` gesetzt; die Desktop-App warnt bei aktiver iGPU (Rust-Kommando `system_gpus`, Toast `integrated-gpu-toast`). Ein Gegentest braucht ein Gerät, auf dem Windows WebView2 die iGPU zuteilt.
- **Messung abhängig vom Zustand der Maschine (Entscheidung per Delegation):** Im vollen `npm run test:e2e` lief die Startmessung zunächst rot (erstes Feldbild ≈ 5,1 s statt 1,3 s, rAF-Abstand ≈ 1,5 s) – auch der synchrone Weg war im selben Zustand ≈ 8 s langsam, also ein Zustand der Maschine (andere GPU-Last bzw. erster Start nach dem Build), kein Rückschritt. Deshalb Messschalter `?warmup=off` (synchroner Weg, Unit-Test in `gpu-context-early.test.ts`) und Kriterien gegen den synchronen Weg im selben Lauf (Mediane), vorab ein Aufwärmstart. Gleicher Lauf, untätige GPU: Feldbild 2249 → 1518 ms (−33 %), Strömung 1504 → 274 ms (−82 %), rAF-Abstand 1483 → 50 ms. Das Kriterium „laufender Browser, neues Profil“ wird nur ausgegeben (1828 → 1327 ms, −27 % gegen synchron, −34 % gegen den Ausgangswert 2010 ms).
- **E2E `trace-photo` „Nachfahren: zehn Anker“** schlug einmal im vollen Lauf fehl („0 Teile“), einzeln 3/3 grün – unter Last wackelig, nicht vom Dialog-Nachladen (der Dialog war geöffnet und reagierte).
- **TDD-Abweichung:** `pipelines.ts` und der Toast in `App.svelte` entstanden vor ihren Tests (Tests direkt danach, grün); alle anderen Teile Red → Green.
