# Task_06 – Szenenmodell und Rasterung: Teilzellen-Abdeckung und Mischungsregel

> Wann lesen: bevor du Rasterung, Stoffwert-Mischung, Wärmequellen-Verteilung oder feste Körper änderst (Task_07, 08, 12, 13, 14, 16). Ergänzt das verbindliche Leitungsschema aus `docs/research/Task_04-referenzloeser-waermeleitung.md` um **Halbzellen-Leitfähigkeiten** (Abschnitt 3.4 unten). Umsetzung: `src/sim/raster/` (CPU-Referenz `raster-cpu.ts`, GPU-Kernel `raster.wgsl`, identischer Ablauf).

Stand: 2026-12-02. Alle Größen in SI, integrale Größen pro Meter Tiefe.

## 1. Ausgangslage

- Bericht, Abschnitt „Finite Volumen mit Teilzellen-Abdeckung statt Treppenstufen“: Formen analytisch als Abstandsfeld auswerten, je Zelle Volumenanteil und je Zellfläche offenen Flächenanteil berechnen; Wärmekapazität volumengewichtet, Flächenleitfähigkeit als Reihenschaltung. Die Rangfolge ist dort als Ingenieururteil markiert (keine Vergleichsstudie).
- Henning-Bericht (Bericht, Abschnitt Energy2D): Energy2D bildete ein 1-Zellen-Rechteck auf 3 Zellen, ein 10×10-Rechteck auf 120 Zellen ab; Quellen 20–50 % zu stark.
- Task_04 hat nur zellweise Stoffwerte mit harmonischem Flächenmittel festgelegt; die Mischungsregel für Teilzellen war offen (Einhängepunkt `gx`/`gy`).

Hier entschieden: Abdeckungsverfahren (2), Mischungsregel (3), Ausgabefelder und Zusammenbau (4), Änderungserkennung/GPU (5).

## 2. Geometrie: Abdeckung einer Teilzelle

### 2.1 Abstandsfelder

Je Form ein vorzeichenbehaftetes Abstandsfeld `d` (negativ innen) mit äußerer Einheitsnormale `n`, ausgewertet in lokalen Koordinaten (Drehung um die Position):

| Form | Abstandsfeld | Genauigkeit |
|---|---|---|
| Rechteck (Halbmaße a, b) | `q = |p| − (a, b)`; außen `|max(q,0)|`, innen `max(q_x, q_y)` | exakt |
| Polygon | Abstand zur nächsten Kante, Vorzeichen per Kreuzungszahl (Verfahren nach I. Quilez, „2D distance functions“) | exakt |
| Ellipse (Halbachsen a, b) | `d ≈ k₀(k₀ − 1)/k₁` mit `k₀ = |p/(a,b)|`, `k₁ = |p/(a²,b²)|`; Kreis exakt | exakt auf dem Rand, Fehler O(d²·κ) daneben |

### 2.2 Halbebene ∩ Rechteck (exakte Formel, eigene Herleitung)

In einer Teilzelle `h_x × h_y` wird die Form durch ihre Tangential-Halbebene `n·(x − x_c) ≤ s` mit `s = −d` ersetzt. Mit `a = |n_x| h_x`, `b = |n_y| h_y`, `A = max(a,b)`, `B = min(a,b)`, `h = (A+B)/2`, `e = (A−B)/2` ist der bedeckte Anteil

```
s ≥ h: 1          s ≤ −h: 0          |s| ≤ e: 1/2 + s/A
e < |s| < h: r = (h − |s|)²/(2AB);  s > 0: 1 − r,  s < 0: r
```

(Fläche unter einer Geraden im Einheitsquadrat: Trapez im Mittelbereich, Dreieck an den Ecken.) Test `coverage.test.ts`: 20 000 Zufallsfälle gegen Sutherland-Hodgman-Clipping, Abweichung < 1e-12.

### 2.3 Mehrere Formen in einer Teilzelle: exakter Restpolygon-Schnitt

Formen werden in Zeichenreihenfolge von oben nach unten verarbeitet. Eine Alpha-Überblendung (`w = c·Rest`) erzeugt an **aneinanderstoßenden** Formen eine Fuge (bei Anteil φ|1−φ bleibt φ(1−φ) Hintergrund übrig, bis 25 % einer Teilzelle) – bei Luft als Hintergrund wäre das ein künstlicher Kontaktwiderstand. Deshalb wird das **Restpolygon** der Teilzelle (konvex, anfangs das Rechteck) an jeder Halbebene geschnitten: Anteil der Form = Fläche(Rest ∩ H), neuer Rest = Rest ∩ ¬H. Für gerade Kanten ist das exakt, unabhängig von der Zahl der Formen; nach 16 Ecken fällt das Verfahren auf Alpha-Überblendung zurück (praktisch nie).

### 2.4 Teilzellen und Fehler

S × S Teilzellen je Zelle (Standard S = 4, Annahme des Task-Texts). Gerade Kanten sind exakt; Fehler entstehen nur in Teilzellen mit einer **Ecke**, wo eine Halbebene den Keil ersetzt: höchstens etwa ¼ Teilzelle je Ecke (Ecke in der Teilzellenmitte), also ≤ 1/(4S²) Zelle. Für ein Rechteck mit ≥ 10 Zellen Kantenlänge folgt ≤ 4/(64·100) = 6,3·10⁻⁴ relativ, gemessen 4,2·10⁻⁴. Ein zellbündiges 1×1- bzw. 10×10-Rechteck ist exakt (Energy2D: 3 bzw. 120 Zellen).

## 3. Mischungsregel (Entscheidung)

### 3.1 Varianten

| Variante | exakt für Schichten quer zum Fluss | längs zum Fluss | Bemerkung |
|---|---|---|---|
| Zellwert k arithmetisch, Fläche harmonisch (Task_04) | nur wenn die Grenze auf einer Zellfläche liegt | nein | Grenze innerhalb einer Zelle wird verschmiert |
| Zellwert k harmonisch | nein (Lage in der Zelle geht verloren) | nein | unterschätzt Leitung längs Schichten stark |
| Wiener-Mittel (Mittel aus arithmetisch und harmonisch) | nein | nein | liegt nur zwischen den Schranken |
| **Halbzellen + Laminat je Teilzelle (gewählt)** | **ja** | **ja** | reduziert sich für homogene Zellen exakt auf Task_04 |

### 3.2 Gewählte Regel

1. **Wärmekapazität volumengewichtet:** `ρc_p = Σ_m φ_m ρc_p,m` (exakt: gespeicherte Energie ist additiv). Anfangsfeld energietreu `T₀ = Σ φ_m ρc_p,m T₀,m / ρc_p`.
2. **Teilzelle (Laminat):** In einer Teilzelle mit Anteilen `w_m` werden `k_a = Σ w_m k_m` (parallel) und `k_h = 1/Σ(w_m/k_m)` (Reihe) gebildet. Quer zur Grenzfläche gilt die Reihen-, längs die Parallelschaltung – das ist die effektive Leitfähigkeit eines Schichtstoffs (Wiener 1912; Lehrbuchresultat der Laminat-Homogenisierung, z. B. Milton, *The Theory of Composites*, 2002): `k_xx = m_xx k_h + m_yy k_a`, `k_yy = m_yy k_h + m_xx k_a` mit der Orientierung `m = n_x², n_y²` der Grenzfläche. Bei mehreren Kanten in einer Teilzelle ist `m` das gewichtete Mittel von `n nᵀ` mit Gewicht `w(1 − w)(1 − c)` je Kante (stetig in der Geometrie; streifende oder fast ganz deckende Kanten zählen kaum). Eine erste Fassung (Normale der obersten Kante bzw. der „gemischtesten“) war unstetig und wich zwischen f32 und f64 um bis zu 9 % ab.
3. **Halbzelle:** Die vier Halbzellen einer Zelle (W, O, S, N; je S/2 × S Teilzellen) bekommen je Richtung eine effektive Leitfähigkeit aus **Reihenschaltung längs** jeder Teilzellenzeile und **Parallelschaltung** der Zeilen: `k_O = (1/S) Σ_Zeilen (S/2) / Σ_Teilzellen(1/k_xx)`.
4. **Fläche:** Reihenschaltung der beiden angrenzenden Halbzellen – das ist exakt die harmonische Formel aus Task_04, nur mit Halbzellwerten: `G_x = 2 k_O,P k_W,E/(k_O,P + k_W,E) · Δy/Δx`; Randflächen nutzen die Halbzelle der Randseite.

Eigenschaften (alle durch Tests belegt, Abschnitt 6): (a) Grenzfläche quer zum Fluss an **beliebiger** Stelle → Gesamtwiderstand `Σ L_i/k_i` exakt; (b) Grenzfläche längs zum Fluss → `Σ k_i h_i` exakt; (c) jede Halbzellen-Leitfähigkeit liegt zwischen den Wiener-Schranken; (d) homogene Zellen ergeben bitgleich das Task_04-Schema.

### 3.3 Warum nicht feiner

Eine exakte Flächenleitfähigkeit für schräge Grenzen gibt es auf einem kartesischen Gitter nicht (der Fluss wird zweidimensional); die Laminat-Regel ist die lokal exakte Lösung für ebene Grenzflächen, deren Lage die Teilzellen auflösen. Eine Vergleichsstudie der Varianten für schräge Grenzen fand die Recherche nicht (Bericht: „Ingenieururteil“); sie bleibt ein Kandidat für die Validierungsgalerie (Task_21).

### 3.4 Erweiterung des Task_04-Schemas

`ConductionProblem.kHalf?: Record<Side, Float64Array>` (`src/sim/ref/problem.ts`). Fehlt es, gilt `k` in allen Halbzellen (Task_04 unverändert). `buildCoefficients` verwendet `kHalf.east[P]`/`kHalf.west[E]` für x-Flächen, `kHalf.north[S]`/`kHalf.south[N]` für y-Flächen und `kHalf[Seite]` für Randtripel. `k` bleibt Pflichtfeld (Mittel der Halbzellen, nur informativ). Die GPU übernimmt die Flächenleitwerte unverändert aus `buildCoefficients`.

## 4. Ausgabefelder und Zusammenbau

Je Zelle 13 Werte (`src/sim/raster/fields.ts`): `ρc_p`, `k_W/O/S/N`, Anteil feste Körper, `Σφ·T_fix`, Anteil Quellen, Slot der obersten Quelle, `Σφ·ρc_p·T₀`, Festphasenanteil, offene Anteile der West- und Südfläche (Fluid; für die Strömung ab Task_13, hier nur erzeugt). Der Zusammenbau (`assemble.ts`, f64) liefert `ConductionProblem`, `T₀`, `T_ref` und einen Quellenbericht:

- **Feste Körper:** Zelle ist Dirichlet-Zelle, wenn feste Körper ≥ ½ der Zelle bedecken (Task_04: Dirichlet-Zellen, Temperatur im Zellmittelpunkt; die Schwelle ½ entspricht „Zellmittelpunkt im Körper“ bei gerader Kante). `T_fix = Σφ·T_fix / Σφ`.
- **Wärmequellen:** `q = P · φ_h / A_h` mit der gerasterten Fläche `A_h = Σ φ_h V` der Quelle in **freien** Zellen → `Σ q V = P` exakt (Rundung), unabhängig von Auflösung, Lage, Drehung, Verdeckung und Überdeckung durch feste Körper. Eine Zelle mit zwei Quellen ordnet ihren Quellanteil der obersten zu (globale Leistung bleibt je Quelle exakt). Ganz verdeckte oder außerhalb liegende Quellen speisen nichts ein; der Bericht meldet `area = 0`.
- **Bezugstemperatur** `T_ref` = Anfangstemperatur der Szene.

## 5. Änderungserkennung, GPU, Ablauf

- `changedRegion(prev, next)`: `"full"` bei Gitter/Gebiet/Hintergrund/Anfangstemperatur, `null` bei Randbedingungen, Namen und Quellleistung (nur Neu-Zusammenbau), sonst die Vereinigung alter und neuer Hüllrechtecke geänderter Formen (+1 Zelle) inkl. Formen mit geändertem Rang und Formen mit geändertem Material. Quellen tragen **stabile Slots** (`SceneCompiler.heaterSlots`), damit Felder außerhalb des Bereichs gültig bleiben. Test: inkrementell = vollständig, bitgleich (CPU und GPU).
- GPU (`raster-gpu.ts`): ein Thread je Zelle, Formen als Storage-Buffer, Zeilenbänder ≤ 32 MiB (unter dem 128-MiB-Bindungslimit), Readback **einmal je Szenenänderung**, nie je Simulationsschritt. Der Zusammenbau läuft in f64 auf der CPU, weil `setProblem` ohnehin CPU-Felder erwartet (`maxStableDt` in f64).
- App: `SimRuntime.setScene(doc)` rastert asynchron und ruft `setProblem` (Temperaturfeld bleibt bei gleichem Gitter erhalten); „Reset auf t = 0“ setzt das energietreue `T₀`.

## 6. Testorakel, Toleranzen, erreichte Werte (Stand 2026-12-02)

| Orakel | Kriterium | erreicht |
|---|---|---|
| Halbebene ∩ Rechteck gegen Polygon-Clipping | < 1e-12 | bestanden (20 000 Fälle) |
| Zellbündiges 1×1- und 10×10-Rechteck | exakt 1 bzw. 100 Zellen | < 1e-12 |
| Rechteck/Ellipse/Polygon ≥ 10 Zellen, zufällige Lage und Drehung | < 0,5 % | max. 4,2·10⁻⁴ |
| 1×1-Zellen-Rechteck an zufälliger Lage | ≤ 1/16 (Eckabschätzung) | max. 5,3 % |
| Drehinvarianz Rechteck (dx ≠ dy) | < 0,5 % | bestanden |
| Aneinanderstoßende/verdeckte Formen | Fläche < 1e-12 | bestanden |
| Schichtwand quer (Grenze an beliebiger Stelle), Kette Stahl/Kupfer/PVC | Fluss rel. < 1e-9 | 1,7·10⁻¹⁴ |
| Schichtwand längs | Fluss rel. < 1e-9 | 2,6·10⁻¹⁴ |
| Wiener-Schranken | k_min ≤ k_half ≤ k_max | bestanden |
| Kapazität und Anfangsenergie | rel. < 1e-12 | bestanden |
| Quellenleistung Σ q V = P (30 Zufallsszenen, Verdeckung, feste Körper) | rel. < 1e-12 | bestanden |
| Energiebilanz Referenzlöser: Quellenergie = P·t | rel. < 1e-12 | bestanden |
| GPU (f32) ↔ f64-Referenz, 3 Szenen | je Feld unter Toleranz (siehe unten) | höchstens 58 % der Toleranz |
| GPU-Fläche ≥ 10 Zellen | < 0,5 % | bestanden |
| Beispielszene: GPU-Rasterung → GPU-Löser | Quellenergie rel. < 1e-5, Heizkörper 343,15 K ± 1e-4 | bestanden |

GPU-Toleranzen (`tests/browser/sim/raster/raster-gpu.test.ts`): f32-Koordinaten verschieben Kanten um ≈ 1e-7 der Gebietsgröße → Anteilfehler δφ ≲ 1e-5 einer Teilzelle. Kapazitätsfelder rel. 1e-4 der Feldskala; Anteile absolut 1e-4, offene Flächenanteile 1e-3 (streifende Kanten verstärken um 1/|n·e|); Halbzellen-k: `|Δk| ≤ 1e-4·k + 1e-5·k_max` oder `|Δ(1/k)| ≤ 1e-4/k + 1e-5/k_min` (Splitter in Kontrasten bis 10⁴ verstärken δφ arithmetisch bzw. harmonisch).

## 7. Gültigkeitsgrenzen und Fallstricke

- Ecken: Fehler ≤ ≈ ¼ Teilzelle je Ecke (2.4); kleine Formen (1–3 Zellen) haben einige Prozent Flächenfehler – Quellen bleiben dank Normierung exakt.
- Ellipsen-Abstandsfeld ist eine Näherung erster Ordnung; Flächenfehler gemessen < 5·10⁻⁴ ab 10 Zellen.
- Feste Zellen sind binär (Schwelle ½): Ein bewegter fester Körper ändert Zellen sprungweise (Task_04-Entscheidung Dirichlet-Zellen).
- Offene Flächenanteile auf exakt zellbündigen Kanten entscheiden über das Vorzeichen von `d` (Rundung); Task_13 sollte Flächen zwischen Fest- und Fluidzelle zusätzlich über die Nachbaranteile schließen.
- Readback je Änderung: bei Live-Ziehen (Task_07) ≈ 1 Bild Verzug; reicht er nicht, kann ein GPU-direkter Weg (Koeffizienten aus den Rasterfeldern auf der GPU) ergänzt werden – dann muss `maxStableDt` per GPU-Reduktion entstehen.

## Quellen

- Recherchebericht `reports/Energy2D Nachfolger Recherche und Plan.md`, Abschnitte „Finite Volumen mit Teilzellen-Abdeckung“, Energy2D-Analyse (Henning-Bericht).
- O. Wiener: Die Theorie des Mischkörpers für das Feld der stationären Strömung, Abh. math.-phys. Kl. Kgl. Sächs. Ges. Wiss. 32 (1912) – Schranken arithmetisch/harmonisch, exakt für Schichtstoffe.
- G. W. Milton: *The Theory of Composites*, Cambridge University Press 2002 – Laminate: effektive Leitfähigkeit quer harmonisch, längs arithmetisch (Lehrbuchresultat; hier selbst nachgerechnet und durch die Schichtwand-Tests belegt).
- S. V. Patankar: *Numerical Heat Transfer and Fluid Flow*, 1980, Kap. 4 – Reihenschaltung an Flächen (wie Task_04).
- I. Quilez: „2D distance functions“ (iquilezles.org) – Abstandsfelder für Rechteck, Polygon, Ellipsen-Näherung.
- Eigene Herleitungen: Halbebene ∩ Rechteck (2.2), Eckabschätzung (2.4), Halbzellen-Reihen/Parallel-Regel (3.2), Quellennormierung (4).
