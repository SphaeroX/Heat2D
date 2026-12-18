# Task_78 – Automatische Fahrzeugkontur aus Alltagsfotos (Aufarbeitung)

Stand 2026-12-17, **vor** der Umsetzung geschrieben. Auftrag: Die Umrisserkennung soll die Kontur eines Fahrzeugs in Seitenansicht auch auf Alltagsfotos finden (weißes Auto vor weißer Hauswand, silberner Kleinbus vor grauer Fassade, Pflaster, Schatten, dunkle Reifen vor dunklem Boden, Bilder teils nur ≈ 436 px breit) – automatisch oder mit sehr wenig Handarbeit. Vorschlag des Nutzers: Maskierung mit einem YOLO-Modell.

**Kennzeichnung:** Lizenzen, Dateigrößen und Patentstatus sind am 2026-12-17 an den verlinkten Quellen **nachgeprüft**. Laufzeiten im Browser und erwartete Randgenauigkeiten sind, wo nicht anders vermerkt, **Abschätzungen** – es wurde in diesem Research kein Modell heruntergeladen und nichts an den Nutzerbildern gerechnet. Die Lizenzbewertung ist eine technische Einschätzung, keine Rechtsberatung.

## 0. Kurzfassung

1. Der Fehler ist kein Rauschproblem, sondern ein **Auswahlproblem**: Pinsel (Wasserscheide) und Live-Wire/Kantenfang nehmen die *stärkste* Kante im Suchbereich. Am Dach liegt 6–8 px unter der schwachen Kante Lack/Wand die starke Kante Lack/Scheibe, am Rad 5–10 px über der schwachen Kante Reifen/Schatten die starke Kante Felge/Reifen. Mehr Glättung oder ein anderer Gradient ändern daran nichts.
2. **Ohne neue Abhängigkeit** lässt sich das Auswahlproblem gezielt angehen: seitenbewusste Kantenkosten („äußerste tragfähige Kante statt stärkste Kante“), eine global optimale Rand-Verfeinerung im Band (dynamische Programmierung), Räder als Kreise mit konzentrischer Reifenkante und Bodenlinie. Das verbessert Pinsel **und** Kantenfang, bleibt aber halbautomatisch (ein grober Strich um das Auto ist weiter nötig).
3. **Wirklich automatisch** (ein Klick oder gar keiner) geht bei Weiß-vor-Weiß nur mit einem gelernten Modell, das „Auto“ als Ganzes kennt. Lizenzsauber und klein genug sind die **SAM-Abkömmlinge mit Apache-2.0** (SlimSAM ≈ 21 MB, EdgeTAM ≈ 20 MB, SAM 2.1 tiny ≈ 78 MB, jeweils fp16) über `onnxruntime-web` (MIT). Ihre Masken sind am Rand nur auf 1–3 px genau; die Verfeinerung aus Punkt 2 legt den Rand auf die Bildkante – genau die Kombination „grobe Maske → Kantenverfeinerung“.
4. **Ultralytics-YOLO (v8/11/26-seg) scheidet aus:** Code *und* Gewichte stehen unter AGPL-3.0; die Verteilung in einer MIT-App würde die ausgelieferte App faktisch unter AGPL stellen oder eine kostenpflichtige Enterprise-Lizenz verlangen. Außerdem sind die Masken (160 × 160-Prototypen) am Rand am gröbsten von allen Kandidaten.
5. **Empfehlung:** Stufe 1 (ohne Abhängigkeit) sofort umsetzen; Stufe 2 (KI-Maske, optional nachladbar) nur nach Freigabe des Nutzers – Entscheidungsvorlage in Abschnitt 5.

## 1. Befund an den Nutzerbildern

Angesehen (nur lokal, nicht im Repo): CLA Shooting Brake weiß, 436 × 217 px, vor weißem Haus; Tourneo/Transit Custom silber, ≈ 528 × 235 px, vor silbergrauer Fassade mit Glasflächen; dazu die Overlays aus Task_77.

| Stelle | Was im Bild ist | Warum die heutigen Verfahren scheitern |
|---|---|---|
| Dach hinten (CLA) vor Hauswand | Lack weiß, Wand weiß-grau, Unterschied wenige Helligkeitsstufen; 6–8 px darunter Scheibenoberkante Schwarz/Weiß | Wasserscheide trifft sich an der stärksten Kante; Live-Wire-Kosten 8 … 32 hängen nur am Gradientenbetrag (`edgeCost` in `livewire.ts`); Farbe wirkt im Pinsel nur ± 2 px um die (falsche) Wasserscheidengrenze |
| Dach vorn (Kleinbus) vor Fassade | Lack silber vor grauem Paneel, daneben Glasfläche der Fassade | wie oben; zusätzlich wechselt der Hintergrund entlang des Dachs (Paneel/Glas) |
| Radunterseite | Reifen schwarz vor Schatten/dunklem Asphalt, 5–10 px darüber Felge hell/Reifen schwarz | stärkste Kante = Felgenrand; die Reifenkante ist lokal kaum vom Pflasterrauschen zu unterscheiden |
| Schweller, Front, Heck, Motorhaube | klare Kanten | funktionieren heute (Task_77: sauber) |
| Auflösung | 436 px Bildbreite, Reifen ≈ 8 px dick, Dachholm ≈ 6 px | Glättung σ = 1 px und Sobel 3 × 3 verschmieren zwei Kanten in 6 px Abstand bereits teilweise |

Folgerung: Gesucht ist nicht „eine bessere Kante“, sondern eine Regel, **welche** von zwei parallelen Kanten die Silhouette ist. Dafür gibt es drei Informationsquellen: (a) Seite – die Silhouette ist die äußerste Kante des Objekts; (b) Form – Reifen sind Kreise um die Felge, das Dach ist glatt, der Boden unter beiden Rädern eine Gerade; (c) Semantik – ein gelerntes Modell weiß, dass der weiße Streifen über der Scheibe zum Auto gehört.

## 2. Verfahren ohne ML

### 2.1 Übersicht

| Verfahren | Quelle | Erwartung bei Weiß-vor-Weiß / Reifen-vor-Schatten | Aufwand | Laufzeit im Browser (≈ 0,25–1 MP, Schätzung) | Urteil |
|---|---|---|---|---|---|
| **Seitenbewusste Kantenkosten** (Polarität, Innen-/Außenfarbe, „äußerste tragfähige Kante“) | Mortensen & Barrett 1995/1998 (Gradientenrichtung, On-the-fly-Training) | hoch, wo die schwache Kante überhaupt sichtbar ist (2–4 Stufen über dem Rauschen genügen, weil entlang der Kante gemittelt wird) | klein–mittel (≈ 150–250 Zeilen, Kern in `livewire.ts`/`brush.ts`) | wie heute (+ 10–30 ms Vorbereitung) | **umsetzen (Stufe 1)** |
| **Band-DP** (Rand im abgewickelten Band per Viterbi, glatt, global optimal) | Amini, Weymouth & Jain 1990 | hoch; ersetzt „Wasserscheide trifft sich in der Mitte“ durch „beste glatte Kurve im Band“; überbrückt Lücken ohne Kante glatt | mittel (≈ 250 Zeilen) | 5–30 ms (Umfang ≈ 1500 Stützstellen × 25 Querlagen × 5 Übergänge) | **umsetzen (Stufe 1)**, zugleich die Verfeinerungsstufe für jede grobe Maske |
| **Räder als Kreise** (Hough auf Gradientenrichtung für die Felge, dann konzentrische Reifenkante per Radialintegral) + **Bodenlinie** (gemeinsame Tangente) | Duda & Hart 1972; Yuen et al. 1990; Atherton & Kerbyson 1999 | sehr hoch für die Radunterseite: das Integral über ≈ 100–200 Bogenpixel hebt eine Kante von 3–5 Stufen sicher aus dem Rauschen | mittel (≈ 250 Zeilen) | 20–60 ms (Stimmen nur an starken Gradienten, Radien 3–25 % der Bildhöhe) | **umsetzen (Stufe 1)** als Hilfe „Räder erkennen“ |
| **Hochskalieren kleiner Bilder** (× 2 bikubisch vor Gradient und Kontur) | Keys 1981 | mittel: trennt zwei Kanten in 6 px Abstand (dann 12 px), verbessert die Teilpixel-Lage; erzeugt keine neue Information | klein (≈ 40 Zeilen) | + 4-fache Pixelzahl, bei 436 px unkritisch (0,38 MP) | **umsetzen**, wenn die längere Seite < 640 px |
| **Farb-Strukturtensor in Oklab** (Di Zenzo) statt Sobel-Betrag je Kanal | Di Zenzo 1986; Förstner & Gülch 1987 | gering bei Weiß-vor-Weiß (Unterschied ist fast nur Helligkeit, den hat der heutige Oklab-Gradient schon); nützlich als *Richtungs*quelle und zur Trennung Kante/Textur (Kohärenz) | klein (≈ 60 Zeilen) | + 10 ms | nur als Lieferant von Richtung und Kohärenz für die Kosten |
| **GrabCut** (GMM + iterierter Min-Cut, Trimap aus Pinselband) | Rother, Kolmogorov & Blake 2004; Boykov & Kolmogorov 2004 | mittel: ein globales Farbmodell trennt Lack und Wand nicht (beide „weiß“); der Glättungsterm schneidet bevorzugt an der starken Scheibenkante – also derselbe Fehler. Erst mit *lokalen* Modellen entlang des Bands besser | groß (Max-Flow ≈ 400–600 Zeilen + GMM ≈ 250) | 0,3–2 s je Durchlauf im Band | **nicht umsetzen**: Band-DP löst das 1-D-Problem im Band exakt und billiger |
| **Aktive Konturen / Snakes**, Level-Sets (Chan–Vese) | Kass, Witkin & Terzopoulos 1988; Chan & Vese 2001 | gering–mittel: Gradientenabstieg bleibt an der nächsten oder stärksten Kante hängen, heikle Parameter | mittel | 50–500 ms | **nicht umsetzen**; die DP-Variante (Band-DP) hat dasselbe Energiemodell ohne lokale Minima |
| **Formvorwissen Dach** (glatt, konvex-ähnlich) | – | als Glattheitsterm im Band-DP enthalten; ein hartes Konvexitätsgebot wäre falsch (Antenne, Dachreling, Spiegel, Heckspoiler) | – | – | über Glattheitsgewicht, kein eigenes Verfahren |

**Patent GrabCut:** US 7,660,463 B2 („Foreground extraction using iterated graph cuts“, Microsoft, angemeldet 2004-06-03) ist laut Google Patents seit 2026-03-10 abgelaufen (angepasstes Ablaufdatum; Statusangabe von Google ohne Rechtsverbindlichkeit). Der Vorbehalt aus Task_46 entfällt damit voraussichtlich; die Ablehnung oben ist rein fachlich begründet.

### 2.2 Seitenbewusste Kantenkosten (Kernidee der Stufe 1)

Heute: Knotenkosten c = 8 + 24 · (1 − (G/G₉₈)^0,5). Neu drei Zusatzterme, alle aus vorhandenen Feldern (Oklab-Kanäle, Gradient aus `color.ts`):

1. **Lokale Normierung:** G wird nicht am Bildquantil G₉₈ gemessen, sondern am Rauschen der Umgebung: g̃ = G / (k · σ_lokal) mit σ_lokal = robustes Maß (Median des Gradienten) in einem Fenster ≈ 15 px. Vor glatter Wand ist σ_lokal klein – eine Kante von 4 Helligkeitsstufen wird dort „tragfähig“; im Pflaster ist σ_lokal groß – dort zählt nur eine deutliche Kante. Stauchung wie bisher.
2. **Polarität/Seitenfarbe (Mortensen & Barrett, „on-the-fly training“):** Aus den bereits gesetzten, sicheren Abschnitten (bzw. beim Pinsel aus den sicheren Flächen beiderseits des Bands) wird je Bandabschnitt (≈ 32 px, überlappend) die Innen- und Außenfarbe als Oklab-Mittel mit Streuung gelernt. Eine Kante bekommt Bonus, wenn 2–3 px innen die Innenfarbe **des Objekts an dieser Stelle** und außen die Außenfarbe liegt. An der Scheibenoberkante ist „außen“ (oben) Lack statt Wand → kein Bonus. Für den Kantenfang (offener Weg, keine Maske) ersatzweise die Polarität des zuletzt bestätigten Abschnitts.
3. **Äußerste tragfähige Kante:** Im Pinsel sind Innen und Außen bekannt. Statt zwei Fronten, die sich an der *stärksten* Kante treffen, gilt: von außen kommend ist die **erste** Kante mit g̃ ≥ Schwelle die Silhouette; Kanten weiter innen zählen nicht mehr. Im Band-DP ist das ein Kostenterm, der mit dem Abstand von der Außenseite wächst, sobald außen davon eine tragfähige Kante liegt. Gegenprobe gegen Hintergrundstruktur (Fenster des Hauses, Pflasterfugen): diese Kanten haben außen *und* innen Hintergrundfarbe → Term 2 verwirft sie.

Grenze: Wo Lack und Wand im Rahmen des Rauschens gleich sind (überstrahltes Weiß), gibt es keine Kante. Dann trägt nur noch die Glattheit (Band-DP überbrückt, Länge der Lücke begrenzt) – oder ein Alt-Klick wie heute. Das ist die ehrliche Grenze jedes Verfahrens ohne Semantik.

### 2.3 Band-DP (Rand-Verfeinerung)

Eingabe: eine geschlossene Grobkontur (Strichmitte des Pinsels, Rand einer ML-Maske, Live-Wire-Weg) und eine Bandbreite ± B (Pinsel: Radius; ML-Maske: 3–5 px). Die Kontur wird mit Schrittweite 1 px abgetastet (Index s), quer dazu 2B + 1 Lagen im Abstand 0,5–1 px (Index n). Gesucht n(s), das Σ Kosten(s, n(s)) + λ · (n(s+1) − n(s))² minimiert, zyklisch geschlossen (zwei Viterbi-Durchläufe mit festgehaltenem Startwert genügen). Kosten = − lokal normierter Gradient in Normalenrichtung (Vorzeichen = Polarität) − Seitenfarben-Bonus + Außen-Vorrang. Ergebnis ist die Kontur mit Teilpixel-Lage (Parabel über n) → als Vorzeichenabstand in das Feld v ∈ [0, 1] geschrieben → vorhandene Stufen `traceParts`/`traceResult`. Ecken (Radhaus/Schweller) bleiben erhalten, wenn λ dort über die Krümmung der Grobkontur abgesenkt wird.

Warum nicht die vorhandene Wasserscheide weiterverwenden: Sie entscheidet je Pixel lokal und kennt weder „außen zuerst“ noch Glattheit entlang der Kontur; genau deshalb springt sie am Dach auf die Scheibenkante.

### 2.4 Räder und Bodenlinie

1. **Felgen finden:** Hough-Kreistransformation mit Gradientenrichtung (jedes starke Kantenpixel stimmt entlang seiner Gradientenrichtung für Mittelpunkte; je Kandidat Radius-Histogramm). Suchraum bei Seitenansicht klein: Mittelpunkte im unteren Bilddrittel des Rahmens/Pinselbands, Radius 4–14 % der Fahrzeuglänge, zwei Kreise ähnlicher Größe auf ähnlicher Höhe. Die Felgenkante ist in beiden Nutzerbildern die stärkste Kreisstruktur.
2. **Reifenaußenkante:** konzentrischer Kreis mit Radius r_R ∈ [1,15; 1,7] · r_Felge; je Radius das Mittel des radialen Gradienten über den **unteren und seitlichen** Bogen (oben verdeckt das Radhaus). Maximum = Reifenradius, Teilpixel per Parabel. Mittelung über N ≈ 100–200 Pixel senkt das Rauschen um √N – deshalb findet das die Kante Reifen/Schatten, die lokal nicht tragfähig ist.
3. **Bodenlinie:** Gerade durch die tiefsten Punkte beider Reifenkreise (vorhanden: `groundAngle` in `trace.ts` für „Boden waagerecht“).
4. **Wirkung:** Die Reifenbögen unterhalb des Schwellers gehen als sichere Lage in das Feld (bzw. als sehr billiger Pfad in die Kosten); der Schatten unterhalb der Bodenlinie ist sicher Hintergrund. In der Oberfläche als Hilfe „Räder erkennen“ mit zwei verschiebbaren Kreisen (Vorschlag, vom Nutzer korrigierbar) – robust auch dann, wenn die Erkennung daneben liegt.

Grenzen: Perspektive (Rad als Ellipse) – bei echten Seitenansichten < 5 % Achsverhältnis, in der Toleranz; verdeckte oder eingeschlagene Räder → Hilfe abschaltbar.

### 2.5 Was Stufe 1 realistisch leistet

- Mit grobem Pinselstrich (Radius 10–14 px, Strich bis ≈ 6 px neben der Kante): Dach 6–8 px → erwartet ≤ 2 px, wo eine sichtbare Kante existiert; Radunterseite 5–10 px → ≤ 1,5 px über den Kreis-Fit. **Schätzung**, zu belegen an den Referenzkonturen aus Task_77 und an den neuen Szenen (Abschnitt 6).
- Kantenfang (Task_77/79) profitiert direkt von 2.2 (Term 1 und 2).
- **Nicht** erreichbar ohne ML: Auto ganz ohne Strich finden (Schwelle/Farbmodell scheitern prinzipiell, siehe Befund in `RUN_Task_78.md`), und Stellen ohne jede sichtbare Kante.

## 3. ML im Browser

### 3.1 Laufzeitumgebung

| Baustein | Lizenz | Größe (nachgeprüft) | Anmerkung |
|---|---|---|---|
| `onnxruntime-web` 1.31 | MIT | JS ≈ 0,1–0,4 MB; WASM je nach Variante 14,9 MB (CPU), 17,9 MB (JSPI), 29,5 MB (WebGPU/JSEP) – unkomprimiert, über HTTP ≈ ⅓ | WebGPU-Ausführung; Heat2D setzt WebGPU ohnehin voraus. Mehr-Thread-WASM braucht `crossOriginIsolated` (COOP/COEP-Header) – auf GitHub Pages nicht setzbar → CPU-Rückfall nur einfädig |
| `@huggingface/transformers` 4.x (transformers.js) | Apache-2.0 | ≈ 1 MB JS zusätzlich, bringt `onnxruntime-web` mit | fertige Vor-/Nachverarbeitung für SAM-Modelle; lädt Modelle standardmäßig vom Hugging-Face-Hub (für Heat2D auf eigenen Ursprung umstellen) |

Empfehlung für die Umsetzung: **`onnxruntime-web` direkt** (eine Abhängigkeit, MIT, volle Kontrolle über Laden/Cache; Vor-/Nachverarbeitung für SAM sind ≈ 100 Zeilen: Skalieren auf 1024, Normieren, Prompt-Koordinaten, Maske bilinear zurück). transformers.js ist die bequemere, aber größere Alternative.

### 3.2 Ultralytics YOLO (YOLOv8-seg, YOLO11-seg, YOLO26-seg) – Vorschlag des Nutzers

**Technik:** YOLO11n-seg 2,9 M Parameter (≈ 6 MB fp16 … 12 MB fp32 als ONNX), Masken-mAP 32,0 (COCO), s-Variante 10,1 M Parameter, Masken-mAP 37,8. Die Maske entsteht aus 32 Prototypen mit **160 × 160** Zellen bei 640 px Eingabe, also 4 Eingabepixel je Zelle, zugeschnitten auf den Rahmen und hochskaliert. Bei einem 436 px breiten Bild sind das ≈ 2,7 Bildpixel je Zelle; die Ränder sind rundlich, Spiegel/Reifenaufstand verwaschen. Vorteil: kein Prompt nötig, Klasse „car/truck/bus“ kommt mit. Die Verfeinerung (2.3) wäre zwingend, mit breitem Band (± 5–6 px) – und landet damit wieder im Einzugsbereich der Scheibenkante.

**Lizenz (nachgeprüft auf ultralytics.com/license und im Repo):**
- Code: AGPL-3.0. Gewichte: laut Ultralytics fallen alle trainierten Modelle „by default“ unter AGPL-3.0; das gilt auch für exportierte ONNX-Dateien und selbst trainierte Modelle.
- Laut Ultralytics ist eine **Enterprise-Lizenz** nötig, wenn man YOLO in einem Produkt nutzen will, ohne das *gesamte* Projekt unter AGPL-3.0 zu öffnen; Preis nur auf Anfrage. Ausnahmen (Forschung, Hobby) gelten nur bei vollständiger Offenlegung unter AGPL – eine Ausnahmeregel für MIT-Projekte gibt es nicht.
- Für Heat2D heißt das: MIT-Code darf in ein AGPL-Werk einfließen (MIT ist AGPL-verträglich), **umgekehrt nicht**. Würden YOLO-Gewichte mit der PWA oder dem Tauri-Installer verteilt, müsste die ausgelieferte App als Ganzes unter AGPL-3.0 angeboten werden; die Zusage „Heat2D ist MIT“ gälte für das Auslieferungspaket nicht mehr, und wer Heat2D weiterverwendet, erbt die AGPL-Pflichten. Bei der PWA greift zusätzlich § 13 AGPL (Quelltextangebot an Netznutzer).
- „Gewichte nur zur Laufzeit von fremdem Server nachladen“ ist keine saubere Umgehung: Ob Modellgewichte urheberrechtlich geschützt sind und ob Nachladen eine Verbindung im Sinne der Lizenz ist, ist ungeklärt; Ultralytics vertritt die strenge Lesart und setzt sie kommerziell durch. Risiko für ein MIT-Projekt: **hoch**, Nutzen gegenüber den Alternativen: keiner.

**Urteil: nicht verwenden.** Das Bedienmuster „Auto wird von selbst gefunden“ lässt sich lizenzsauber nachbilden (3.4).

### 3.3 Kandidaten mit freundlicher Lizenz

Größen: ONNX-Dateien der genannten Hugging-Face-Repos (API-Abfrage 2026-12-17). Laufzeiten: Schätzung für einen Mittelklasse-Laptop, einmalige Bildkodierung; der Prompt-Dekoder der SAM-Familie kostet danach je Klick 5–30 ms.

| Modell | Lizenz Code | Lizenz Gewichte | Größe | Prompt | Laufzeit WebGPU / WASM (Schätzung) | Randgenauigkeit | Urteil |
|---|---|---|---|---|---|---|---|
| **SlimSAM-77** (`Xenova/slimsam-77-uniform`) | Apache-2.0 | Apache-2.0 | 20,8 MB fp16 (12,2 + 8,6), 13,8 MB int8, 39,9 MB fp32 | Klick(s), Rahmen | 0,1–0,4 s / 1–3 s | Maske 256 × 256 → 1–3 px bei 436 px; kleine Details schwächer als SAM | **Kandidat 1** (kleinste Lösung) |
| **EdgeTAM** (Meta 2025, `onnx-community/EdgeTAM-ONNX`) | Apache-2.0 | Apache-2.0 | 20,2 MB fp16 (9,7 + 10,5), 13,6 MB int8, 40,5 MB fp32 | Klick(s), Rahmen | 0,1–0,4 s / 1–3 s | SAM-2-Dekoder (Masken in höherer Auflösung als SAM 1), erwartbar besser als SlimSAM | **Kandidat 2** |
| **SAM 2.1 Hiera-tiny** (`onnx-community/sam2.1-hiera-tiny-ONNX`) | Apache-2.0 | Apache-2.0 | 77,5 MB fp16 (67,0 + 10,5), 61,3 MB int8, 155 MB fp32 | Klick(s), Rahmen | 0,3–1 s / 3–8 s (eine Modellkarte nennt 2,7 s Encoder auf Apple Silicon, WASM 4 Threads) | beste Ränder der kleinen Klasse | **Kandidat 3** (Qualität vor Größe) |
| MobileSAM | Apache-2.0 | Apache-2.0 (Repo) | ≈ 40 MB fp32 (Encoder ≈ 28, Dekoder ≈ 16; nicht nachgeprüft) | Klick, Rahmen | ähnlich SlimSAM | wie SlimSAM | durch SlimSAM/EdgeTAM abgedeckt |
| EfficientSAM (Ti/S) | Apache-2.0 | Apache-2.0 | ≈ 40 MB / ≈ 100 MB (nicht nachgeprüft) | Klick, Rahmen | langsamer (kein fertiges Web-Paket gefunden) | gut | kein Vorteil |
| **EdgeSAM** | **S-Lab License 1.0 – nur nicht-kommerziell** | ebenso | ≈ 40 MB | Klick, Rahmen | schnell | gut | **ausgeschlossen** (nicht MIT-verträglich) |
| EfficientViT-SAM | Apache-2.0 | Apache-2.0 | ab ≈ 120 MB | Klick, Rahmen | – | gut | zu groß |
| SAM (ViT-B) | Apache-2.0 | Apache-2.0 | 189 MB fp16, 106 MB int8 | Klick, Rahmen | 2–5 s / > 20 s | Referenz | zu groß |
| HQ-SAM | Apache-2.0 | Apache-2.0 | ≥ SAM + Zusatzkopf | Klick, Rahmen | – | sehr gut (dafür gebaut) | zu groß; als Idee bestätigt es: SAM-Ränder brauchen Nacharbeit |
| SAM 3 | **„SAM License“ (eigene Lizenz, Nov. 2025)** | ebenso | Encoder ≥ 300 MB | Text, Klick | – | – | Lizenz und Größe ungeeignet |
| RF-DETR-Seg nano/small (Roboflow, Jan. 2026) | Apache-2.0 | Apache-2.0 (N–L; XL/2XL andere Lizenz) | 33,6 M Parameter → ≈ 65 MB fp16 (aus Parameterzahl gerechnet) | keiner (Klassen COCO) | 0,2–0,6 s / mehrere s | Masken-mAP 40,3; Ränder besser als YOLO-n, gröber als SAM | Alternative zu YOLO ohne AGPL, aber groß und ohne Klick-Korrektur |
| RTMDet-Ins tiny (OpenMMLab) | Apache-2.0 | Apache-2.0 | ≈ 6 M Parameter | keiner | schnell | YOLO-ähnlich grob | kein fertiger Web-Export; Aufwand |
| D-FINE-n / RT-DETRv2-r18 (nur Rahmen) | Apache-2.0 | Apache-2.0 | 7,9 MB fp16 (4,5 MB int8) / 40,8 MB fp16 | keiner – liefert Rahmen „car/truck/bus“ | 30–100 ms / 0,3–1 s | – (kein Rand) | **optionaler Vorsatz** für „ohne Klick“ (3.4) |
| U²-Net / U²-Net-p | Apache-2.0 | Apache-2.0 | 176 MB / 4,7 MB | keiner (auffälligstes Objekt) | 0,5–2 s | u2netp grob; nimmt Schatten gern mit | nicht steuerbar; nein |
| IS-Net (DIS) | Apache-2.0 (Repo) | uneinheitlich: das ONNX-Repo `onnx-community/ISNet-ONNX` ist als **AGPL-3.0** ausgezeichnet | 88 MB fp16 | keiner | 1–3 s | fein | Lizenzlage unklar → nein |
| BiRefNet / BiRefNet-lite | MIT | MIT | 490 MB / 114,5 MB fp16 | keiner | mehrere s (1024²) / unbrauchbar | **beste Ränder** aller Kandidaten | zu groß und zu langsam für eine PWA |
| BEN2 | MIT | MIT | 219 MB fp16 | keiner | – | sehr gut | zu groß |
| RMBG-1.4 / 2.0 (BRIA) | eigene Lizenz, **nicht-kommerziell** | ebenso (2.0 zusätzlich zugangsbeschränkt) | 44–176 MB / 234–1024 MB | keiner | – | sehr gut | **ausgeschlossen** |
| MODNet, ormbg | Apache-2.0 | Apache-2.0 | 6,6–26 MB / 44–176 MB | keiner | – | auf Personen trainiert | fachlich ungeeignet |

Trainingsdaten: SAM-Gewichte stammen aus SA-1B, die Detektoren aus COCO (Annotationen CC BY 4.0). Die jeweiligen Herausgeber stellen die Gewichte unter die genannte Lizenz; ein darüber hinausgehendes Restrisiko aus den Trainingsdaten besteht bei allen gelernten Modellen gleichermaßen und ist hier nicht bewertbar.

### 3.4 Bedienung und Kombination

- **Klick-Prompt (Standard):** Verfahren „KI-Maske“ im Dialog: ein Klick auf die Karosserie (Objekt-Saat, vorhandenes Werkzeug O), optional weitere Objekt-/Hintergrund-Klicks (H) – z. B. ein Hintergrund-Klick in den Schatten. Die Bildkodierung läuft einmal je Bild, jeder Klick danach in Millisekunden.
- **Ohne Klick:** Bei einer Seitenansicht füllt das Fahrzeug das Bild; ein **Rahmen-Prompt = Bild abzüglich 3 % Rand** plus Mittelpunkt als Objekt-Klick liefert in der Regel sofort die Fahrzeugmaske – ganz ohne Detektor. Erst wenn sich das in der Erprobung als unzuverlässig zeigt, lohnt D-FINE-n (+ 4,5–8 MB) als Rahmenlieferant.
- **Grobe Maske → Kantenverfeinerung:** Maskenrand → Band-DP (2.3) mit ± 3–4 px. Entscheidend: Die Scheibenoberkante liegt 6–8 px vom Dach entfernt, also **außerhalb** des Bands – das Auswahlproblem aus Abschnitt 1 ist durch die Maske gelöst, die Bildkante liefert nur noch die Teilpixel-Lage. Wo im Band keine Kante liegt, bleibt der Maskenrand (geglättet) stehen. Räder: Kreis-Fit (2.4) zusätzlich, denn der Übergang Reifen/Schatten ist auch für SAM eine bekannte Schwachstelle (Schatten wird teils mitgenommen).
- **Kleine Bilder:** SAM skaliert intern auf 1024 px; ein 436-px-Bild wird also ohnehin hochgerechnet, die Maske (256 × 256 bzw. höher bei SAM 2/EdgeTAM) entspricht ≈ 1,7 Bildpixeln je Zelle.
- **Einbindung:** Das Modell liefert nur ein Feld v ∈ [0, 1] in Arbeitsgröße; alles danach (Teile, Auswahl, Löcher, Knotenziel, Übernahme) ist vorhanden. API: `image.trace` mit `mode: "ai"` und `points`/`frame`; ohne geladenes Modell Fehler mit Klartext (kopflos/MCP: Modell muss lokal vorliegen).

### 3.5 Gewichte ausliefern

| Frage | Empfehlung | Begründung |
|---|---|---|
| Bündeln oder nachladen? | **Nachladen beim ersten Gebrauch** von „KI-Maske“, mit Hinweis auf Größe und Fortschrittsanzeige; Laufzeit (`onnxruntime-web`) per dynamischem `import()` | Grundgröße der App bleibt unverändert; wer das Verfahren nie nutzt, lädt nichts |
| Woher? | **eigener Ursprung** (GitHub Pages: Dateien bis 100 MB, Seite bis 1 GB) mit festem Dateinamen samt Hash; Prüfung per SHA-256 nach dem Laden | kein Abruf bei Dritten (Datenschutz: sonst geht die IP an den Hugging-Face-Hub), reproduzierbar, CSP-fähig |
| Wo liegen die Dateien im Projekt? | nicht im Git-Verlauf; Build-Schritt lädt die gepinnten Dateien (URL + SHA-256 in einer kleinen Manifestdatei) nach `public/models/`; in CI zwischenspeichern | Repo bleibt klein, Herkunft und Lizenz dokumentiert |
| Offline-PWA | Modell und ORT-WASM **nicht** in den Workbox-Precache (heute `maximumFileSizeToCacheInBytes` = 12 MB, `globPatterns` enthält `wasm` → die ORT-WASM-Dateien mit 15–30 MB ausdrücklich ausnehmen); stattdessen nach dem ersten Laden in Cache Storage (Laufzeit-Cache „CacheFirst“ oder eigener Cache-Eintrag), danach offline nutzbar | Installation der PWA bleibt schnell; Speicherbedarf nur bei Nutzung |
| Tauri | gleicher Weg (Nachladen in den App-Datenordner bzw. WebView-Cache) **oder** als Ressource in den Installer (+ 20–80 MB); CSP ist `null`, kein Hindernis | Empfehlung: gleicher Nachlade-Weg, ein Codepfad |
| fp16 oder int8? | fp16 auf WebGPU (Feature `shader-f16` prüfen, sonst fp32-Datei), int8 nur für den CPU-Rückfall | int8-Quantisierung kostet bei SAM-Encodern sichtbar Randqualität |
| Lizenzhinweise | `THIRD_PARTY_LICENSES.md` um Abschnitt „Modelle“ (Name, Herkunft, Lizenz, Hash) erweitern; `npm run licenses` deckt nur npm-Pakete ab | Apache-2.0 verlangt Lizenztext und Hinweise |

**Größenbudget (Vorschlag):** Grundpaket + 0 MB; einmaliger Nachlade-Umfang ≤ 60 MB unkomprimiert (Modell ≈ 20 MB + ORT-WebGPU-WASM ≈ 30 MB, über die Leitung ≈ 25–30 MB); Obergrenze 110 MB, falls SAM 2.1 tiny gewählt wird.

## 4. Empfehlung

**Zwei Stufen, die sich ergänzen – Stufe 1 ist in beiden Fällen nötig.**

**Stufe 1 – ohne neue Abhängigkeit (darf laut Task direkt umgesetzt werden):**
1. Neue Rand-Verfeinerung `refineBand` (Band-DP, 2.3) mit seitenbewussten Kosten (2.2) als eigenes Kernmodul; der Pinsel nutzt sie anstelle von „Wasserscheidengrenze ± 2 px“ (die Wasserscheide bleibt als Startlage), der Kantenfang erhält die lokal normierten, polaritätsbewussten Kosten.
2. Hilfe „Räder erkennen“ (2.4): zwei Kreise + Bodenlinie, als sichere Lage im Feld.
3. Hochskalieren × 2 für Bilder mit längerer Seite < 640 px (2.1).
4. Testszenen und Kennzahlen aus Abschnitt 6; Abnahme an den beiden Nutzerbildern gegen die Referenzkonturen aus Task_77.

**Stufe 2 – KI-Maske, nur nach Freigabe (neue Abhängigkeit + Modellgewichte):**
5. `onnxruntime-web` (MIT), nachgeladen; ein SAM-Abkömmling unter Apache-2.0; Klick- bzw. Vollbild-Rahmen-Prompt; Maske → `refineBand`.
6. **Modellwahl per Messung, nicht aus der Literatur:** kurzer Vorversuch (außerhalb des Produktivcodes) mit SlimSAM-77, EdgeTAM und SAM 2.1 tiny an den beiden Nutzerbildern; Kennzahlen aus Abschnitt 6 gegen die Referenzkonturen, dazu Laufzeit WebGPU. Erwartung: EdgeTAM oder SlimSAM genügen *zusammen mit* der Verfeinerung; SAM 2.1 tiny nur, wenn das Dach bei den kleinen Modellen nicht in der Maske liegt.

Warum diese Reihenfolge: Die Verfeinerung entscheidet in beiden Wegen über die letzten Pixel; mit ihr wird schon der Pinsel deutlich besser, und die KI-Maske ohne sie wäre am Rand nicht genau genug (1–3 px, Schatten). Umgekehrt löst nur die Maske das Versprechen „automatisch“ ein und hilft dort, wo keine sichtbare Kante existiert.

**Ausdrücklich nicht:** Ultralytics-YOLO (AGPL), EdgeSAM und RMBG (nicht-kommerziell), SAM 3 (eigene Lizenz), BiRefNet/BEN2 (Größe), voller GrabCut und Snakes (fachlich unterlegen gegenüber Band-DP).

## 5. Entscheidungsvorlage für den Nutzer

| | **Option A – nur klassisch** | **Option B – klassisch + KI-Maske klein (empfohlen)** | **Option C – wie B mit SAM 2.1 tiny** | Option D – YOLO-seg (Vorschlag) |
|---|---|---|---|---|
| Bedienung | grober Pinselstrich ums Auto, „Räder erkennen“ | **ein Klick** aufs Auto (oder keiner), Korrektur-Klicks; Pinsel bleibt | wie B | kein Klick, keine Korrektur außer Pinsel |
| Neue Abhängigkeit | keine | `onnxruntime-web` (MIT) + Modell SlimSAM-77 oder EdgeTAM (Apache-2.0) | `onnxruntime-web` (MIT) + SAM 2.1 Hiera-tiny (Apache-2.0) | `onnxruntime-web` + Ultralytics-Gewichte (**AGPL-3.0**) |
| Nachlade-Größe (einmalig, nur bei Nutzung) | 0 MB | Modell ≈ 20 MB + Laufzeit ≈ 30 MB (unkomprimiert; Leitung ≈ 25–30 MB) | Modell ≈ 78 MB + Laufzeit ≈ 30 MB | Modell 6–20 MB + Laufzeit ≈ 30 MB |
| Grundgröße der App | unverändert | unverändert | unverändert | unverändert |
| Lizenzrisiko | keins | gering (MIT + Apache-2.0, Hinweise in `THIRD_PARTY_LICENSES.md`) | gering | **hoch** – App-Paket faktisch AGPL oder Enterprise-Lizenz nötig |
| Erwartung Dach Weiß-vor-Weiß | gut, wo eine Kante sichtbar ist; sonst Handarbeit | gut bis sehr gut (Semantik + Kante) | sehr gut | mäßig (grobe Maske, breites Band → wieder Scheibenkante) |
| Erwartung Radunterseite | sehr gut (Kreis-Fit) | sehr gut (Kreis-Fit; Maske allein nimmt teils Schatten mit) | sehr gut | mäßig ohne Kreis-Fit |
| Offline | ja | ja, nach dem ersten Laden | ja, nach dem ersten Laden | ja |
| Aufwand | mittel | mittel + mittel (Laden, Cache, Worker, UI, Doku, Lizenzdatei) | wie B | wie B |
| Offene Unsicherheit | Wirkung an echten Fotos erst nach Messung | Modellwahl und Laufzeit erst nach Vorversuch | Größe; Laufzeit ohne WebGPU-fp16 | – |

**Freigabe nötig:** für B und C ja (neue Abhängigkeit und Modellgewichte = Stack-Änderung); für A nein. Vorschlag: A jetzt umsetzen (ist Bestandteil von B/C), parallel die Entscheidung B oder C einholen; D nicht weiterverfolgen.

## 6. Testorakel

Grundsatz wie in Task_45/46: synthetische Fotos mit **analytisch bekannter Sollform**, erzeugt im Test (keine Bilddateien, keine Fremdfotos im Repo), Kennzahlen unabhängig vom geprüften Code. Erweiterung von `tests/unit/core/trace/photo-fixtures.ts`.

### 6.1 Neue Szenen

Sollform unverändert (Karosserie, Dachtrapez, zwei Räder r = 32, Bild 640 × 260). Wichtig ist, dass die Szenen die **Geometrie des Fehlers** nachbilden: eine starke Kante wenige Pixel *innerhalb* der schwachen Silhouettenkante.

| Szene | Inhalt | Bildet nach |
|---|---|---|
| **E** „Weiß vor weißer, strukturierter Wand“ | Lack (238, 238, 241); Wand (224, 224, 227) mit Putzrauschen ± 3 und zwei dunklen Hausfenstern, davon eines hinter dem Dach; Scheibenband (40, 46, 54) beginnt **6 px unter der Dachkante** und 5 px hinter den Dachschrägen; Boden grau mit Fugenraster | Dach vor Hauswand (CLA) |
| **F** „Reifen vor dunklem Boden mit Schatten“ | Reifen (28, 28, 31); Boden (52, 52, 56) mit Pflasterrauschen ± 6 und Fugen; Schatten-Ellipse (vorhandene Funktion `shadow`) drückt den Boden unter dem Auto auf ≈ (36, 36, 39); **Felge** (175, 175, 180) mit Radius 22 und Speichen → starke Kante 10 px innerhalb der Reifenkante | Radunterseite |
| **G** „klein“ | E und F kombiniert, auf **436 × 177** gerendert (Sollform mitskaliert, Faktor 0,68), JPEG-Ersatz (`jpegLike`) | Bildschirmfoto des Nutzers |
| **H** „silber vor grauem Paneel/Glas“ | Lack (200, 202, 206); Hintergrund wechselt entlang des Dachs zwischen Paneel (176, 178, 182) und Glas (150, 170, 180) mit senkrechten Fugen | Kleinbus vor Fassade |

Kontrastwahl: 14 Stufen Lack/Wand bei Rauschen ± 3 (E) und 16–24 Stufen Reifen/Boden bei Rauschen ± 6 (F) entsprechen dem Augenschein der Nutzerbilder; ein zusätzlicher Härtefall E′ mit nur 6 Stufen prüft, dass das Verfahren dann **nicht** auf die Scheibenkante springt, sondern glatt überbrückt (Schranke unten gelockert).

### 6.2 Kennzahlen

- **IoU** gegen `carMask()` (vorhanden).
- **Mittlerer Randabstand** d̄: Mittel aus beiden Richtungen, d̄ = ½ · (mittl. Abstand Ergebnis → Soll + mittl. Abstand Soll → Ergebnis), Ergebnis mit `densify` auf ≤ 0,5 px abgetastet, Soll aus `carBoundary()`.
- **95-%-Randabstand** d₉₅: 95-%-Quantil der vereinigten Abstände beider Richtungen (robuste Variante des vorhandenen `hausdorff`).
- **Abschnittswerte:** dieselben Maße getrennt für **Dach** (Sollpunkte mit y < 100) und **Radunterseite** (Sollpunkte auf den unteren Radhalbkreisen). Nötig, weil das Dach nur ≈ 20 % und die Radbögen ≈ 18 % des Umfangs sind: ein 7-px-Fehler am halben Dach (wie in den Nutzerbildern) hebt d̄ global nur um ≈ 0,7 px und fiele durch eine globale Schranke von 1,5 px nicht auf.
- Neue Hilfsfunktionen im Fixture: `boundaryDistances(result, target)` → { mean, p95 }, `segment(points, pred)`.

### 6.3 Vorgeschlagene Schranken

Begründung der Größenordnung: Fläche der Sollform ≈ 40 460 px², Umfang ≈ 1 150 px. Ein gleichmäßiger Randversatz δ ändert die IoU um ≈ δ · Umfang / Fläche ≈ 2,8 % je Pixel → IoU ≥ 0,97 entspricht d̄ ≲ 1,1 px; in Szene G (Faktor 0,68) sind es ≈ 4,2 % je Pixel → dort IoU ≥ 0,95. Kantenglättung des Fixtures und Kurvenanpassung (Detail 1 px) kosten erfahrungsgemäß 0,3–0,5 px.

| Prüfung | Eingabe | Schranke |
|---|---|---|
| **Beleg des Befunds** (heutiger Pinsel, Szene E, Strich 5 px außerhalb der Kante, Radius 12) | – | Abschnitt Dach: d̄ ≥ 3 px (Test dokumentiert den Fehler und schlägt nach der Verbesserung in die Gegenrichtung um: ≤ 1,5 px) |
| Pinsel neu, Szene E | Strich mit Versatz ± 5 px (fester Zufallsstartwert), Radius 12 | global d̄ ≤ 1,5 px, d₉₅ ≤ 4 px, IoU ≥ 0,97; Dach: d̄ ≤ 1,5 px, max ≤ 3 px |
| Pinsel neu, Szene F + „Räder erkennen“ | wie oben | global wie E; Radunterseite: d̄ ≤ 1 px, max ≤ 2,5 px |
| Räder erkennen, Szenen C, D, E, F | Rahmen | Mittelpunkte ≤ 1 px, Reifenradius ≤ 1 px, Bodenlinie ≤ 1 px Höhe, ≤ 0,3° |
| Pinsel neu, Szene G (klein) | Strich ± 3 px, Radius 8 | d̄ ≤ 1,5 px, d₉₅ ≤ 4 px, IoU ≥ 0,95 |
| Pinsel neu, Szene H | wie E | wie E |
| Härtefall E′ (6 Stufen) | wie E | Dach: max ≤ 4 px (kein Sprung auf die Scheibenkante in 6 px), IoU ≥ 0,96 |
| **Masken-Verfeinerung** `refineBand` | Sollmaske künstlich vergröbert: auf ¼ verkleinert und zurück, um (± 3, ± 3) px verschoben, Rand mit σ = 2 px verschmiert; zusätzlich Variante „Schatten mitgenommen“ (Maske unter dem Auto bis 6 px unter die Bodenlinie) | Szenen E, F, H: d̄ ≤ 1,0 px, d₉₅ ≤ 3 px, IoU ≥ 0,975; Variante Schatten mit Räder-Hilfe: Radunterseite max ≤ 2,5 px |
| Kantenfang (`EdgeSnapper.path`) Szene E, Dach | zwei Klicks an den Dachenden | größter Abstand zur Dachkante ≤ 2 px (heute ≈ 6 px) |
| Bestand | alle Tests aus Task_45/46/77 | unverändert grün, Schranken nicht gelockert |
| Laufzeit (Node, großzügig) | 1024 × 416 | Verfeinerung + Räder < 300 ms zusätzlich; Pinsel gesamt weiter < 1 s |

Die vergröberte Sollmaske ist das Orakel für die ML-Stufe **ohne** Modell im Test: Sie prüft genau den Teil, der im Repo liegt (Maske → Kontur), deterministisch und offline. Das Modell selbst wird nicht in Vitest geladen (Gewichte nicht im Repo, Laufzeit, Determinismus); dafür:
- **Lokale Abnahme** an den beiden Nutzerbildern (nicht im Repo) gegen die Referenzkonturen aus Task_77 (Pfad-Werkzeug + Kantenfang + Alt-Klicks): Ziel d̄ ≤ 1,5 px, d₉₅ ≤ 4 px, Dach und Radunterseite je max ≤ 3 px; Zahlen und Bildschirmfotos in den Task.
- **Ein opt-in-E2E** (Umgebungsvariable, nicht in der Gesamt-Suite): Modell laden, Szene E als Bild, Klick in die Mitte → IoU ≥ 0,95. Synthetische Szenen liegen außerhalb der Trainingsverteilung; der Test prüft die Verdrahtung, nicht die Modellqualität.

## 7. Quellen

Verfahren:
- E. N. Mortensen, W. A. Barrett, „Intelligent Scissors for Image Composition“, SIGGRAPH 1995, doi:10.1145/218380.218442 – https://dl.acm.org/doi/10.1145/218380.218442
- E. N. Mortensen, W. A. Barrett, „Interactive Segmentation with Intelligent Scissors“, Graphical Models and Image Processing 60 (1998) 349–384, doi:10.1006/gmip.1998.0480 – https://doi.org/10.1006/gmip.1998.0480
- A. A. Amini, T. E. Weymouth, R. C. Jain, „Using Dynamic Programming for Solving Variational Problems in Vision“, IEEE PAMI 12 (1990) 855–867, doi:10.1109/34.57681 – https://doi.org/10.1109/34.57681
- M. Kass, A. Witkin, D. Terzopoulos, „Snakes: Active Contour Models“, IJCV 1 (1988) 321–331 – https://doi.org/10.1007/BF00133570
- T. F. Chan, L. A. Vese, „Active Contours Without Edges“, IEEE TIP 10 (2001) 266–277 – https://doi.org/10.1109/83.902291
- C. Rother, V. Kolmogorov, A. Blake, „GrabCut“, ACM TOG 23 (2004) 309–314 – https://doi.org/10.1145/1015706.1015720
- Y. Boykov, V. Kolmogorov, „An Experimental Comparison of Min-Cut/Max-Flow Algorithms“, IEEE PAMI 26 (2004) 1124–1137 – https://doi.org/10.1109/TPAMI.2004.60
- US 7,660,463 B2 (GrabCut-Patent, Status/Ablauf) – https://patents.google.com/patent/US7660463B2/en
- S. Di Zenzo, „A Note on the Gradient of a Multi-Image“, CVGIP 33 (1986) 116–125 – https://doi.org/10.1016/0734-189X(86)90223-9
- R. O. Duda, P. E. Hart, „Use of the Hough Transformation to Detect Lines and Curves in Pictures“, CACM 15 (1972) 11–15 – https://doi.org/10.1145/361237.361242
- H. K. Yuen, J. Princen, J. Illingworth, J. Kittler, „Comparative Study of Hough Transform Methods for Circle Finding“, Image and Vision Computing 8 (1990) 71–77 – https://doi.org/10.1016/0262-8856(90)90059-E
- T. J. Atherton, D. J. Kerbyson, „Size Invariant Circle Detection“, Image and Vision Computing 17 (1999) 795–803 – https://doi.org/10.1016/S0262-8856(98)00160-7
- R. Keys, „Cubic Convolution Interpolation for Digital Image Processing“, IEEE TASSP 29 (1981) 1153–1160 – https://doi.org/10.1109/TASSP.1981.1163711
- Vorarbeiten im Projekt: `docs/research/Task_45-konturerkennung.md`, `docs/research/Task_46-konturauswahl-fotos.md`

Lizenzen, Modelle, Laufzeit (abgerufen 2026-12-17):
- Ultralytics-Lizenzseite (AGPL-3.0/Enterprise, Gewichte) – https://www.ultralytics.com/license ; Lizenzdatei – https://github.com/ultralytics/ultralytics/blob/main/LICENSE ; YOLO11-Kennzahlen – https://docs.ultralytics.com/models/yolo11/
- GNU-Lizenzliste (Verträglichkeit Expat/MIT → (A)GPL) – https://www.gnu.org/licenses/license-list.html#Expat ; AGPL-3.0 § 13 – https://www.gnu.org/licenses/agpl-3.0.html
- Segment Anything (Apache-2.0) – https://github.com/facebookresearch/segment-anything ; SAM 2 (Apache-2.0) – https://github.com/facebookresearch/sam2 ; SAM 3 („SAM License“) – https://github.com/facebookresearch/sam3/blob/main/LICENSE
- SlimSAM-77 ONNX – https://huggingface.co/Xenova/slimsam-77-uniform ; EdgeTAM – https://github.com/facebookresearch/EdgeTAM , https://huggingface.co/onnx-community/EdgeTAM-ONNX ; SAM 2.1 tiny ONNX – https://huggingface.co/onnx-community/sam2.1-hiera-tiny-ONNX ; SAM ViT-B ONNX – https://huggingface.co/Xenova/sam-vit-base
- MobileSAM (Apache-2.0) – https://github.com/ChaoningZhang/MobileSAM ; EfficientSAM (Apache-2.0) – https://github.com/yformer/EfficientSAM ; EdgeSAM (S-Lab License 1.0, nicht-kommerziell) – https://github.com/chongzhou96/EdgeSAM/blob/master/LICENSE ; EfficientViT-SAM – https://github.com/mit-han-lab/efficientvit ; HQ-SAM – https://github.com/SysCV/sam-hq
- RF-DETR (Segmentierung, Apache-2.0) – https://github.com/roboflow/rf-detr , https://blog.roboflow.com/rf-detr-segmentation/ ; RT-DETR – https://github.com/lyuwenyu/RT-DETR , https://huggingface.co/onnx-community/rtdetr_v2_r18vd-ONNX ; D-FINE – https://github.com/Peterande/D-FINE , https://huggingface.co/onnx-community/dfine_n_coco-ONNX ; RTMDet (MMDetection, Apache-2.0) – https://github.com/open-mmlab/mmdetection
- BiRefNet (MIT) – https://github.com/ZhengPeng7/BiRefNet , https://huggingface.co/onnx-community/BiRefNet_lite-ONNX ; BEN2 (MIT) – https://huggingface.co/onnx-community/BEN2-ONNX ; U²-Net (Apache-2.0) – https://github.com/xuebinqin/U-2-Net ; IS-Net/DIS – https://github.com/xuebinqin/DIS , https://huggingface.co/onnx-community/ISNet-ONNX ; RMBG-1.4/2.0 (BRIA, nicht-kommerziell) – https://huggingface.co/briaai/RMBG-1.4 , https://huggingface.co/briaai/RMBG-2.0 ; MODNet – https://huggingface.co/Xenova/modnet ; ormbg – https://huggingface.co/onnx-community/ormbg-ONNX
- onnxruntime-web (MIT; Dateigrößen 1.31.1) – https://www.npmjs.com/package/onnxruntime-web , https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/ ; WebGPU-Ausführung – https://onnxruntime.ai/docs/tutorials/web/ep-webgpu.html ; transformers.js (Apache-2.0) – https://github.com/huggingface/transformers.js
- GitHub-Pages-Grenzen – https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits
