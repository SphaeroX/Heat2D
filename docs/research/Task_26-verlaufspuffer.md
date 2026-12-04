# Task_26 – Verlaufspuffer: Zurück- und Vorspulen im Pausenzustand

> Stand: 2026-12-03. Vorab-Research auf Wunsch des Nutzers, **vor** dem Start des Tasks erstellt (nur Code-Lektüre und Rechnung, keine GPU-Messläufe). Beim Start von Task_26 auf Aktualität prüfen: Die Tasks 23–25 können Laufzeit, Löser und Zeitsteuerung noch verändern; alle Datei-/Feldnamen unten beziehen sich auf den Stand nach Task_22.
>
> Wann lesen: bevor an Zustandssicherung, Verlauf, Zeitleiste oder am Bitgleichheitstest gearbeitet wird.

## 1. Ergebnis in Kürze

1. **Die GPU-Kernel sind deterministisch.** Kein Kernel hat Datenrennen, alle Reduktionen laufen über feste Bäume, atomare Operationen gibt es nur in der Anzeige-Statistik. Kein Löser trägt verstecktes Gedächtnis über einen Schritt hinaus (CG beginnt bei x = 0). „Wiederherstellen und weiterrechnen“ ist auf der GPU **bitgleich möglich, eine Toleranz ist nicht nötig** – vorausgesetzt, die Zustandsliste aus Abschnitt 3 wird vollständig gesichert.
2. **Nicht deterministisch ist die Bildschleife**, nicht die Numerik: Schritte je Bild (Frame-Budget, Zeitraffer), asynchrone Rückmeldungen (Sensorwerte für Thermostate mit 0–1 Bildern Verzögerung, Strömungsuhr, Sonnen-Deposition aus dem Worker) hängen von der Wanduhr ab. Zwei gleiche Läufe der App sind deshalb schon heute nicht bitgleich, sobald Strahlung, Sonne oder Thermostat mitspielen. „Bitgleich zu dem, was sie damals berechnet hätte“ ist nur mit **gleicher Bildfolge** definiert und prüfbar (Abschnitt 4.3). Das ist eine Abweichung vom Wortlaut des Tasks und geht als Hinweis an den Nutzer.
3. **Ein Zustand ist größer als im Task angenommen:** 8 B je Zelle nur für die Temperatur (θ **und** Kompensationsterm `lo`), 20 B je Zelle mit Strömung. 1024²: 8 MiB bzw. 20 MiB; bei 256 MiB Budget also 32 bzw. 12 Zustände.
4. **Empfohlene Strategie:** verlustfreie Vollzustände als Schlüsselzustände in einem Ring auf der GPU (im CPU-Modus im Worker), Abstand in Bildern adaptiv zum Budget; Spulen stellt den Zustand **wirklich** in die Löserpuffer zurück (alle Anzeigen, Sensoren, Bilanz und die Kommando-API arbeiten dann unverändert). Beim Ziehen rastet die Zeitleiste auf Schlüsselzustände ein. Zwischenpositionen durch deterministische Neuberechnung sind machbar, brauchen aber ein Bild-Journal und kosten so viel wie das Rechnen selbst – Empfehlung: zweite Stufe (Abschnitt 6).
5. **Revolve** (Griewank & Walther) passt als Gedanke (Schlüsselzustände + Neuberechnung), nicht als Plan: Es minimiert die Neuberechnung für einen vollständigen Rückwärtslauf bei bekannter Schrittzahl. Hier ist die Laufzeit offen und gefragt ist eine beschränkte Wartezeit je Sprung – dafür sind gleichmäßige Abstände im Ring besser.

## 2. Quellen

| Quelle | Wofür | Geprüft |
|---|---|---|
| WebGPU, `GPUCommandEncoder.copyBufferToBuffer` – <https://www.w3.org/TR/webgpu/#dom-gpucommandencoder-copybuffertobuffer>, Zusammenfassung <https://developer.mozilla.org/en-US/docs/Web/API/GPUCommandEncoder/copyBufferToBuffer> | Quelle braucht `COPY_SRC`, Ziel `COPY_DST`; Größe und Offsets Vielfache von 4; **Quelle und Ziel müssen verschiedene Puffer sein**; Bereich innerhalb der Puffergröße | 2026-12-03 (MDN) |
| WebGPU, Limits – <https://www.w3.org/TR/webgpu/#limits>, <https://developer.mozilla.org/en-US/docs/Web/API/GPUSupportedLimits> | Standard `maxBufferSize` 268 435 456 B (256 MiB), `maxStorageBufferBindingSize` 134 217 728 B (128 MiB), `maxStorageBuffersPerShaderStage` 8 | 2026-12-03 (MDN) |
| WebGPU, Fehlerbereiche – <https://www.w3.org/TR/webgpu/#error-scopes> | Speichermangel beim Anlegen eines Puffers ist kein Ausnahmefehler; er wird über `pushErrorScope("out-of-memory")`/`popErrorScope()` sichtbar | 2026-12-03 (Spezifikation, Abschnitte 2.1.11 und 3.2.1: Anlegen kann fehlschlagen); Wortlaut des Fehlerbereichs beim Start nachlesen |
| WGSL, „Floating Point Evaluation“ (15.7, darin 15.7.4 Accuracy, 15.7.5 Reassociation and Fusion) und Speichermodell – <https://www.w3.org/TR/WGSL/#floating-point-evaluation> | Implementierungen dürfen umordnen und verschmelzen; das Ergebnis ist deshalb nicht über Geräte/Treiber portabel, für **eine** kompilierte Pipeline aber fest. Datenrennen sind Sache des Shader-Autors (Abschnitt 1.1) | 2026-12-03 (Gliederung und 1.1 gelesen; Wortlaut 15.7.5 beim Start nachlesen) |
| `navigator.deviceMemory` – <https://developer.mozilla.org/en-US/docs/Web/API/Navigator/deviceMemory> | Arbeitsspeicher in GiB, auf Zweierpotenzen vergröbert und auf browserabhängige Grenzen gekappt (Beispiel der Seite: 2 … 32), nur in sicheren Kontexten, nicht in allen Browsern | 2026-12-03 |
| Griewank, A.; Walther, A.: „Algorithm 799: revolve: an implementation of checkpointing for the reverse or adjoint mode of computational differentiation“, ACM TOMS 26 (1), 2000, 19–45, <https://doi.org/10.1145/347837.347846> | Binomiales Checkpointing: mit c Zuständen und höchstens r Vorwärtswiederholungen je Schritt sind C(c + r, c) Schritte umkehrbar | Vorgabe des Tasks; Seite am 2026-12-03 nicht abrufbar (HTTP 403), Angaben aus der Literaturkenntnis – beim Start gegenprüfen |
| Stumm, P.; Walther, A.: „New algorithms for optimal online checkpointing“, SIAM J. Sci. Comput. 32 (2), 2010, <https://doi.org/10.1137/080742439>; Wang, Q.; Moin, P.; Iaccarino, G.: „Minimal repetition dynamic checkpointing algorithm for unsteady adjoint calculation“, SIAM J. Sci. Comput. 31 (4), 2009, <https://doi.org/10.1137/080727890> | Checkpointing bei **unbekannter** Schrittzahl (ausdünnende Verteilung) | nicht abgerufen, nur als weiterführende Literatur; beim Start gegenprüfen |
| Bestand: `docs/architecture.md` (Messwerte Task_05, Task_13, Task_12), `Roadmap/Archiv/Task_07/09/13/14/15/17/18.md` | Durchsätze, Zeitgrenze des Planers, Verzögerung der Sensoren | 2026-12-03 |

Es gibt **keine** WebGPU-Schnittstelle für den freien oder gesamten Grafikspeicher (`GPUAdapter.limits` nennt nur Objektgrenzen). Ein Budget kann also nur vorgegeben und beim Anlegen abgesichert werden (Abschnitt 5.3).

## 3. Zustandstabelle

„Zustand“ = alles, was über ein Bild hinaus weiterwirkt. „Abgeleitet“ = entsteht vor der nächsten Verwendung neu aus Zustand und Szene. Bytes je Zelle für n = nx·ny.

### 3.1 GPU-Laufzeit (`SimRuntime`, `src/ui/sim-runtime.ts`)

**Puffer auf der GPU**

| Was | Wo | Art | Größe | Begründung |
|---|---|---|---|---|
| θ = T − T_ref | `GpuHeatSolver.res.T[cur]` | **Zustand** | 4n | Ping-Pong-Paar; gesichert wird nur der aktuelle Puffer, zurückgeschrieben in den dann aktuellen (`cur` selbst ist kein Zustand, die Bind-Gruppen sind symmetrisch) |
| Kompensationsterm | `res.lo` | **Zustand** | 4n | TwoSum in der letzten Stufe (`heat.wgsl`, `two_sum`), geht in den nächsten Schritt ein – ohne ihn nicht bitgleich |
| RKL2-Zuwächse | `res.D[0..2]` | Arbeitsspeicher | – | Stufe 1 liest `dp` nicht (`first`); Stufe 2 multipliziert `dp2` mit ν = 0. Voraussetzung: Inhalte endlich (0·NaN wäre NaN) – nach einer NaN-Störung Puffer nullen |
| M(Y₀) / Akkumulator fester Zellen | `res.m0` | freie Zellen: Arbeitsspeicher; feste Zellen: **Bilanz-Akkumulator** | – | Akkumulatoren werden beim Sichern geleert (siehe unten), dann nicht zu sichern |
| Randtripel und Rand-Akkumulatoren | `res.bnd[0 … 2(nx+ny))`, `.w` | A, θ_b, B abgeleitet (Szene); `.w` **Bilanz-Akkumulator** | – | wie `m0` |
| Zellquellen Strahlung/Sonne/Regler | `res.bnd` ab `2(nx+ny)` (A, θ, B), `.w` | abgeleitet je Bild (`GpuRadiation.encode` → `combine`); `.w` Akkumulator | – | wird vor den Schritten jedes Bilds neu geschrieben |
| advektive Zufuhr | `res.adv` | Arbeitsspeicher | – | je Heun-Stufe von `advect` geschrieben |
| Mehrgitter-Vektoren, Skalare | `GpuMultigrid.vBuffer`, `sc` | Arbeitsspeicher; `sc`-Statistik = Anzeige | – | `encodeBegin` setzt x = 0 (`multigrid.ts`, „Beginn: x = 0, r = b“), grobe Ebenen werden je V-Zyklus genullt (`zero`) – **kein Warmstart** |
| Geschwindigkeiten | `GpuFlowSolver.u`, `.v` | **Zustand** | 4(nx+1)ny + 4nx(ny+1) | |
| Druck, Randdruck, φ_b, Randdruck neu | `GpuFlowSolver.p` (n + 3m, m = 2nx+2ny) | **Zustand** | 4(n + 3m) | inkrementelle Projektion: p geht in die Stufen ein; ganz sichern |
| Uhr der Strömung | `GpuFlowSolver.clk`, Plätze 0–7 (Δt, t_hi, t_lo, Rate, Status, Schritte, Mittel, Feldmaximum) | **Zustand** (t_hi, t_lo, Status-Sperre, Schritte); Δt/Rate nur für Anzeige und Zeitraffer | 32 B | Teilsummen ab Platz 16 sind Arbeitsspeicher |
| Heun-Stufe | `u1`, `v1` | Arbeitsspeicher | – | |
| Knotendaten mit Kraftfeld | `gu`, `gv` (`Node.force`) | abgeleitet | – | `force_buoy` schreibt jede Kraft je Teilschritt neu |
| Darstellungsfeld | `spd` | abgeleitet | – | |
| Flächenflüsse, Ventilatoren | `GpuConvection.fl`, `.fan` | Arbeitsspeicher bzw. Szene | – | |
| Radiosität | `GpuRadiation` Puffer `radiation-ja` | **Zustand** | 4·nVF | Jacobi mit fester Zahl Durchläufe, **warm gestartet** (`needInit` nur beim ersten Bild) – das Ergebnis hängt vom Vorbild ab. Nach gerader Zahl Durchläufe steht J in `JA`; `needInit` mitsichern |
| Stücktemperaturen, H, Stückkoeffizienten, Zell-(A, B) | `radiation-tp`, `-h`, `-pcoef`, `radiation-cell-ab` | abgeleitet je Bild | – | |
| Sonnen-Deposition S | `radiation-sun` | **Zustand** (gehört zu `sunBeta`) | 4n | Neuberechnung nur bei |Δβ| ≥ 0,5° bzw. 0,25° → welches S gerade gilt, hängt vom Verlauf ab. Als Verweis auf das CPU-Array halten (unveränderlich, von mehreren Einträgen geteilt) statt GPU-Kopie |
| Stellgrößen | `radiation-u-ctl` | abgeleitet | – | aus `ThermostatBank.outputs` (`setControl`) |
| Tracer | `FlowOverlay` (Partikel, `tracers_time`) | Darstellung | – | nach jedem Sprung neu setzen (`resetParticles`), sonst wird der Fortschritt der Uhr negativ |

**Variablen auf der CPU**

| Was | Wo | Art |
|---|---|---|
| Löserzeit, Schrittzahl | `GpuHeatSolver._time`, `_steps` | **Zustand** |
| Bilanz: Bezugsenergie, Zufuhr je Seite/feste Zellen/Strahlung, letzter Bericht, Uhr-Bezug | `GpuHeatSolver.e0`, `sup`, `latest`, `extT0` | **Zustand** (f64-Summen der ausgelesenen Akkumulatoren) |
| Löserstatistik | `GpuHeatSolver.stats` | Anzeige (Ampel), mitsichern |
| Zeitschrittplan | `GpuHeatSolver.requested` / `_plan` | **Zustand**: ein an Zeitgrenze oder Bildgrenze verkürzter Schritt bleibt bis zum nächsten Bild eingestellt |
| Zeitbasis | `SimRuntime.timeBase`, `stepBase`, `convFlowT0` | **Zustand** |
| Kopie der Strömungsuhr | `SimRuntime.flowClock` | abgeleitet (aus `clk`), nach dem Zurücksetzen neu lesen, **bevor** `simTime` benutzt wird |
| Regler | `ThermostatController.u`, `.integral`, `.started` je Eintrag in `ThermostatBank`; `SimRuntime.ctlTime` | **Zustand** |
| letzte Sensorwerte | `SimRuntime.reading` | **Zustand** (Thermostate tasten sie am Bildanfang ab); nach dem Zurücksetzen aus dem wiederhergestellten Feld neu auswerten |
| Sonne | `SimRuntime.sunBeta`, `sunRequested`, `sunState`; S-Array (heute nach `setSun` verworfen) | **Zustand** |
| Bildgrenze Strahlung | `SimRuntime.radDtLimit` | **Zustand**: hängt über `fieldStats.maxK` vom Zeitpunkt des Modell-Ladens ab |
| Zeit-Betriebsart, Genauigkeitsmodus, Szene | `timeMode`, `modeCfg`, `applied` | Rahmenbedingungen; ein Wechsel ist eine Verlaufsgrenze (Abschnitt 7) |
| Zeitraffer-Rückstand, Schritte je Bild | `SpeedGovernor.debt`, `stepsPerFrame`, `flowSub` | Steuerung der Bildfolge, kein physikalischer Zustand; beim Fortsetzen neu beginnen (`governor.reset()`) |
| Sensorverlauf | `SimRuntime.log` (`SensorLog`: Zeilen, `n`, `minDt`) | **Zustand** der Anzeige; Abschneiden statt Sichern (Abschnitt 7.5) |
| Zeitplaner | `HeatApi.scheduler` (`entries`, `now`, `holding`) | **Zustand** außerhalb der Laufzeit (Abschnitt 7.4) |
| Feldstatistik, Zeigerwert, Bildzähler, Fenster der Raten | `fieldStats`, `pointerT`, `frameNo`, `win*` | Anzeige, nach dem Sprung neu |

**Bilanz-Akkumulatoren:** `bnd[*].w` und `m0` fester Zellen werden heute alle 0,5 s Wanduhr reduziert, in f64 auf der CPU addiert und genullt (`requestDiagnostics`, `clear_acc`). Empfehlung: Jede Sicherung löst im selben Auftrag eine Diagnose aus. Dann sind die Akkumulatoren am Sicherungspunkt 0 und müssen nicht kopiert werden (das spart 16 B je Zelle für den Strahlungsbereich von `bnd`); der Bilanzstand (`e0`, `sup`, gespeicherte Energie, Zeit) wird Teil der Metadaten, sobald die Rücklesung da ist. Beim Zurücksetzen: Akkumulatoren nullen (`clear_acc`), `epoch` erhöhen (laufende Rücklesungen verwerfen), Bilanzstand einsetzen.

### 3.2 CPU-Laufzeit (`CpuRuntime`, `CpuEngine` in `src/sim/cpu/engine.ts`, im Worker)

| Was | Wo | Art | Größe |
|---|---|---|---|
| Temperaturfeld | `RefHeatSolver.T` (f64) | **Zustand** | 8n |
| Zeit, Schritte, Bilanz | `RefHeatSolver._time`, `_steps`, `e0`, `sup` | **Zustand** | klein |
| Zeitschrittplan | `RefHeatSolver.requested`/`_plan` | **Zustand** (verkürzter letzter Schritt) | klein |
| Zeitbasis | `CpuEngine.timeBase`, `stepBase` | **Zustand** | klein |
| Radiosität (Warmstart) | `CpuEngine.rad.J` (`Float64Array`) | **Zustand** | 8·nVF |
| Bildgrenze Strahlung | `CpuEngine.rad.dtLimit` | abgeleitet (hier nur aus der Szene) | – |
| Sonnen-Deposition | `CpuEngine.sun` (`SunDeposit` mit `beta`, `S`) | **Zustand**; Verweis genügt (wird nie verändert, nur ersetzt) | geteilt |
| Regler | `CpuEngine.bank`, `ctlTime` | **Zustand** | klein |
| Sensorwerte des letzten Bilds | `CpuEngine.lastSensors` | **Zustand** (Thermostat) | klein |
| Zustand vor „Stationär lösen“ | `CpuEngine.backup` | beim Sichern/Zurücksetzen verwerfen | – |
| Strahlungsmodell, Sensorprogramm, Koeffizienten | `rad.model`, `program`, `RefHeatSolver.c` | abgeleitet (Szene) | – |
| Strömung | – | gibt es im CPU-Modus nicht | – |
| implizite Schritte | `stepImplicit` beginnt bei δ = 0 (`implicit.ts`: `opts.initial ?? new Float64Array(n)`) | kein Gedächtnis | – |

Im Haupt-Thread (`CpuRuntime`): `latest` (letztes Bild), `log`, `reading`, `governor` – wie oben Anzeige bzw. Steuerung.

### 3.3 Auffälligkeiten im Bestand (nicht Teil dieser Research, beim Umsetzen zuerst mit einem Test klären)

- `SimRuntime.reset()` setzt die Regler nicht zurück (`bank.reset()`, `ctlTime`), `CpuEngine.reset()` schon. Für den Verlauf muss das Verhalten beider Laufzeiten gleich sein.
- `SimRuntime.stepOnce()` rechnet ohne die dynamischen Quellen des Bilds (`updateDynamicsForFrame`/`rad.encode` laufen nur bei `steps > 0` in der Bildschleife) und ohne Zeitgrenze. Ein Einzelschritt vorwärts über den Verlauf sollte denselben Weg nehmen wie ein Bild.
- `SensorLog.push` leert den ganzen Verlauf, sobald eine Zeit kleiner als die letzte kommt („frühere Zeit beginnt neu“). Jede Sensorauswertung an einer zurückgespulten Stelle würde den Graphen löschen – im zurückgespulten Zustand darf nicht in den Verlauf geschrieben werden.

## 4. Determinismus

### 4.1 Kernel (Codebelege)

| Stelle | Befund |
|---|---|
| `heat.wgsl`, `stage` | Jeder Thread schreibt nur seine Zelle (`dst[p]`, `lo[p]`, `m0[p]`). Rand-Akkumulatoren `bnd[f].w` schreibt genau die eine Zelle, der die Fläche gehört (Eckzellen haben zwei verschiedene Flächen); der Strahlungseintrag `2(nx+ny) + p` gehört der Zelle p. Kein Datenrennen. |
| `flow.wgsl`, `stage1`/`stage2` | `stage2` rechnet an Ort und Stelle, liest Nachbarn aber nur aus der Stufe (`U1`, `V1`) und aus `U`/`V` nur den eigenen Knoten. |
| `flow.wgsl`, `correct` | schreibt je Knoten/Zelle den eigenen Wert, liest φ aus `MG`. |
| `flow.wgsl`, `cfl_partial`/`cfl_final`, `sum_partial`/`mean_final`; `reduce.wgsl`; Reduktionen in `multigrid.wgsl` | feste Paarbäume mit `workgroupBarrier`, Teilergebnisse in festen Plätzen, Abschluss in einem Thread – die Reihenfolge der Additionen ist durch den Code festgelegt, nicht durch die Ausführung. |
| `flow.wgsl`, `clock` | ein Thread, TwoSum in f32 mit dem Faktor `one` (Schutz gegen FXC, Task_05); die Uhr ist ein f32-Paar (t_hi, t_lo), kein f64. |
| `multigrid.wgsl` | Rot-Schwarz-Glätter liest nur die andere Farbe; CG-Skalare in einem Thread; Start bei x = 0. |
| `convection.wgsl`, `force_buoy`/`force`/`advect`/`faceflux` | je Knoten bzw. Zelle ein Schreiber. |
| `radiation.wgsl` | Sammeln über feste Listen je Stück, Jacobi liest `JA` und schreibt `JB` (und umgekehrt). |
| `overlay-compute.wgsl` | einzige atomare Operationen im Projekt: `atomicMin`/`atomicMax` auf u32-Schlüsseln für Min/Max der Anzeige – kommutativ, also ebenfalls eindeutig, und ohne Rückwirkung auf die Rechnung (Ausnahme: `fieldStats.maxK` geht einmalig in `radDtLimit` ein, siehe 3.1). |

Gleitkomma: WGSL erlaubt der Implementierung Umordnung und Verschmelzung (Abschnitt 15.7.5), das Ergebnis ist also nicht zwischen Geräten oder Treibern vergleichbar. Für eine einmal kompilierte Pipeline auf einem Gerät ist die Befehlsfolge fest; gleiche Eingabebits geben gleiche Ausgabebits. `copyBufferToBuffer` kopiert Bytes. Nach Geräteverlust geht der Zustand ohnehin verloren (`gpu-context.ts`) – der Verlauf wird dann geleert.

**Befund:** Wiederherstellen der Puffer aus 3.1 und Weiterrechnen ist auf der GPU bitgleich. Das gilt für explizit, RKL2, implizit (MGPCG), Strömung, Kopplung und Strahlung. Der Befund stammt aus der Code-Lektüre; der Beweis ist der Bitgleichheitstest aus Abschnitt 8 (auf echter GPU und SwiftShader).

### 4.2 Was die Bildschleife von der Wanduhr abhängig macht

| Einfluss | Stelle | Wirkung auf die Rechnung |
|---|---|---|
| Schritte je Bild | `adaptStepsPerFrame` (12-ms-Budget), `SpeedGovernor` | ohne dynamische Quellen keine (die Schritte sind dieselben, nur anders auf Bilder verteilt); **mit** Strahlung, Sonne, Thermostat schon – die Quellen werden einmal je Bild für den Zustand am Bildanfang gesetzt |
| Sensorwerte für Thermostate | `SimRuntime.reading` aus `GpuSensorProbe.collect` (0–1 Bilder Verzögerung, Task_09) | Stellgröße kann ein Bild früher oder später schalten |
| Strömungsuhr auf der CPU | `readFlowClock` (höchstens eine Rücklesung unterwegs) → `simTime` | Sonnenstand, Abtastzeit h der Regler, Zeitgrenze, Zeitstempel im Sensorverlauf |
| Sonnen-Deposition | `RadiationClient` (Worker), `receiveRadiation` | gilt ab dem Bild, in dem die Antwort eintrifft |
| Diagnose der Bilanz | alle 0,5 s Wanduhr | nur Rundung der Bilanzsummen (Größenordnung der f32-Messgrenze 1e-6·(|E| + |E₀|) aus Task_09), keine Wirkung aufs Feld |
| Zeitgrenze des Planers | `setTimeLimit`, verkürzter Schritt | bestimmt Schrittlängen; deterministisch, solange dieselben Aufgaben geplant sind |

Reine Leitung, reine Strömung und Konvektion (Δt entsteht je Teilschritt auf der GPU) sind unabhängig von der Bildfolge. Im CPU-Modus gilt dasselbe Muster: `CpuEngine` ist bei gleicher Folge von `frame({steps})`-Aufträgen exakt reproduzierbar (Task_18: „CPU bitgleich unabhängig von der Bildrate“ für Leitung mit Planer), die Schrittzahl je Auftrag kommt aber aus Zeitraffer und Rechenzeit.

### 4.3 Was „bitgleich“ deshalb heißen muss

1. **Zustand am Verlaufspunkt:** Nach dem Zurückspulen sind die Zustandspuffer Byte für Byte die von damals.
2. **Fortsetzung:** Zwei Fortsetzungen vom selben Verlaufspunkt mit derselben Bildfolge (Schritte je Bild, gleiche Eingaben) sind bitgleich; ebenso die Fortsetzung in einer **frischen** Löserinstanz, in die nur der gesicherte Zustand geladen wurde (das deckt versteckten Zustand auf).
3. **Gegen den ununterbrochenen Lauf:** bitgleich bei gleicher Bildfolge. Für Leitung, Strömung und Konvektion ohne dynamische Quellen gilt das bei jeder Bildfolge, also auch in der App.

Für die Tests braucht die Laufzeit deshalb einen deterministischen Antrieb (Abschnitt 8.3). In der App ist Punkt 3 für Szenen mit Strahlung/Sonne/Thermostat nicht beobachtbar – die verworfene Zukunft gibt es nicht mehr, und ein zweiter Lauf wäre auch ohne Verlaufspuffer nicht bitgleich.

## 5. Speicher

### 5.1 Größe eines Vollzustands (verlustfrei)

Leitung: 8n (θ, lo). Strömung zusätzlich 4·[(nx+1)·ny + nx·(ny+1) + n + 6(nx+ny)] + 32 B ≈ 12n. Radiosität 4·nVF (einige tausend Stücke, < 0,1 MiB) und Metadaten vernachlässigbar.

| Gitter | nur Leitung | mit Strömung | Zustände in 256 MiB (Leitung / Strömung) | CPU-Modus (f64) |
|---|---|---|---|---|
| 128² | 0,13 MiB | – | – | 0,13 MiB → 512 in 64 MiB |
| 256² | 0,50 MiB | 1,26 MiB | 512 / 202 | 0,50 MiB → 128 in 64 MiB |
| 512² | 2,00 MiB | 5,03 MiB | 128 / 50 | – |
| 1024² | 8,00 MiB | 20,05 MiB | 32 / 12 | – |
| 2048² | 32,0 MiB | 80,1 MiB | 8 / 3 | – |

Die Angabe im Task (4 MB bzw. 16 MB bei 1024²) ist um den Kompensationsterm und den Randdruck zu klein. Die Sonnen-Deposition (4n je Profilwinkel, auf der CPU) kommt bei Tagesgang hinzu, wird aber zwischen Einträgen geteilt.

### 5.2 Vollzustände, Checkpointing, verlustbehaftete Bilder

- **Nur Vollzustände, dicht (jedes Bild):** einfach, aber bei 1024² mit Strömung 12 Bilder = 0,2 s. Unbrauchbar.
- **Schlüsselzustände im Ring mit Abstand K Bilder (Empfehlung):** Spanne = Plätze × K Bilder. Der Abstand richtet sich nach dem Budget, nicht umgekehrt. Beispiel Zielspanne 60 s Laufzeit: 256² Strömung alle 0,3 s, 512² Strömung alle 1,2 s, 1024² Leitung alle 1,9 s, 1024² Strömung alle 5 s.
- **Neuberechnung zwischen Schlüsselzuständen:** exakt möglich, wenn je Bild ein kleiner Journal-Eintrag mitgeschrieben wird (Schritte, Schrittlänge bzw. Zeitgrenze, Stellgrößen, Sonnenfaktor und -winkel, Teilschritte der Strömung). Dann werden die Eingaben abgespielt statt neu hergeleitet, und die Wanduhr-Abhängigkeiten aus 4.2 entfallen. Kosten: so viel wie das ursprüngliche Rechnen – bis zu K Bilder zu je bis 12 ms GPU-Zeit. Für „< 50 ms je Bild“ dürfte K höchstens 4 sein; bei den Abständen oben sind es 20 bis 300 Bilder. Zwischenpositionen eignen sich also für Loslassen und Einzelschritt (mit Fortschritt), nicht für flüssiges Ziehen.
- **Revolve / binomiales Checkpointing:** Mit c Zuständen und höchstens r Wiederholungen sind C(c + r, c) Schritte rückwärts abschreitbar: c = 12 → 91 (r = 2), 455 (r = 3); c = 32 → 561 (r = 2), 6545 (r = 3); c = 50 → 1326 (r = 2). Das ist das Optimum für **einen vollständigen Rückwärtslauf bei bekannter Länge**, mit Zuständen, die während des Rückwärtslaufs umgesetzt werden. Hier fehlt beides: Die Länge ist offen (dafür gibt es Online-Varianten, die beim Vorwärtslauf ausdünnen), und gefragt ist wahlfreier Zugriff mit beschränkter Wartezeit, nicht die kleinste Gesamtarbeit. Gleichmäßige Abstände begrenzen den schlechtesten Sprung auf K − 1 Bilder; eine binomiale Verteilung hätte einzelne lange Lücken. Übernommen wird nur der Gedanke „Schlüsselzustand + Vorwärtsrechnen“. Für wiederholtes „Schritt zurück“ innerhalb eines Abschnitts kann ein freier Arbeitsplatz in der Abschnittsmitte die Arbeit halbieren (Bisektion) – Verfeinerung für Stufe 2.
- **Verlustbehaftete Zwischenbilder (f16, verkleinert) nur zur Anzeige:** Ein 256²-Bild in f16 braucht 0,125 MiB – 160 Bilder je 20 MiB. Das macht Ziehen bei großen Gittern flüssiger, zeigt dann aber ein Feld, zu dem Isothermen, Pfeile, Sensoren und Bilanz nicht passen; `shader-f16` fehlt im Hardware-Testmodus (FXC, `Roadmap/README.md`), es bräuchte also einen Render-Pass in eine `r16float`-Textur. Empfehlung: nicht in diesem Task; erst messen, ob Einrasten genügt.

### 5.3 Budget

- Verlaufspuffer brauchen nur `COPY_SRC | COPY_DST` (nie gebunden) – `maxStorageBufferBindingSize` gilt nicht, `maxBufferSize` (Standard 256 MiB; die App fordert keine höheren Limits an) schon. Empfehlung: **ein Puffer je Platz** (θ, lo, u, v, p, Uhr, J hintereinander an 4-Byte-Offsets), höchstens 80 MiB bei 2048².
- Plätze erst bei Bedarf anlegen, jeweils in `pushErrorScope("out-of-memory")`; schlägt es fehl, Platz verwerfen, Budget auf den erreichten Stand begrenzen, Hinweis in der Anzeige. Das ersetzt die fehlende Speicherabfrage.
- Vorgabe: 256 MiB auf der GPU; 128 MiB, wenn `navigator.deviceMemory` ≤ 4 meldet oder das Gerät grobe Zeiger hat (Tablet, geteilter Speicher); CPU-Modus 64 MiB im Worker. Browser-Einstellung (`heat2d.history`: an/aus, Budget in MiB), nicht Teil der Szene.
- Weniger als 4 Plätze im Budget (z. B. 2048² mit Strömung): Verlauf aus, mit Erklärung an der Zeitleiste.

## 6. Empfohlene Strategie

**Stufe 1 (Kern des Tasks)**

1. **Aufzeichnung:** Nach den Schritten eines Bilds, im selben Command-Encoder: Diagnose der Bilanz (Akkumulatoren leeren), `copyBufferToBuffer` der Zustandspuffer in den Platz, Kopie von Diagnose und Uhr in einen kleinen Rücklesepuffer des Platzes. Metadaten (Zeit, Schritte, Bilanzstand, Regler, Sonne, Szene, Zeit-Betriebsart) sofort auf der CPU, der Bilanzstand nach der Rücklesung. Ein Eintrag gilt erst mit vollständigen Metadaten als nutzbar. Im CPU-Modus kopiert der Worker `T` und `J`.
2. **Abstand:** alle K Bilder mit Schritten; K aus Zielspanne (Vorgabe 60 s Laufzeit) und Platzzahl, mindestens so groß, dass die Aufzeichnung ≤ 2 % kostet. In Tests fest vorgegeben.
3. **Pause:** Beim Anhalten wird der aktuelle Zustand als jüngster Eintrag gesichert („Gegenwart“). Erst danach ist Spulen möglich.
4. **Spulen = echtes Zurücksetzen:** Platz → Löserpuffer kopieren, CPU-Zustand einsetzen, Strömungsuhr und Sensoren neu lesen, ein Bild ohne Schritte zeichnen. Feld, Isothermen, Pfeile, Strömungsfeld, Sensorwerte, Bilanz, `readField`, Export und Kommando-API zeigen damit ohne Sonderweg den gewählten Zeitpunkt. Während der Cursor nicht auf der Gegenwart steht, schreibt die Laufzeit nicht in den Sensorverlauf und meldet dem Planer keine Zeit.
5. **Weiterrechnen ab früherem Punkt:** Einträge nach dem Cursor verwerfen, Sensorverlauf nach der Cursor-Zeit abschneiden, Planer zurückstellen, Zeitraffer-Rückstand nullen, Tracer neu setzen. Weiterrechnen an der Gegenwart verwirft nichts.
6. **Zeitleiste:** Ziehen rastet auf Einträge ein; Einzelschritt zurück/vor springt zum Nachbareintrag; Anfang/Ende des Puffers.

**Stufe 2 (Empfehlung: eigener Folge-Task, siehe offene Fragen im Task)**

- Bild-Journal und exakte Zwischenpositionen (Loslassen, Einzelschritt je Bild), optional Bisektion.
- Szenenstände je Eintrag (Zurückspulen vor eine Bearbeitung).
- Vorschaubilder für flüssiges Ziehen bei großen Gittern.

**Gründe:** Stufe 1 hält das Budget sicher ein, braucht keine Annahme über die Bildfolge, ist in beiden Laufzeiten gleich aufgebaut und lässt Anzeige und API unverändert. Das Journal verdoppelt die Fehlerfläche (jede künftige Eingabe der Bildschleife muss hinein) und bringt bei großen Gittern Wartezeiten im Sekundenbereich; es lohnt sich erst, wenn Messungen zeigen, dass Einrasten zu grob ist.

### 6.1 Kosten (Schätzung aus vorhandenen Messwerten, im Task zu messen)

- Ein Stufen-Dispatch der Leitung liest und schreibt 30–45 B je Zelle und dauert bei 1024² ≈ 50 µs (20 000 Durchläufe/s, `docs/architecture.md`, Messwerte Task_05). Eine Sicherung bewegt 16 B je Zelle (8 lesen, 8 schreiben) ohne Rechnung – Erwartung: höchstens ein Stufen-Dispatch. Selbst eine Sicherung je Bild (60/s) läge bei ≈ 0,3 % von 20 000 Durchläufen/s.
- Mit Strömung (1024²: 5,8 ms je Teilschritt, 2–3 Teilschritte je Bild) bewegt eine Sicherung 40 B je Zelle; Erwartung einige Zehntel Millisekunden. Bei K ≥ 4 unter 1 %.
- Die zusätzliche Diagnose je Sicherung (Reduktionspyramiden, `clear_acc`) kostet wenige Dispatches; heute läuft sie alle 0,5 s.
- Spulen auf einen Eintrag: eine Kopie in Gegenrichtung plus ein Bild ohne Schritte (Strahlung, Overlays, Sensoren, Zeichnen) – Erwartung deutlich unter 50 ms, auch bei 1024². CPU-Modus 256²: Kopie von 0,5 MiB und ein `frame({steps: 0})` (Sensoren, Bilanz, Umrechnung nach f32), Erwartung wenige Millisekunden.
- **Messplan:** Schrittrate mit/ohne Aufzeichnung bei 1024² (Leitung RKL2 und Strömung) nach dem Muster von `tests/browser/sim/gpu/step-rate.bench.test.ts`; Spullatenz = `performance.now()` vom Aufruf bis `onSubmittedWorkDone` des gezeichneten Bilds; Ergebnisse nach `docs/architecture.md`.

## 7. Sonderfälle

### 7.1 Szenenänderungen

`setScene` behält das Feld, setzt aber Löserzeit und Bilanz zurück (`setProblem`/`updateRegion` → `resetBalance`); beim Ziehen geschieht das viele Male je Sekunde. Ältere Einträge gehören dann zu anderen Koeffizienten: Pfeile, Sensorprogramm, Bilanz und jede Fortsetzung brauchen die damalige Szene.

- **Variante A (einfach):** Jede physikalisch wirksame Änderung (`!physicsUnchanged`) leert den Verlauf – wie heute die Bilanz. Reine Sensor-/Namens-/Tiefenänderungen lassen ihn stehen; neue Sensoren werden beim Spulen aus dem wiederhergestellten Feld ausgewertet.
- **Variante B (Vorschlag im Task):** Jeder Eintrag hält einen Verweis auf sein (unveränderliches) Szenendokument. Spulen vor eine Änderung muss die damalige Szene in den Löser bringen (Rasterung, bei 1024² ≈ 70 ms je kleiner Änderung, voller Aufbau mehr; Strahlungsmodell aus dem Worker), und Weiterrechnen muss sie als Kommando in die Undo-Historie stellen. Dazu kommen Vorschau-Zwischenstände beim Ziehen (keine Kommandos) und Gitterwechsel (Zustand passt nicht mehr).

Empfehlung: A in diesem Task, B als Folge-Task. Die Entscheidung liegt beim Nutzer (offene Frage im Task).

### 7.2 Zeit-Betriebsart und Modus

Der Wechsel in den Leitungs-Zeitraffer löst die Kopplung (`disposeConv(true)`, Zeit in `timeBase`), die Rückkehr koppelt neu und setzt über `setExternalClock` die Bilanz zurück. Ein Eintrag aus der anderen Betriebsart bräuchte beim Zurücksetzen denselben Umbau samt Bilanzstand. Der Genauigkeitsmodus ändert Schrittlänge, Toleranzen und das Strahlungsmodell. Empfehlung: **Verlaufsgrenze** – beide Wechsel leeren den Verlauf (wie eine Szenenänderung). Regel dazu: Alles, was heute `resetBalance` auslöst, ist eine Verlaufsgrenze, ausgenommen „Stationär lösen“.

### 7.3 „Stationär lösen“ und Reset

- „Stationär lösen“ ist ein Sprung im Zustand bei gleicher Szene: Danach sofort einen Eintrag anlegen (Kennzeichen „Sprung“), frühere Einträge bleiben. Weil jeder Eintrag seinen Bilanzstand trägt, stimmt die Bilanz auf beiden Seiten des Sprungs. Eine Neuberechnung (Stufe 2) überschreitet den Sprung nie.
- „Reset auf t = 0“ und Laden leeren den Verlauf (Annahme im Task, siehe offene Fragen).
- Geräteverlust leert den Verlauf.

### 7.4 Skriptaufgaben

`SimScheduler` entfernt einmalige Aufgaben beim Auslösen und rückt periodische weiter. Für das Weiterrechnen ab t_r braucht er eine neue Operation `rewind(t_r)`:

- periodische Aufgaben: nächste Zeit wie in `reset(t)` neu bestimmen (vorhandene Formel);
- einmalige Aufgaben, die nach t_r gefeuert haben: wieder scharf stellen – der Planer muss gefeuerte Aufgaben dafür bis zum Ende der Pufferspanne aufbewahren;
- Aufgaben, die **von einer Aufgabe** nach t_r angelegt wurden: entfernen (sie entstehen beim erneuten Auslösen wieder); vom Nutzer direkt angelegte bleiben.

Grenzen: Variablen im Skript-Worker lassen sich nicht zurückspulen. Ändert eine Aufgabe die Szene, greift 7.1 – unter Variante A endet der Verlauf an dieser Stelle, das erneute Auslösen betrifft dann nur Aufgaben ohne Szenenwirkung (Messen, Protokollieren). `sim.runFor` zählt ab der Planerzeit und muss nach `rewind` die neue Zeit sehen.

### 7.5 Sensorverlauf und Graph

`SensorLog` braucht `truncateAfter(t)`: Zeilen mit Zeit > t entfernen, `minDt` behalten. Bitgleich zum ununterbrochenen Lauf ist der Verlauf, solange in der verworfenen Zukunft keine Verdichtung stattfand (`compact` halbiert und ist nicht umkehrbar); andernfalls sind die verbliebenen Zeilen eine Teilmenge. Im Test die Kapazität so wählen, dass nicht verdichtet wird. Der Graph bekommt einen Zeit-Cursor (`SensorGraph`/`buildGraph`); verworfene Zukunft verschwindet aus dem Graphen erst beim Weiterrechnen.

Im gekoppelten Betrieb stammt der Zeitstempel einer Verlaufszeile aus der zuletzt gelesenen Strömungsuhr (`this.simTime` beim Übermitteln) und kann ein Bild nachhängen – bekannt, hier nicht zu ändern.

## 8. Testorakel

Bitgleichheit ist eine Eigenschaft der Zustandssicherung, kein physikalischer Zahlenwert: Verglichen wird ein Lauf mit sich selbst. Die physikalische Korrektheit bleibt durch die vorhandenen Tests gegen f64-Referenz und Benchmarks gesichert; die neuen Tests beweisen, dass der Verlauf nichts daran ändert.

Vergleich immer auf Bytes (`new Uint8Array(a.buffer)` bzw. `Object.is` je Zahl), nie mit Toleranz. Dafür roh lesen: `readTemperature()` liefert hi + lo + T_ref als f64 und taugt nicht; nötig sind getrennte Rohdaten von θ und lo sowie u, v, p und die acht Uhr-Plätze.

### 8.1 Löserebene, f64 (unit)

`RefHeatSolver`: N = 40 Schritte gegen (17 Schritte, sichern, 9 weitere, zurücksetzen, 23 Schritte), für explizit, RKL2 und implizit; gleich sein müssen Feld, Zeit, Schrittzahl und `readEnergy()`. Zusätzlich **Fremdinstanz**: Zustand in einen neu erzeugten Löser derselben Szene laden, 23 Schritte – gleiches Ergebnis.

### 8.2 Rechenkern CPU (unit, `CpuEngine`)

Feste Folge von `frame({steps: 3})`, N = 30 Bilder, Sicherung nach Bild 11, 7 Bilder weiter, zurücksetzen, 19 Bilder. Szenen: Leitung (Kupferstab), Thermostat PI, Sonne mit Tagesgang, Flächenstrahlung (deckt den Warmstart J auf), Zeitgrenze des Planers mit verkürztem Schritt zwischen Sicherung und Ende. Gleich sein müssen `theta`, `sensors`, `energy`, `thermostats`, `time`, `stepCount` jedes Bilds nach dem Zurücksetzen. Fremdinstanz wie oben.

### 8.3 GPU (browser)

- **Löserebene:** `GpuHeatSolver` (explizit, RKL2 s = 10, implizit), `GpuFlowSolver` (Hohlraum 64², CFL-gesteuert, nicht `dtFixed`), `GpuConvection` (beheizter Hohlraum 48²), `GpuRadiation` (zwei Platten, mit Sonne und Stellgröße). Ablauf wie 8.1, Vergleich der Rohpuffer; Fremdinstanz auf demselben Gerät. Hardware und SwiftShader (`HEAT2D_WEBGPU=swiftshader`) müssen je für sich bitgleich sein.
- **Laufzeitebene:** `SimRuntime` mit deterministischem Antrieb – Testhaken, der bei angehaltener Schleife genau ein Bild mit vorgegebener Schrittzahl rechnet und erst zurückkehrt, wenn Auftrag, Sensorwerte, Uhr und Diagnose da sind. Szenen: Kanal mit Hindernis, Konvektion mit Ventilator, Flächenstrahlung, „Haus in der Sonne mit geregelter Heizung“. Gleich sein müssen die Rohpuffer, Reglerzustände, Zeit und – weil der Haken die Diagnose an denselben Stellen auslöst – die Bilanz.
- **Gegenprobe (einmalig beim Entwickeln, nicht dauerhaft):** `lo` bzw. J aus der Sicherung weglassen → Test muss rot werden. Dauerhaft übernimmt das die Fremdinstanz.

### 8.4 Übrige Orakel

- Ring: Budget nie überschritten, ältester Eintrag überschrieben, Suche nach Zeit (binär, Rand- und Gleichstandsfälle), Abschneiden entfernt genau die späteren Einträge, Abstand K wächst mit kleinerem Budget.
- Planer: einmalige Aufgabe bei t = 100, Lauf bis 150, zurück auf 60, weiter → feuert genau einmal erneut mit Zeit 100; periodische Aufgabe (Periode 30) feuert bei 90, 120, 150; von einer Aufgabe angelegte Folgeaufgabe existiert nach dem erneuten Auslösen genau einmal.
- Sensorverlauf: `truncateAfter(t)` lässt alle Zeilen ≤ t unverändert, folgende `push` hängen an; ohne Verdichtung gleich dem ununterbrochenen Lauf.
- Bilanz der GPU außerhalb des deterministischen Antriebs: höchstens die f32-Messgrenze 1e-6·(|E| + |E₀|) neben dem ununterbrochenen Lauf.

## 9. Risiken

| Risiko | Folge | Gegenmaßnahme |
|---|---|---|
| Zustandsliste unvollständig (heute: `lo`, Randdruck in `p`, J, Reglerintegral, verkürzter Schrittplan; künftig neue Löser aus Task_23–25) | Fortsetzung weicht still ab | Fremdinstanz-Test je Löser; Regel in `docs/architecture.md`: jeder neue zustandstragende Puffer gehört in die Sicherung |
| Asynchrone Rücklesungen überholen den Sprung (Sensor-Ticket, Diagnose, Uhr aus der verworfenen Gegenwart) | alter Wert überschreibt wiederhergestellten Zustand, Verlauf wird geleert | Zähler je Sprung (wie `epoch`/`generation`), veraltete Antworten verwerfen; im zurückgespulten Zustand nicht in den Verlauf schreiben |
| Grafikspeicher reicht nicht (kein Abfrageweg, geteilte Speicher auf Tablets) | Geräteverlust oder Ruckeln | Plätze einzeln mit `out-of-memory`-Fehlerbereich anlegen, Budget senken, Vorgabe nach Gerät |
| Aufzeichnung teurer als geschätzt (Speicherbandbreite ab 2048², SwiftShader) | Ziel 2 % verfehlt | Abstand K wächst automatisch; messen statt schätzen |
| Erwartung „bitgleich wie damals“ bei Strahlung/Sonne/Thermostat | Akzeptanzkriterium nicht belegbar | Kriterium nach 4.3 fassen; Stufe 2 (Journal) macht auch diese Fälle abspielbar |
| Spulen stellt den Löser wirklich zurück – Abbruch mitten im Spulen, Geräteverlust, Szenenänderung währenddessen | Gegenwart verloren | Gegenwart ist immer ein Eintrag; Bearbeiten im zurückgespulten Zustand nach Entscheidung des Nutzers (offene Frage) |
| Skripte mit eigenem Gedächtnis | nach dem Zurückspulen inkonsistent | dokumentierte Grenze in `docs/user-guide.md` und `docs/api.md` |
| Umfang: zwei Laufzeiten, Planer, Verlauf, Design, API/MCP | Task zu groß | Aufteilung in zwei Tasks (Vorschlag im Task) |

## 10. Abgleich mit der Umsetzung (Task_26, 2026-12-03)

- Umgesetzt wie empfohlen: Stufe 1, Ring mit 60 s Zielspanne, Einrasten, Variante A, Zeit-Betriebsart/Modus als Grenze, Bearbeiten = Weiterrechnen von hier, Planer-Rückspulen nach 7.4.
- Gemessen statt geschätzt (6.1): 1024² RKL2 s = 10, Platz 8 MiB, 32 Plätze bei 256 MiB, Abstand 113 Bilder; Rate mit Aufzeichnung 99,9 % der Rate ohne; Zurücksetzen bis `onSubmittedWorkDone` 3,7 ms (Median).
- Abweichungen: Kommandonamen `history.*`; kein eigener Testhaken „deterministischer Antrieb“ – die Laufzeitebene nutzt Einzelschritte (gleiche Bildfolge); Bilanz-Zufuhr nur innerhalb der f32-Messgrenze gleich (Akkumulatoren je Diagnose). Die Auffälligkeiten aus 3.3 sind angeglichen (Reset der Regler und Einzelschritt über die Bildschleife auf der GPU).
