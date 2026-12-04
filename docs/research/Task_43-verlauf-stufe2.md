# Task_43: Verlauf Stufe 2 – exakte Zwischenpositionen, Szenenstände, Vorschau

Aufarbeitung zu Task_43, Fortsetzung von [Task_26](Task_26-verlaufspuffer.md) (Abschnitt „Stufe 2“ und
Revolve-Absatz). Eigene Herleitung, kein Energy2D-Quelltext. Quellen: A. Griewank, A. Walther, „Algorithm 799:
Revolve“, ACM TOMS 26 (2000) 19–45 (binomiales Checkpointing); Task_26 Research, Abschnitte 4.3 und 8.

## 1. Bild-Journal und exakte Zwischenpositionen

**Befund Task_26:** Schlüsselzustände liegen alle K Bilder (K aus Budget und 60 s Zielspanne, bei 1024² auf der
GPU K = 113). Dazwischen konnte nur eingerastet werden.

**Ansatz:** Der Zustand nach Bild i ist eine deterministische Funktion des Zustands vor dem Bild und der
**Eingaben des Bilds**. Werden die Eingaben je Bild protokolliert (Journal), ist jede Position i im Fenster durch
„Schlüssel ≤ i einsetzen + Bilder nachrechnen“ bitgleich erreichbar – vorausgesetzt, der Schlüssel enthält den
vollständigen Zustand (Task_26: `stateRegions()`, CPU-Teil, Regler, Sonnenablage, Strahlungs-J) und die Eingaben
sind vollständig.

**Eingaben je Bild:**

| Laufzeit | Eingaben im Journal | nicht nachrechenbar (Kette endet bis zum nächsten Schlüssel) |
|---|---|---|
| CPU (f64, `CpuEngine`) | angeforderte Schritte, Wärmetropfer, Zeitgrenze des Planers | Partikel (nicht im Zustand, Task_38) |
| GPU (`SimRuntime`) | Schritte, Zeitschritt Δt | Strömung/Konvektion, Strahlung, Sonne, Thermostat/Thermistor/Zeitprofile, Wärmetropfer, Partikel |

Die CPU-Liste ist kurz, weil der f64-Kern alle Regler, die Sonnenablage und J synchron im Bild rechnet und alles
davon im Schlüssel steckt; er ruft beim Nachrechnen exakt dieselbe `frame()`-Funktion auf. Auf der GPU hängen die
asynchronen Eingänge (Rücklesungen der Sensoren für Thermostate, Strahlungsmodell aus dem Worker, Strömungsuhr)
vom Zeitpunkt der Rücklesung ab; sie werden deshalb nicht protokolliert, solche Bilder rasten weiter ein.

**Zeitschritt auf der GPU:** Der Schritt-Uniform gilt je Auftrag (`writeBuffer` wirkt beim Absenden). Das
Nachrechnen sendet daher je Bild einen eigenen Auftrag mit dem aufgezeichneten Δt (`replayHeatFrames`), wie im Lauf.

**Doppelte Position:** Der Controller sichert nach dem Bild; das letzte Journal-Bild ist dann genau der neue
Schlüssel (gleiche Zeit und Schrittzahl) und wird weggelassen.

**Orakel:** Ununterbrochener Lauf mit derselben Bildfolge (wechselnde Schrittzahl, Wärmetropfer, Zeitgrenze):
θ, Sensoren, Bilanz, Thermostate, Zeit und Schrittzahl jeder Position bitgleich, rückwärts und vorwärts, auch nach
dem Weiterrechnen ab einer Zwischenposition (`tests/unit/sim/cpu/history-frames.test.ts`, vier Szenen inkl. PI-
Thermostat, Sonne, Flächenstrahlung); GPU-Löser mit Δt-Wechsel byteweise (`tests/browser/sim/gpu/history-frames.test.ts`).

## 2. Bisektion mit Arbeitsplätzen (Wartezeit)

Ein Sprung auf Bild k hinter einem Schlüssel kostet k ≤ K nachgerechnete Bilder. Der häufige Fall „Bild für Bild
zurück“ kostete ohne Hilfe Σk = K²/2. Revolve (Griewank & Walther) minimiert die Gesamtarbeit eines vollständigen
Rückwärtslaufs bekannter Länge mit c Zuständen; hier reicht die einfache binäre Variante: Beim Nachrechnen von
Start s nach k werden Mittelpunkte m₁ = s + ⌊(k − s)/2⌋, m₂ = m₁ + ⌊(k − m₁)/2⌋, … als **Arbeitsplätze** abgelegt
(höchstens `WORK_SLOTS` = 4 zusätzliche Zustände, nur für den gerade gespulten Eintrag). Start ist die größte der
Positionen Schlüssel, Arbeitsplatz ≤ k, aktuelle Position ≤ k (vorwärts: 1 Bild).

Zählmodell (`tests/unit/sim/history/journal.test.ts`): voller Rückwärtslauf über K Bilder ≤ K·(log₂K + 2)
Bilder (gemessen K = 32: 74, K = 56: 155, K = 360: 2001; ohne Arbeitsplätze 528, 1596, 64 980), Einzelsprung ≤ K.
Auf der GPU entfallen die Arbeitsplätze (Speicher je Platz 8 MiB bei 1024²; dort zählt der Einzelsprung).

**Wartezeit (Messung):**

- CPU, Kupferstab 96 × 48, K = 24: jeder Sprung ≤ K Bilder, Wandzeit ≤ 3·K·Bildzeit (Test, großzügig).
- GPU 1024² RKL2, Standardbudget (K = 113, 36 Schritte je Bild ≈ Bildbudget 12 ms), Entwicklungs-GPU:
  1 Bild 12 ms, K/2 632 ms, K 1291 ms (`history-rate.bench.test.ts`).

Die Annahme des Tasks „≤ 200 ms bei 1024²“ gilt also für Sprünge bis ≈ 16 Bilder (Schritt zurück/vor,
Nachbarschaft der Schlüssel); ein Sprung in die Mitte zwischen zwei Schlüsseln dauert bei 1024² und vollem
Bildbudget bis ≈ 1,3 s. Gegenmaßnahme in der Bedienung: Beim Ziehen am Regler verwirft der Controller überholte,
noch nicht begonnene Spulaufträge (nur der letzte wird eingesetzt). Schlüssel selbst bleiben bei ≈ 3 ms.

## 3. Szenenstände (Variante B)

Task_26 Variante A: jede physikalisch wirksame Bearbeitung leert den Verlauf. **Variante B:** Jeder Eintrag trägt
das Szenendokument, mit dem er gerechnet wurde (Referenz, keine Kopie – die Dokumente sind unveränderlich, Speicher
je Stand ≈ Größe der Szene, vernachlässigbar neben 8 B je Zelle). Eine Bearbeitung legt nach der Übernahme einen
Schlüssel mit der neuen Szene an; das Journal des vorigen Eintrags endet dort. Spulen auf einen Eintrag eines anderen
Stands übernimmt erst dessen Szene (Rasterung, gleicher Löser) und setzt dann den Zustand ein; der Editor übernimmt
die Szene als Bearbeitungsschritt `replaceScene` (Rückgängig stellt den neueren Stand wieder her).

**Grenzen bleiben:** neues Gitter oder anderes T_ref (anderer Zustand), Zeit-Betriebsart, Genauigkeitsmodus,
Reset, Laden, Geräteverlust. Auf der GPU zusätzlich: ändert die Bearbeitung die Zustandsgröße (z. B. Strahlung neu
an, J-Puffer), legt der Ring neu an.

**„Stationär lösen“:** Sprung ohne Bild – das Journal endet (`breakChain`), danach Schlüssel mit Kennzeichen
`steady` wie in Task_26; eine Neuberechnung überschreitet den Sprung nie.

**Orakel:** Lauf A 9 Bilder → Szene B → 5 Bilder. Spulen in Stand A: Szene A gilt wieder, Bild 7 bitgleich zum
reinen Lauf A, Weiterrechnen = Lauf A; Spulen in Stand B: Bilder bitgleich zum Lauf „A dann B“; Gitterwechsel leert.

## 4. Vorschaubild und Video aus dem Puffer

- **Vorschau:** Blockmittel der Temperatur je Eintrag (Kantenlänge b = ⌈max(nx, ny)/96⌉), CPU aus dem gesicherten
  f64-Feld, GPU durch Rücklesen von θ (f32) aus dem Platz (`GpuHistory.encodeCopyOut`) + T_ref. Farben: Farbskala
  der Ansicht über den Bereich des Bilds selbst. Anzeige beim Überfahren der Zeitleiste, je Eintrag einmal geladen.
- **Video:** Positionen des Puffers (höchstens 600, gleichmäßig mit Anfang und Ende) nacheinander einsetzen, je
  Bild auf die Anzeige warten und mit WebCodecs (VP9/VP8, WebM) im Bildtakt 30/s aufnehmen – ohne neu zu rechnen.
  Danach zurück in die Gegenwart.

## 5. Entscheidung per Delegation

- Journal im f64-Kern vollständig, auf der GPU nur für reine Leitungsbilder (asynchrone Eingänge rasten ein).
- Bisektion mit 4 Arbeitsplätzen auf der CPU; auf der GPU keine Arbeitsplätze.
- Variante B mit Szenendokument je Eintrag; Editor über `replaceScene` (ein Undo-Schritt je Wechsel beim Spulen;
  Rückgängig im zurückgespulten Zustand gilt wie jede Bearbeitung als „Weiterrechnen von hier“).
- Der Rechenkern `CpuEngine` bleibt standardmäßig bei Variante A (`setSceneStates(false)`, für bestehende Tests und
  Skripte ohne Laufzeit); der Worker schaltet Variante B ein.
- Wartezeit > 200 ms bei weiten Sprüngen auf großen Gittern wird hingenommen und gemeldet (Abschnitt 2).
