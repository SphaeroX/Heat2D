# Task_55 – Parameterstudie und Optimierer: Verfahren, Raster, Nebenbedingungen, Testorakel

> Wann lesen: bevor du `src/core/optimize/` (Stellgrößen, Parameterstudie, Optimierer, Protokoll), die Laufzeit-Anbindung (`optimize.*`), den Dialog „Optimieren“ oder den Berichtsabschnitt „Optimierung“ baust oder änderst. Grundlagen: Varianten und Ergebnisse [`../project-format.md`](../project-format.md) (Zielgröße = Zeilenschlüssel von `compareTable`), Rasterung [`Task_06-szenenmodell-rasterung.md`](Task_06-szenenmodell-rasterung.md), stationärer Löser und Toleranzen [`Task_11-mehrgitter-stationaer.md`](Task_11-mehrgitter-stationaer.md).

Aufarbeitung zu [Roadmap/Tasks/RUN_Task_55.md](../../Roadmap/Tasks/RUN_Task_55.md). Stand: 2026-12-11. Alle Größen in SI, integrale Größen je Meter Tiefe. „Gemessen“ heißt hier: mit einem Wegwerf-Prototyp (Node, nicht im Repo) bzw. am kopflosen f64-Rechenkern (`HeadlessHost`) nachgerechnet.

## 1. Entscheidungen im Überblick

| Frage | Entscheidung | Abschnitt |
|---|---|---|
| Verfahren, 1 stetige Stellgröße | **Vorabtastung (5 Punkte) + Brent** (Goldener Schnitt mit Parabelschritten) auf dem Auflösungsraster; 9–14 Auswertungen | 4 |
| Verfahren, 2–6 stetige Stellgrößen | **Mustersuche (Koordinatenabfrage) auf dem Auflösungsraster mit quadratischem Ersatzmodell im Suchschritt**; bei glatten Zielen ≈ 20·n Auswertungen bis zur Abnahme auf dem Raster, auf 1 % des Bereichs genau schon nach ≈ 5·n | 5 |
| Neustarts | optional (Standard 1 bei n ≥ 2, solange Budget übrig ist): Start am Halton-Punkt mit dem größten Abstand zu allen gerechneten Punkten | 3.5 |
| Bibliothek | keine; Eigenimplementierung (≈ 300 Zeilen), siehe Prüfung der npm-Pakete | 2.4 |
| Diskrete Stellgrößen | Aufzählen × stetige Suche mit gestaffeltem Budget (sukzessives Halbieren) | 6 |
| Nebenbedingungen | Zulässigkeitsregeln nach Deb (kein Strafparameter); ungültige/unzuverlässige Kandidaten als extreme Barriere; in nD zusätzlich Ersatzmodell je Nebenbedingung | 7 |
| Runden der Stellgrößen | Ganzzahlraster je Stellgröße; geometrische Größen ¼ Zellweite (eine Teilzelle), übrige 1/256 des Bereichs | 3.1, 8 |
| Parameterstudie | volles Faktorraster, Standard 5 Stufen, Obergrenze 200 (hart 1000) Auswertungen; kein Latin Hypercube in v1 | 9 |
| Physikalische Orakel | A Dämmdicke für Soll-Wärmestrom (Sollwert), B Lage einer Quelle zwischen zwei Robin-Rändern (inneres Extremum, zwei Zielgrößen), C Lage (x, y) einer Quelle im Rechteck (2 Stellgrößen), D wie B mit Nebenbedingung | 10.2 |
| Verworfen | kritischer Dämmradius (im Modell nicht darstellbar), Zweischichtwand mit Kostenbedingung (Optimum trivial in einer Ecke), CMA-ES, Bayes’sche Optimierung, BOBYQA als Eigenbau, Nelder-Mead als Hauptverfahren | 2, 10.3 |

## 2. Aufgabenklasse und Verfahrensvergleich

### 2.1 Was die Zielfunktion auszeichnet

- **Teuer:** eine Auswertung = ein Lauf von `runCases` (Variante wählen, Reset, rastern, stationär lösen oder feste Dauer rechnen, Feld lesen) – Zehntelsekunden bis viele Sekunden. Budgets liegen bei 20–200 Auswertungen.
- **Box-beschränkt**, 1–6 stetige Stellgrößen, dazu Auswahllisten.
- **Stückweise glatt bis stufig** (aus `Task_06`, hier nachgemessen):
  - Körper mit Material und Wärmequellen: Teilzellen-Anteile machen Lage und Größe **stetig** sichtbar; die Quellleistung ist immer exakt P. Die Schichtwand quer zum Fluss ist an beliebiger Stelle exakt (Orakel A: Fluss gegen die geschlossene Lösung auf 2·10⁻⁴ genau, begrenzt durch die Lösertoleranz, nicht durch die Rasterung).
  - Zielgrößen aus Zellwerten (`field.max`, `body.<id>.max|mean`: Zellen, deren Mittelpunkt im Körper liegt): **Welligkeit mit Periode Δx**. Gemessen (Orakel B, `field.max` über die Lage einer Quelle): stückweise linear mit Knicken und kleinen Sprüngen an Zellgrenzen, Abweichung von der glatten Lösung ≤ q‴Δx²/(8k) = 0,0156 K bei 15,75 K Hub (0,1 %).
  - Körper fester Temperatur: Zellen sind binär (Schwelle ½, `Task_06` Abschnitt 7) – Verschieben oder Vergrößern ändert die Zielgröße **in Stufen** der Breite Δx.
  - Sensoren (bilinear interpoliert) und `field.mean` sind glatt (Orakel B: `field.mean` gegen die geschlossene Lösung 1·10⁻³ K bei 80 Zellen, 2,7·10⁻⁴ K bei 160 – zweite Ordnung).
- **Löserrauschen:** Der stationäre Löser bricht bei einer Toleranz ab (`linearTol` 10⁻⁵ Interaktiv, 10⁻⁶ Genau). Gemessen am f64-Kern (Orakel A): relativer Fehler des Wärmestroms bis 8,7·10⁻⁴ (Interaktiv) bzw. 1,8·10⁻⁴ (Genau); auf der GPU liegt der Feldfehler bei η_E = 10⁻⁵ bei 1,4·10⁻⁴ der Spanne (`Task_11`, Abschnitt 3.4). Zielwerte sind also nur auf etwa **10⁻⁴…10⁻³ ihrer Spanne** reproduzierbar – feinere Unterschiede darf kein Verfahren ernst nehmen.
- **Deterministisch:** gleiche Szene → gleicher Wert (jeder Lauf startet nach Reset vom Anfangsfeld). Es gibt kein zufälliges Rauschen, das sich wegmitteln ließe; Wiederholen einer Auswertung bringt nichts → Zwischenspeicher.
- **Unzulässige Punkte:** ungültige Geometrie (Kommando abgelehnt, Körper außerhalb, Wanddicke zu groß, gesperrte Form), nicht konvergierter Lauf, rote Ampel, verletzte Nebenbedingung.
- Lineare Stellgrößen: Für lineare Probleme (konstante Stoffwerte, keine Strahlung/Strömung) hängt jedes Temperaturfeld **affin** von Leistungen, festen Temperaturen und T∞ ab; solche Stellgrößen sind exakt glatt (ein Parabelschritt genügt).

### 2.2 Vergleich der Verfahren

Bewertung für n ≤ 6, Budget 20–200, Stufen/Welligkeit aus der Rasterung, Grenzen, unzulässige Punkte, Determinismus, Eigenbau ohne schwere Abhängigkeit.

| Verfahren | Auswertungen bei kleinem Budget | Stufen/Rauschen | Grenzen, unzulässige Punkte | Determinismus | Eigenbau | Urteil |
|---|---|---|---|---|---|---|
| Goldener Schnitt (Kiefer 1953) | 1D: Intervall × 0,618 je Auswertung, ≈ 12 für 1/256 | robust (nur Vergleiche) | Intervall = Grenzen | ja | 20 Zeilen | Rückfall innerhalb von Brent |
| **Brent** (1973, `localmin`) | 1D: gemessen 4–9 nach der Vorabtastung | robust: Parabelschritt nur, wenn er im Intervall liegt und schrumpft, sonst Goldener Schnitt; Mindestabstand `tol` zwischen Punkten = Rasterweite | wie oben; Vergleich über Zulässigkeitsregel | ja | 60 Zeilen | **gewählt für 1D** |
| Nelder-Mead (1965) mit Abschneiden an Grenzen | gut bis n ≈ 3, gemessen n = 2/3/4/6: 35/72/163/341 bis zur Abnahme; bis 1 % des Bereichs 3–6× mehr als das gewählte nD-Verfahren | **gemessen unzuverlässig auf Stufen** (n = 4: bleibt 75 Rasterschritte neben dem Optimum, weil das Simplex auf Plateaus zusammenfällt); keine Konvergenzgarantie (McKinnon 1998: Konvergenz gegen nichtstationären Punkt schon in 2D) | Simplex entartet an Grenzen (Luersen & Le Riche 2004: Neustarts nötig); mit Zulässigkeitsregel gemessen gut an schrägen Nebenbedingungen und im Rosenbrock-Tal | ja | 80 Zeilen | verworfen als Hauptverfahren (Stufen, n ≥ 4) |
| Koordinaten-/Mustersuche (Hooke & Jeeves 1961; GPS, Torczon 1997) | 2n je fehlgeschlagener Abfrage; gemessen n = 2/3/4/6: 34/74/104/203 | robust: nur Vergleiche, Schrittweite > Störskala; Punkte liegen auf einem Gitter → passt zum Runden und zum Zwischenspeicher | Koordinatenrichtungen sind zu Box-Grenzen konform, Konvergenz gegen KKT-Punkt (Lewis & Torczon 1999); **kriecht an schrägen Nebenbedingungen und in schrägen Tälern** (gemessen: 90–99 Auswertungen und trotzdem 6–8 Rasterschritte neben dem Optimum; Rosenbrock 580–620 Auswertungen) | ja | 60 Zeilen | Gerüst des gewählten Verfahrens |
| MADS (Audet & Dennis 2006) | wie Mustersuche, eher mehr | wie Mustersuche | dicht liegende Abfragerichtungen beheben das Hängenbleiben an Nebenbedingungen (extreme Barriere mit Konvergenzaussage) | mit OrthoMADS ja | 150+ Zeilen; Referenzcode NOMAD ist C++/LGPL | Idee „Suchschritt + Abfrage“ übernommen, dichte Richtungen nicht (das Ersatzmodell leistet hier dasselbe billiger) |
| Modellbasiert, Vertrauensbereich (Powell: NEWUOA 2006, BOBYQA 2009) | am besten: Moré & Wild (2009, n = 2…12): 50 % der glatten Probleme (τ = 10⁻⁵) nach 20 Simplex-Gradienten (je n + 1 Auswertungen) gegenüber 35 (Nelder-Mead) und 55 (Mustersuche APPSPACK); auch auf verrauschten und stückweise glatten Problemen vorn, dort mit kleinerem Abstand | Interpolationsmodell reagiert auf Störungen in Höhe der verlangten Genauigkeit (Moré & Wild, Abschnitt 5.2) | BOBYQA: Box-Grenzen eingebaut; keine unzulässigen Punkte | ja | Powells Fortran ≈ 2000 Zeilen; kein gepflegtes npm-Paket (2.4) | als reines Verfahren verworfen (Aufwand), **als Suchschritt übernommen** |
| CMA-ES (Hansen 2016) | Population λ = 4 + ⌊3 ln n⌋ (6–9) je Generation, typischerweise Hunderte bis Tausende Auswertungen; laut Hansen (cma-es.github.io) auf konvex-quadratischen Funktionen etwa 10–30× langsamer als Quasi-Newton, gedacht für zerklüftete Landschaften | sehr robust (rangbasiert) | Grenzen über Reparatur/Strafe | nur mit festem Startwert des Zufallsgenerators | 250 Zeilen (Eigenwertzerlegung) | verworfen: Budget zu klein |
| Bayes’sche Optimierung (EGO, Jones, Schonlau & Welch 1998) | global und sparsam (Größenordnung 10·n Startpunkte + Zukauf) | Stufen verletzen die Glattheitsannahme des Kerns (Nugget nötig) | Grenzen natürlich; Nebenbedingungen aufwendig | ja, wenn die innere Optimierung deterministisch ist | 500+ Zeilen (Gauß-Prozess, Hyperparameter, Zukauffunktion), numerisch heikel bei eng liegenden Punkten; keine gepflegte JS-Bibliothek | verworfen für v1; Kandidat für eine spätere „globale Suche“ |

Die Kombination „Mustersuche, deren Suchschritt ein billiges Ersatzmodell minimiert“ ist Stand der Technik für teure Zielfunktionen: Surrogate Management Framework (Booker u. a. 1999: Ersatzmodelle beschleunigen die Mustersuche, ohne die Konvergenzaussage zu verlieren), quadratische Modelle aus bereits gerechneten Punkten im Suchschritt (Custódio, Rocha & Vicente 2010: Gewinn auf glatten, stückweise glatten und verrauschten Problemen) und in MADS/NOMAD (Conn & Le Digabel 2013: deutliche Verbesserung auf 48 bzw. 104 Testproblemen, mit Modellen auch für die Nebenbedingungen).

### 2.3 Eigene Messung (Prototyp, Raster N = 256 je Stellgröße, Start weit vom Optimum)

Auswertungen bis zum Abbruch auf dem Raster; in Klammern: ab welcher Auswertung der beste Punkt höchstens 2 Rasterschritte (0,8 % des Bereichs) vom Optimum liegt. Testfunktionen wie in Abschnitt 10.1.

| Problem | Nelder-Mead | Mustersuche ohne Modell | **Mustersuche + Modell (gewählt)** |
|---|---|---|---|
| Quadrik gekoppelt, n = 2 | 35 (27) | 34 (24) | **37 (9)** |
| n = 3 | 72 (51) | 74 (48) | **54 (12)** |
| n = 4 | 163 (95) | 104 (69) | **73 (17)** |
| n = 6 | 341 (207) | 203 (146) | **120 (36)** |
| Stufen (Plateaus 8 Rasterschritte), n = 2 | 37, im Zielplateau | 36, im Zielplateau | 47, im Zielplateau |
| Stufen, n = 4 | 98, **verfehlt** (75 Schritte daneben) | 102, im Zielplateau | 101, im Zielplateau |
| schräge Nebenbedingung, n = 2 | 46, trifft exakt | 99, 6 Schritte daneben | **37, trifft exakt** |
| ebenso, Start unzulässig | 45, trifft exakt | 90, 8 Schritte daneben | 52, trifft exakt |
| Rosenbrock, Grenze aktiv (x ≤ 0,5) | 93, trifft | 617, trifft | 124, trifft |
| Rosenbrock ohne aktive Grenze | 123, 5,6 Schritte daneben | 577, 7,6 Schritte daneben | 101, 0,6 Schritte daneben |

Lesart: In zwei Stellgrößen ist Nelder-Mead gleichwertig (im Rosenbrock-Tal etwas schneller). Den Ausschlag geben n ≥ 3 (das gewählte Verfahren braucht die Hälfte bis ein Drittel der Auswertungen und ist nach n(n + 3)/2 + wenigen Punkten nahe am Optimum, weil dann das volle Modell steht) und die Stufenfunktion, an der Nelder-Mead scheitert.

1D (Vorabtastung + Brent gegen die nD-Mustersuche mit n = 1): 9–12 gegen 18–23 Auswertungen – deshalb ein eigenes 1D-Verfahren.

### 2.4 Bibliotheken (npm-Register, abgefragt 2026-12-11)

| Paket | Inhalt | Lizenz | Größe (entpackt) | Stand | Urteil |
|---|---|---|---|---|---|
| `fmin` 0.0.4 | Nelder-Mead, CG, Bisektion | BSD-3-Clause | 189 kB | zuletzt 2024 berührt, Version 0.0.x | keine Grenzen, kein Raster, kein Abbruch/async |
| `nlopt-js` 0.1.1 | NLopt (u. a. BOBYQA, COBYLA) als WASM | MIT (Hülle) | 913 kB | 2022 | schwer, synchrone Zielfunktion (unsere ist asynchron und abbrechbar), ungepflegt |
| `optimization-js` 1.5.0 | Zufalls-/Ersatzmodellsuche | MIT | 2,4 MB | 2022 | zu groß, anderes Ziel |
| `ml-direct` 1.0.0 | DIRECT (global) | MIT | 37 kB | 2024 | DIRECT braucht typischerweise Hunderte Auswertungen |
| `bayesian-optimizer` 1.2.0 | einfache BO | MIT | 18 kB | 2023 | keine Nebenbedingungen, ungeprüfte Numerik |

Kein Paket bietet asynchrone, abbrechbare Auswertung mit Zwischenspeicher, Raster, Grenzen und unzulässigen Punkten. Der Eigenbau ist klein, ohne DOM testbar und deterministisch → **keine neue Abhängigkeit**.

## 3. Gemeinsame Bausteine

### 3.1 Auflösungsraster und Zwischenspeicher

Jede stetige Stellgröße i hat Grenzen lo_i < hi_i und eine Auflösung r_i (Abschnitt 8). Gerechnet wird ausschließlich mit **ganzzahligen Rasterindizes**:

```
N_i = max(1, round((hi_i − lo_i) / r_i));   r_i ← (hi_i − lo_i) / N_i   // beide Grenzen liegen auf dem Raster
x_i = lo_i + k_i · r_i,   k_i ∈ {0, …, N_i}
Start: k_i = clamp(round((x_start,i − lo_i) / r_i), 0, N_i)
```

Gibt der Nutzer eine Schrittweite s vor, gilt `N_i = floor((hi_i − lo_i)/s)`, r_i = s; die obere Grenze ist dann `lo_i + N_i·s` (im Dialog anzeigen). Obergrenze N_i ≤ 4096.

Der **Zwischenspeicher** ist eine `Map` mit Schlüssel `k.join(",")` (bei diskreten Größen zusätzlich deren Index). Jeder Punkt wird höchstens einmal gerechnet; Treffer kosten kein Budget. Weil alle Verfahren deterministisch sind, ist **Fortsetzen = erneut starten mit demselben Speicher** (alte Punkte kosten nichts) – das nutzen Neustarts und die Budgetstaffel für diskrete Größen; ein eigener Fortsetzungszustand ist unnötig.

### 3.2 Auswertung und Vergleichsregel

Die übergebene asynchrone Zielfunktion liefert je Punkt eines von:

- `invalid` – Kandidat nicht baubar (Kommando abgelehnt, ungültige Szene, gesperrte Form) oder Lauf fehlgeschlagen/nicht konvergiert bzw. rote Ampel (Standard). Kein Zahlenwert für die Modelle.
- sonst Zielwert f (intern immer **Minimierung**: `max` → −Wert; „Sollwert treffen“ → (Wert − Soll)², angezeigt wird |Wert − Soll|; das Quadrat ist glatt und passt zu Parabel und Modell) und je Nebenbedingung j der vorzeichenbehaftete, skalierte Abstand g_j (≤ 0 = erfüllt; Abschnitt 7).

Vergleich `better(a, b)` (Zulässigkeitsregeln nach Deb 2000, streng – Gleichstand ist **kein** Fortschritt, wichtig auf Plateaus):

```
viol(p) = +∞ für invalid, sonst Σ_j max(0, g_j);   feas(p) = viol(p) == 0
better(a, b):  feas(a) ≠ feas(b) → feas(a);   beide zulässig → f_a < f_b;   beide unzulässig → viol_a < viol_b
```

### 3.3 Budget, Abbruch, Protokoll

- **Budget** = Zahl der Aufrufe der Zielfunktion (verschiedene Punkte; ungültige zählen mit – sie sind selten, und die Regel bleibt einfach). Standard 1D: 25; nD: 20·(n + 1), höchstens 400; mit Neustart × 1,5. Kleinstes sinnvolles Budget 1D: 8, nD: 4n + 4.
- **Abbruchgründe:** `resolution` (Abnahme auf dem Raster: Schrittweite 1 Rasterschritt und Abfrage ohne Verbesserung, bzw. Brent-Intervall ≤ 2 Schritte), `budget`, `cancelled` (Nutzer), `flat` (optional `tolF` > 0: nach einer fehlgeschlagenen Abfrage liegen alle Abfragewerte weniger als `tolF` über dem besten – Standard aus), `infeasible` (kein zulässiger Punkt gefunden). In jedem Fall wird der beste bisherige Punkt nach `better` geliefert.
- Abbruch und Budget werden **vor** jeder neuen Auswertung geprüft (Ausnahme/Abbruchsignal im Auswertungsaufruf); der Speicher bleibt erhalten.
- **Protokoll:** je Auswertung laufende Nummer, Stellgrößen (SI), Zielwert, g_j, zulässig, Ampel, Phase (`scan`, `search`, `poll`, `brent`, `restart`), „bester bisher“.

### 3.4 Skalierung

Alle Schritte sind relativ zum Bereich bzw. in Rasterschritten; die Verfahren sind damit unabhängig von den Einheiten der Stellgrößen. Ein zu weiter Bereich kostet Auswertungen (Startschritt = ¼ Bereich); der Dialog schlägt deshalb ± um den aktuellen Wert vor.

### 3.5 Neustarts (nur nD)

Endet ein Lauf mit `resolution` und ist Budget übrig (≥ 3(n + 1)), folgt bei `restarts > 0` ein neuer Lauf mit demselben Speicher:

```
Kandidaten c_j, j = 1…64:  c_j,i = round(halton(j, p_i) · N_i),  p = (2, 3, 5, 7, 11, 13)   // Halton 1960
Abstand d(c) = min über alle gerechneten Punkte v von  max_i |v.k_i − c_i| / N_i
Start = Kandidat mit größtem d (bei Gleichstand der erste)
```

Ergebnis ist der beste Punkt aller Läufe; das Protokoll hält je Lauf den Endpunkt fest. Enden alle Läufe im selben Punkt, ist das ein Indiz (kein Beweis) für das globale Optimum; enden sie verschieden, gibt es mehrere lokale Optima (Hinweistext, Abschnitt 11). Gemessen (Funktion mit zwei Minima, 10.1 M8): ohne Neustart lokales Minimum nach 34, mit einem Neustart globales Minimum nach 77 Auswertungen.

## 4. Verfahren für eine Stellgröße: Vorabtastung + Brent

Brent (1973, Kap. 5, `localmin`) verbindet den Goldenen Schnitt (sicher, linear) mit Parabelinterpolation durch die drei besten Punkte (überlinear auf glatten Funktionen) und verlangt einen Mindestabstand zwischen Auswertungspunkten – hier genau ein Rasterschritt. Die Vorabtastung liefert Klammer und Antwortkurve für den Dialog und schützt vor dem gröbsten Fall mehrerer Minima.

```
E(k): Auswertung am Rasterindex k (mit Speicher);  better: Abschnitt 3.2
Vorabtastung: K = { round(j·N/4) : j = 0…4 } ∪ { k_start }, aufsteigend auswerten
X = bester Punkt (bei Gleichstand der mit kleinstem k);  a = k des linken Nachbarn in K (oder X.k), b = k des rechten (oder X.k)
W = der bessere der (höchstens zwei) Nachbarn, V = der andere (fehlt einer: V = W; fehlen beide: W = V = X)
C = 0,381966;  d = e = 0;  tol1 = 1;  tol2 = 2
wiederhole (höchstens 200-mal):
  x = X.k; w = W.k; v = V.k;  xm = (a + b)/2
  wenn |x − xm| ≤ tol2 − (b − a)/2: fertig
  golden = wahr
  wenn |e| > tol1 und X, W, V zulässig und x, w, v paarweise verschieden:
     r = (x − w)(f_X − f_V);  q = (x − v)(f_X − f_W);  p = (x − v)·q − (x − w)·r;  q = 2(q − r)
     wenn q > 0: p = −p;   q = |q|;   e_alt = e;  e = d
     wenn nicht (|p| ≥ |q·e_alt/2| oder p ≤ q(a − x) oder p ≥ q(b − x)):
        d = p/q;  u = x + d;  wenn u − a < tol2 oder b − u < tol2: d = (xm ≥ x ? tol1 : −tol1)
        golden = falsch
  wenn golden:  e = (x ≥ xm ? a − x : b − x);  d = C·e
  u = clamp(round(|d| ≥ tol1 ? x + d : x + sign(d)·tol1), 0, N);   wenn u == x: fertig
  U = E(u)
  wenn nicht better(X, U):                // U mindestens so gut wie X
     wenn u ≥ x: a = x  sonst b = x;      V = W; W = X; X = U
  sonst:
     wenn u < x: a = u  sonst b = u
     wenn nicht better(W, U) oder w == x:  V = W; W = U
     sonst wenn nicht better(V, U) oder v == x oder v == w:  V = U
Abnahme: X.k ± 1 auswerten, falls im Bereich und noch nicht gerechnet (für die Diagnose in Abschnitt 8.3)
Ergebnis: der beste aller gerechneten Punkte nach better (bei Gleichstand der zuerst gerechnete)
```

Sind Punkte unzulässig, entfällt der Parabelschritt und der Goldene Schnitt arbeitet mit der Vergleichsregel weiter (die Regel ist in 1D „unimodal“, wenn Ziel und Verletzung es sind). Gemessen (ohne die zwei Abnahmepunkte): Quadrik 9, Optimum auf der Grenze 9, Sollwert 11, Stufenfunktion 12, Nebenbedingung 14, Orakel A 11, Orakel B 9–10, Orakel D 13 Auswertungen.

## 5. Verfahren für 2–6 Stellgrößen: Mustersuche mit quadratischem Ersatzmodell

Gerüst ist die verallgemeinerte Mustersuche (Torczon 1997; Audet & Dennis 2003): je Iteration ein freier **Suchschritt** (beliebiger Rasterpunkt) und, wenn er nicht verbessert, eine **Abfrage** der 2n Koordinatennachbarn im Abstand Δ; scheitert auch sie, wird Δ halbiert. Koordinatenrichtungen passen zu den Box-Grenzen (Lewis & Torczon 1999). Der Suchschritt minimiert ein quadratisches Ersatzmodell aus bereits gerechneten Punkten (Booker u. a. 1999; Custódio u. a. 2010; Conn & Le Digabel 2013) – das bringt die Geschwindigkeit modellbasierter Verfahren (Moré & Wild 2009) und führt durch die schrägen Täler und entlang der schrägen Nebenbedingungen, an denen die reine Koordinatensuche kriecht; die Abfrage sichert gegen ein schlechtes Modell und gegen Stufen ab.

Parameter: Startschritt Δ0_i = max(1, round(N_i/4)); Halbieren bei Fehlschlag (aufrunden, mindestens 1); Verdoppeln nach erfolgreichem Suchschritt (höchstens Δ0); Modellpunkte: alle im Abstand ≤ 2 (in Einheiten von Δ), aufgefüllt mit den nächsten bis K = 2·p Punkte im Abstand ≤ 8, p = (n + 1)(n + 2)/2; Suchbox ± 4Δ, vollständig durchmustert, solange sie höchstens 20 000 Rasterpunkte enthält; Ridge 10⁻⁹.

```
D = Δ0;  base = E(k_start);  p = (n+1)(n+2)/2
wiederhole:
  M = fit(base, D)
  wenn M:                                         // Suchschritt
     c = minimize(M, base, D)
     wenn c ≠ base.k und c noch nicht gerechnet:
        F = E(c)
        wenn better(F, base):  base = F;  D_i = min(Δ0_i, 2·D_i);  weiter mit der nächsten Iteration
  Kandidaten = [ base.k ± D_i·e_i, auf [0, N_i] begrenzt, ohne base.k ]  in der Reihenfolge i = 1…n, je erst +, dann −
  wenn M: Kandidaten stabil nach Modellvorhersage sortieren (better auf den Vorhersagen)
  für y in Kandidaten:                            // Abfrage, erste Verbesserung gewinnt
     F = E(y);  wenn better(F, base): base = F;  weiter mit der nächsten Iteration (D unverändert)
  wenn alle D_i == 1: Ende (resolution)
  D_i = max(1, ceil(D_i / 2))

fit(base, D):
  P = alle gerechneten Punkte mit Zahlenwert; Abstand d(v) = max_i |v.k_i − base.k_i| / D_i;  nur d ≤ 8
  sortiere nach d, dann nach Auswertungsnummer;  behalte alle mit d ≤ 2, mindestens aber die ersten min(2p, |P|)
  m = Anzahl;  Art = voll quadratisch, wenn m ≥ p + 1;  diagonal quadratisch, wenn m ≥ 2n + 1;  linear, wenn m ≥ n + 2;  sonst kein Modell
  Basis in u = (v.k − base.k)/D:  [1, u_1…u_n] (+ [u_i²]) (+ [u_i·u_j, i < j])
  θ_f = Lösung von (AᵀA + 10⁻⁹·max diag(AᵀA)·I) θ = Aᵀf     (Gauß mit Spaltenpivot genügt, höchstens 28 Unbekannte)
  je Nebenbedingung j, falls ein gewählter Punkt g_j > 0 hat oder base unzulässig ist: θ_gj ebenso (Art nach Punktzahl)
  Vorhersage(k) = { f = θ_f·Basis(u),  viol = Σ_j max(0, θ_gj·Basis(u)) }  → mit better vergleichbar

minimize(M, base, D):                              // nur Modellauswertungen, kostet nichts
  Box: lo_i = max(0, base.k_i − 4·D_i), hi_i = min(N_i, base.k_i + 4·D_i)
  best = base.k (Vorhersage am Basispunkt als Vergleichswert; übernommen wird nur, was nach better streng besser vorhergesagt ist)
  wenn ∏_i (hi_i − lo_i + 1) ≤ 20 000:  alle Rasterpunkte der Box durchmustern (i = 1 außen, aufsteigend) → best;  fertig
  sonst:
     Gitter: je Achse die 5 Werte round(lo_i + j·(hi_i − lo_i)/4), j = 0…4 (ohne Doppelte), alle Kombinationen → best
     Koordinatenabstieg auf dem Ganzzahlraster von best aus: Schritt s_i = D_i;
        je Durchgang für i = 1…n, Vorzeichen +, −: y = best ± s_i·e_i (auf die Box begrenzt), bei better(Vorhersage) übernehmen;
        Durchgang ohne Bewegung: alle s_i == 1 → fertig, sonst s_i = max(1, ceil(s_i/2));  höchstens 200 Durchgänge
  liefert best
```

Die vollständige Durchmusterung ist wesentlich: Der Koordinatenabstieg auf dem ganzzahligen Modell bleibt in schrägen Tälern genauso stecken wie die Koordinatensuche selbst (gemessen: ohne sie endet Rosenbrock je nach Raster und Start bei f = 0,06–0,11, mit ihr bei 2·10⁻⁴–4·10⁻³). Sie greift in 2D praktisch immer (Δ ≤ 17), in 3D für Δ ≤ 3, in 4D für Δ = 1, darüber nicht.

Eigenschaften:

- Jede Annahme verbessert `base` streng, das Raster ist endlich → das Verfahren endet. Das Ende `resolution` heißt: kein Koordinatennachbar im Abstand eines Rasterschritts ist besser („lokal optimal auf dem Raster“) – die Aussage der Mustersuche, unabhängig vom Modell.
- Stufen: Auf Plateaus scheitern Abfragen (Gleichstand zählt nicht), Δ schrumpft, das Verfahren endet im Plateau; gemessen landet es im Zielplateau bzw. direkt daneben (10.1 M5).
- Kosten je Iteration: 1 (Suchschritt erfolgreich) bis 1 + 2n Auswertungen; das Modell selbst kostet höchstens Millisekunden (≤ 20 000 bzw. 5ⁿ ≤ 15 625 Modellauswertungen mit höchstens 28 Gliedern).
- n = 1 funktioniert ebenfalls (18–23 Auswertungen), ist aber Brent unterlegen.

## 6. Diskrete Stellgrößen (Auswahllisten)

Materialien haben keine Ordnung, über die ein stetiges Verfahren interpolieren könnte; Listen sind kurz (typisch 2–5). Gemischt-ganzzahlige Verfahren lohnen nicht. Strategie: **Aufzählen der M Kombinationen × stetige Suche**, das Budget nach dem Prinzip des sukzessiven Halbierens gestaffelt (Jamieson & Talwalkar 2016; Karnin, Koren & Somekh 2013): alle Kombinationen bekommen wenig Budget, die bessere Hälfte jeweils mehr.

```
M = Produkt der Listenlängen (höchstens 24, sonst ablehnen)
nur diskrete Größen: alle M Kombinationen rechnen (M ≤ Budget, sonst ablehnen) – das ist eine Parameterstudie
gemischt:  b_min = 8 (eine stetige Größe) bzw. 3(n + 1);  Budget B ≥ M·b_min, sonst ablehnen mit Meldung „mindestens M·b_min“
  Runden R = ceil(log2 M) + 1;  S_0 = alle Kombinationen (feste Reihenfolge: erste Liste langsam, letzte schnell)
  Runde j: jede Kombination in S_j erhält floor(B/R / |S_j|) zusätzliche Auswertungen (letzte Runde: den Rest)
           und setzt ihre stetige Suche fort (= Neustart mit eigenem Speicher, 3.1)
  S_{j+1} = die bessere Hälfte (aufgerundet) nach better des jeweils besten Punkts; Gleichstand: frühere Kombination
Ergebnis: bester Punkt über alle Kombinationen; Protokoll nennt je Kombination Budget und besten Wert
```

Beispiel M = 3, B = 90: drei Runden zu 30 → 3 × 10, dann 2 × 15 (zusammen 25), dann 1 × 30 (zusammen 55). Jede Kombination hat einen eigenen Speicher (die stetigen Punkte sind je Material andere Szenen). Hat eine Kombination vor Ablauf ihres Anteils `resolution` erreicht, verfällt der Rest an die letzte Runde.

## 7. Nebenbedingungen

Nebenbedingung = Kennwert (Zeile der Vergleichstabelle) ≤ oder ≥ Grenze. Skalierter Abstand: `g = (Wert − Grenze)/s` für „≤“, `g = (Grenze − Wert)/s` für „≥“, mit s = max(|Grenze|, 10⁻¹²) für Leistungen und Verhältnisse und s = 1 K für Temperaturen (absolute Kelvin wären als Skala zu groß). Die Skala wirkt nur beim Vergleich zweier unzulässiger Punkte mit mehreren Nebenbedingungen.

| Ansatz | Pro | Contra |
|---|---|---|
| Strafterm f + μ·Σ max(0, g)² | ein Zielwert, glatt | Strafparameter μ hängt von Einheiten und Größenordnung ab; liefert leicht **unzulässige** „Optima“; zu großes μ erzeugt ein enges, schräges Tal |
| extreme Barriere (unzulässig = +∞; Audet & Dennis 2006) | parameterfrei, nie unzulässiges Ergebnis | kein Hinweis, wohin; unbrauchbar bei unzulässigem Start; Koordinatensuche bleibt an schrägen Grenzen hängen |
| **Zulässigkeitsregeln (Deb 2000)** | parameterfrei; Ergebnis nie unzulässig, solange ein zulässiger Punkt gefunden wurde; unzulässiger Start wandert über die Verletzung in den zulässigen Bereich | Hängenbleiben der Koordinatensuche an schrägen Grenzen – hier durch das Ersatzmodell der Nebenbedingung behoben |

**Entscheidung:** Zulässigkeitsregeln nach Deb als Vergleichsregel (3.2) in allen Verfahren; ungültige und unzuverlässige Kandidaten als extreme Barriere (viol = +∞, kein Modellwert). In nD bekommt jede Nebenbedingung ein eigenes Ersatzmodell (Abschnitt 5), sodass der Suchschritt Punkte auf der vorhergesagt zulässigen Seite der Grenze vorschlägt (Vorgehen wie Conn & Le Digabel 2013). Gemessen (min (x−1)² + (y−1)² mit x + y ≤ 1): Koordinatensuche ohne Modell braucht 90–99 Auswertungen und endet 6–8 Rasterschritte neben dem Optimum; mit Modell exakt (0,5; 0,5) nach 37 Auswertungen, bei unzulässigem Start nach 52. Getestet ist eine Nebenbedingung je Problem; mehrere sind vorgesehen, aber nur über die Regel abgedeckt (Grenze, Abschnitt 11).

Rote Ampel: Standard „nicht werten“ (wie ungültig, aber mit Kennzeichnung im Protokoll); abschaltbar („trotzdem werten“). Gelbe Ampel zählt, wird gekennzeichnet.

## 8. Rasterungsrauschen: Auflösung, Toleranzen, Diagnose

### 8.1 Auflösung r je Stellgröße (Standard, vom Nutzer als „Schrittweite“ überschreibbar)

Maßstab ist die **Teilzelle** δ = min(Δx, Δy)/4 (S = 4 Teilzellen je Zelle, `Task_06`): Unterhalb davon wirkt eine Lageänderung nur noch über den linearen Flächenanteil einer Teilzelle; ihr Effekt liegt unter Diskretisierungsfehler und Löserrauschen.

| Stellgröße | Auflösung r |
|---|---|
| Lage x, y; gemeinsamer Versatz mehrerer Körper | δ |
| Breite, Höhe, Wanddicke (beide Kanten wandern je r/2) | δ |
| gleichmäßige Skalierung (Faktor) | δ / (halbe größte Abmessung des Körpers) |
| Drehung | δ / (größter Abstand eines Konturpunkts vom Drehpunkt), mindestens 0,25° |
| Füllstand (0…1) | δ / Hohlraumhöhe |
| Leistung, feste Temperatur, h, T∞, Materialwert | (hi − lo)/256 |

Ist der Bereich kleiner als 4 Rasterschritte, warnt der Dialog („Bereich liegt unter der Auflösung des Gitters“). Für Körper fester Temperatur und für Zielgrößen aus Zellwerten (`body.*`, `field.max`) ist die wirksame Störperiode eine ganze Zelle (2.1); das Raster bleibt δ, der Hinweis aus 8.3 greift dann früher.

### 8.2 Toleranzen

- **Stellgröße:** Abbruch bei Schrittweite 1 Rasterschritt (`tolX = r`); gröber einstellbar (Abbruch bei D ≤ m).
- **Zielgröße:** `tolF` optional, Standard aus. Sinnvolle Untergrenze ist die Störschwelle ε = 10⁻³ · (Spanne der bisher gerechneten zulässigen Zielwerte), begründet durch das gemessene Löserrauschen (2·10⁻⁴…9·10⁻⁴ relativ, 2.1) und die Welligkeit aus Zellwerten (10⁻³ des Hubs in Orakel B).

### 8.3 Erkennen, dass das Gitter die Feinheit begrenzt

Am Ende liegen die Werte an x* ± r je Stellgröße vor (letzte fehlgeschlagene Abfrage bzw. Abnahme in 1D; fehlende Nachbarn an Grenzen oder unzulässige entfallen). Mit f₀ = f(x*), f₊, f₋ und ε aus 8.2 je Stellgröße i:

```
δf_i = min(f₊, f₋) − f₀                      // Gewinn, den ein Rasterschritt noch unterscheidet
h_i  = (f₊ − 2 f₀ + f₋) / r_i²                // Krümmung (nur wenn beide Nachbarn vorliegen)
Unsicherheit u_i = r_i                          wenn δf_i > ε
                 = max(r_i, sqrt(2 ε / h_i))    sonst (flaches Optimum); ohne Krümmung (h_i ≤ 0 oder Nachbar fehlt): „nicht bestimmbar“
```

u_i ist die Strecke, über die sich die Zielgröße um weniger als die Störschwelle ändert (Parabelnäherung f ≈ f₀ + h/2·Δ²). Der Dialog zeigt „Stellgröße = Wert ± u_i“; ist für eine Stellgröße δf_i ≤ ε, erscheint der Hinweis:

> „Die Zielgröße ändert sich bei einem Rasterschritt von ⟨Name⟩ (⟨r⟩, ¼ Zellweite) um weniger als 0,1 % ihrer Spanne. Auf dem Gitter ⟨nx⟩ × ⟨ny⟩ ist das Optimum nur auf etwa ± ⟨u⟩ bestimmt. Für ein feineres Ergebnis das Gitter verfeinern und im Modus ‚Genau‘ rechnen.“

Beispiel (Orakel B, `field.mean`): |f″| = 1000 K/m², Spanne ≈ 5 K → ε = 5·10⁻³ K → u = √(2ε/|f″|) ≈ 3 mm ≈ 1,3 Zellen: ein flaches Optimum ist auch bei glatter Zielgröße nur auf etwa eine Zelle bestimmt. Empfehlung im Bericht: das Ergebnis mit verdoppeltem Gitter nachrechnen (eine zusätzliche Auswertung; ändert sich der Zielwert um mehr als ε, begrenzt das Gitter das Ergebnis).

## 9. Parameterstudie

- **Volles Faktorraster** über 1–3 Stellgrößen: stetige Größe mit L_i Stufen (2 ≤ L_i ≤ 101, Standard 5 – bei drei Größen 125 Läufe) an `lo + j·(hi − lo)/(L_i − 1)`, diskrete Größe mit allen Einträgen. Reihenfolge lexikografisch (erste Größe langsam, letzte schnell); jede Kombination genau einmal; derselbe Speicher wie der Optimierer (ein späterer Optimierungslauf kann auf den Rasterpunkten aufsetzen).
- **Obergrenzen:** Standard 200 Auswertungen, harte Grenze 1000; der Dialog zeigt die Anzahl ∏L_i und die geschätzte Dauer (Anzahl × Dauer des letzten Laufs). Überschreitung → ablehnen mit Vorschlag kleinerer Stufenzahlen.
- **Auswertung:** Antwortkurve (1 Größe) bzw. -karte (2 Größen) direkt aus dem Raster; bei 3 Größen Schnitte. Ungültige Punkte bleiben als Lücken sichtbar.
- **Latin Hypercube** (McKay, Beckman & Conover 1979): kein Mehrwert in v1. Bei ≤ 3 Größen ist das volle Raster bezahlbar, liefert Kurve und Karte ohne Interpolation und ist für Nutzer lesbar („jede Kombination“). LHS lohnt bei ≥ 4 Größen oder als Stützstellen eines Ersatzmodells – dafür gibt es hier den Optimierer; raumfüllende Punkte für Neustarts liefert die Halton-Folge (3.5).
- Stellgröße „Lage der Schnittebene“ eines 3D-Modells (Task_53): **nicht Umfang** – die Zielgröße ist dort nicht stetig (die Schnittkontur ändert ihre Topologie), das Netz müsste in der Sitzung liegen, und die Schnittserie aus Task_53 ist bereits die passende Parameterstudie.

## 10. Testorakel

### 10.1 Synthetische Zielfunktionen (Kern, ohne Laufzeit)

Raster N = 256 je Stellgröße, falls nicht anders angegeben; „r“ = ein Rasterschritt. „Gemessen“ = Auswertungen des Prototyps bis zum Ende `resolution` (1D ohne die bis zu zwei Abnahmepunkte); **Budget** ≈ 1,5 × gemessen – der Test verlangt „höchstens Budget“, nicht die exakte Zahl, damit kleine Unterschiede der Umsetzung (Rundung, Reihenfolge bei Gleichstand) ihn nicht brechen. Toleranz in der Stellgröße als Vielfaches von r.

1D (Brent):

| Nr. | Funktion, Bereich, Start | Optimum | gemessen | Budget | Toleranz |
|---|---|---|---|---|---|
| K1 | (x − 0,3137)², [−1, 1], Start −0,8 | 0,3137 | 9; x = 0,3125 | 15 | 1 r |
| K2 | (x − 1,4)², [−1, 1], Start 0 | Grenze x = 1 | 9; exakt | 15 | 0 |
| K3 | Sollwert: v(d) = 30/(0,34 + 24 d), Soll 10 → (v − 10)², [0,02; 0,25], N = 184, Start 0,05 | d = 2,66/24 = 0,110833 | 11; d = 0,11125 | 18 | 1 r (1,25 mm) |
| K4 | Stufen: (c·⌊x/c + ½⌋ − 0,3137)², c = 0,0625 (8 r), [−1, 1], Start −0,8 | Plateau um 0,3125 | 12; x = 0,3125 | 20 | 8 r |
| K5 | (x − 0,8)² mit x ≤ 0,3 (g = x − 0,3), [−1, 1], Start −0,8 | 0,3 | 14; x = 0,2891, zulässig | 22 | 2 r, zulässig |

nD (Mustersuche + Modell). Quadrik Q_n: f = Σ c_i (x_i − a_i)² + 0,6 Σ_{i<n} √(c_i c_{i+1}) (x_i − a_i)(x_{i+1} − a_{i+1}) mit a = (0,3; −0,2; 0,5; −0,4; 0,1; −0,6), c = (1; 4; 2; 8; 3; 5), Bereich [−1, 1]ⁿ, Start (−0,8; 0,8; −0,7; 0,6; −0,5; 0,9), jeweils die ersten n Einträge (konvex: normierte Matrix tridiagonal mit Nebendiagonale 0,3). Rosenbrock: f = 100 (y − x²)² + (1 − x)².

| Nr. | Funktion, Bereich, Start | Optimum | gemessen (2 r erreicht nach) | Budget | Toleranz |
|---|---|---|---|---|---|
| M1 | Q₂ | (0,3; −0,2), f = 0 | 37 (9) | 60 | 2 r |
| M2 | Q₄ | a | 73 (17) | 110 | 2 r |
| M2b | Q₆ | a | 120 (36) | 180 | 2 r |
| M3 | Rosenbrock mit aktiver Grenze: [−1,5; 0,5] × [−0,5; 2], Start (−1,2; 1) | (0,5; 0,25), f = 0,25 | 124 (109); (0,5; 0,2520) | 190 | 2 r je Achse |
| M3b | Rosenbrock [−1,5; 1,5] × [−0,5; 2], Start (−1,2; 1) | (1; 1), f = 0 | 101 (87); (0,9961; 0,9941), f = 3,9·10⁻⁴ | 150 | 4 r je Achse und f ≤ 0,005 (Start 24,2) – Streuung siehe Abschnitt 11 |
| M4 | (x − 1,5)² + 2(y + 0,25)² + 0,5(x − 1,5)(y + 0,25), [−1, 1]², Start (−0,5; 0,5) | auf der Grenze: (1; −0,1875), f = 0,2421875 | 28 (7); exakt | 45 | 1 r |
| M5 | Stufen: Q₂(st(x₁), st(x₂)), st(v) = c·⌊v/c + ½⌋, c = 0,0625 | Plateau um (0,3125; −0,1875) | 47 (13); 2,4 r daneben | 70 | 8 r |
| M5b | Stufen: Q₄ ebenso | Plateau um a | 101; 4,2 r daneben | 150 | 8 r |
| M6 | (x − 1)² + (y − 1)² mit g = x + y − 1 ≤ 0, [−1, 1]², Start (−0,6; 0,2) | (0,5; 0,5), f = 0,5 | 37 (8); exakt | 60 | 2 r, zulässig |
| M6b | wie M6, Start unzulässig (0,9; 0,8) | (0,5; 0,5) | 52 (25); exakt | 80 | 2 r, zulässig |
| M7 | Q₂, ungültig (kein Wert) im Kreis um (0,45; −0,2) mit Radius 0,25 | auf dem Kreisrand (0,2005; −0,1836), f = 0,00901 | 44; (0,1953; −0,1875), f = 0,01001 | 70 | Ergebnis gültig und f ≤ 0,012 |
| M8 | min((x + 0,5)² + (y + 0,5)² + 0,3; 2[(x − 0,6)² + (y − 0,4)²]), [−1, 1]², Start (−0,5; −0,4) | global (0,6; 0,4), f = 0; lokal (−0,5; −0,5), f = 0,3 | ohne Neustart 34 → lokal; 1 Neustart 77 → (0,6016; 0,3984) | 120 | ohne Neustart f = 0,3; mit Neustart 2 r um (0,6; 0,4) |

Weitere Kern-Tests ohne Orakelzahl: Determinismus (zwei Läufe → identische Auswertungsfolge); Zwischenspeicher (zweiter Lauf mit demselben Speicher ruft die Zielfunktion nie auf; Aufrufe = verschiedene Punkte); Abbruch nach k Auswertungen liefert den besten der ersten k; Budget 20 auf M2 liefert den besten Punkt der 20; Raster der Parameterstudie deckt jede Kombination genau einmal ab; diskret × stetig: zwei „Materialien“ f_A = K1, f_B = K1 + 1 → Ergebnis A, und Budget unter M·b_min wird abgelehnt.

### 10.2 Physikalische Orakel (CPU/f64 über `HeadlessHost`, nie gegen die GPU)

Alle vier sind am f64-Kern nachgerechnet (stationär, Modus „Genau“; Szenen wie angegeben, Ränder Süd/Nord adiabat, wo nicht anders genannt). Die Körper überragen das Gebiet in y (Höhe = 2 × Gebietshöhe), damit das Problem eindimensional ist.

#### Orakel A – Dämmdicke für einen Soll-Wärmestrom („Sollwert treffen“)

Ebene Wand der Dicke W aus Material 1 (k₁), darin eine Dämmschicht der Dicke d (k₂) – Reihenschaltung, unabhängig von der Lage der Schicht (Incropera u. a., Kap. 3.1). Innen feste Oberflächentemperatur T_w (Dirichlet), außen Wärmeübergang h an T∞ (Robin):

```
q(d) = (T_w − T∞) / ( (W − d)/k₁ + d/k₂ + 1/h )          [W/m²]
d*   = ( (T_w − T∞)/q_soll − W/k₁ − 1/h ) / ( 1/k₂ − 1/k₁ )
```

| Größe | Wert |
|---|---|
| Gebiet, Gitter | 0,30 m × 0,10 m, 60 × 4 (Δx = 5 mm) |
| Hintergrund | k₁ = 1,0 W/(m·K) |
| Dämmung | Rechteck Breite d, Höhe 0,20 m, Mitte (0,15; 0,05), k₂ = 0,04 W/(m·K), ohne Rolle |
| Ränder | West Dirichlet 293,15 K; Ost Robin h = 25 W/(m²·K), T∞ = 263,15 K |
| Sensor | Wärmestrom Q1 bei (0,02; 0,05), Länge 0,10 m, Winkel 0 → Q = q·0,10 m |
| Stellgröße | Breite der Dämmung, 0,02…0,25 m, r = Δx/4 = 1,25 mm (N = 184), Start 0,05 m |
| Ziel | `sensor.Q1` = 1,0 W/m (q_soll = 10 W/m²) |
| **Erwartet** | R_ges = 3,0 m²K/W = 0,34 + 24·d → **d\* = 0,110833 m** |

Nachgerechnet: Q(d) stimmt für d ∈ {0,02 … 0,25 m}, auch nicht zellbündig, auf 1,8·10⁻⁴ (Genau) bzw. 8,7·10⁻⁴ (Interaktiv) mit der Formel überein. Brent findet d = 0,11125 m (+0,42 mm) in 11 Auswertungen; mit r = Δx/8: 0,110625 m (−0,21 mm) in 13.

**Toleranz:** |d − d\*| ≤ 1,25 mm (= r: Rasterabstand zum Sollwert höchstens r/2 = 0,63 mm, dazu Löserfehler 9·10⁻⁴·R_ges/24 = 0,11 mm, Rest Reserve) und |Q − 1,0| ≤ 0,015 W/m (ein Rasterschritt ändert Q um 24·r/R_ges = 1,0 %). Der Diskretisierungsfehler ist null: Die Halbzellen-Regel ist für Schichten quer zum Fluss an beliebiger Stelle exakt (`Task_06`, 3.2). Budget 20.

#### Orakel B – Lage einer Wärmequelle zwischen zwei Rändern (inneres Extremum, nicht symmetrisch)

Platte der Dicke L (k), links Wärmeübergang h₁, rechts h₂ an dasselbe T∞. Eine Quelle der Breite w aus **demselben Material** speist q″ = P/H (W/m²) ein; s ist die Lage ihrer Mitte. Widerstände von der Quellmitte nach links und rechts: R₁ = 1/h₁ + s/k, R₂ = R − R₁, R = L/k + 1/h₁ + 1/h₂.

*Zielgröße `field.max`* (heißester Punkt; Leitung mit Wärmequelle, Incropera u. a., Kap. 3.5). Im Streifen liegt das Maximum dort, wo der Fluss null ist; links davon fließt q‴·u, rechts q‴·(w − u), q‴ = q″/w. Gleichsetzen der Temperatur von beiden Seiten gibt u = w·R₂/R und

```
T_max(s) − T∞ = q″ · (R₁ R₂ / R) · (1 − w/(2 k R))
maximal für R₁ = R/2:   s*_max = L/2 + (k/2)(1/h₂ − 1/h₁),   T_max − T∞ = q″ (R/4)(1 − w/(2kR))
```

Die Breite w skaliert nur den Wert, nicht die Lage des Optimums.

*Zielgröße `field.mean`* (mittlere Temperatur). Reziprozität des selbstadjungierten Leitungsoperators (Greensche Funktion symmetrisch, Carslaw & Jaeger, Kap. XIV; diskret: symmetrische Matrix): Der Mittelwert des Feldes einer Quelle am Ort s ist proportional zur Temperatur v(s) des Problems mit gleichmäßiger Einheitsquelle, −k v″ = 1 mit denselben Rändern:

```
v(x) = k c/h₁ + c x − x²/(2k),   c = L (1 + h₂L/(2k)) / ( k (1 + h₂/h₁) + h₂ L )
T_mean(s) − T∞ = (q″/L) · ( v(s) − w²/(24 k) )             // Mittel von v über die Breite w
maximal für v′ = 0:   s*_mean = k·c
```

| Größe | Wert |
|---|---|
| Gebiet, Gitter | 0,20 m × 0,05 m, 80 × 4 (Δx = 2,5 mm) |
| Hintergrund | k = 1,0 W/(m·K) |
| Quelle | Rechteck Breite w = 0,01 m, Höhe 0,10 m, Mitte (s; 0,025), **Material des Hintergrunds**, Rolle Wärmequelle P = 10 W/m → q″ = 200 W/m² |
| Ränder | West Robin h₁ = 10, Ost Robin h₂ = 50 W/(m²·K), beide T∞ = 293,15 K |
| Stellgröße | Lage x der Quelle, 0,02…0,18 m, r = Δx/4 = 0,625 mm (N = 256), Start 0,15 m |
| **Erwartet, `field.mean` max.** | c = 0,075 → **s\* = 0,075 m**, T_mean − T∞ = 1000·(0,0103125 − 4,17·10⁻⁶) = **10,3083 K** |
| **Erwartet, `field.max` max.** | R = 0,32 m²K/W → **s\* = 0,060 m**, T_max − T∞ = 200·0,08·(1 − 0,015625) = **15,75 K** |

Nachgerechnet (Abtastung in Schritten von r über 0,03…0,17 m): `field.mean` weicht höchstens 1,0·10⁻³ K von der Formel ab (160 Zellen: 2,7·10⁻⁴ K, zweite Ordnung), Maximum bei 0,07500 m, Wert 10,3094 K; `field.max` höchstens 1,56·10⁻² K (= q‴Δx²/(8k), die Welligkeit des Zellmaximums), Maximum bei 0,06000 m, Wert 15,7500 K. Brent findet beide Optima exakt in 10 bzw. 9 Auswertungen (Interaktiv und Genau gleich).

**Toleranzen:** `field.mean`: |s − s\*| ≤ 1,25 mm (½ Zelle: Interpolationsfehler des diskreten v ≤ |θ″|Δx²/8 mit θ″ = q″/(kL) = 1000 K/m² entspricht einer Lageunsicherheit von Δx/2), Wert ± 0,005 K. `field.max`: |s − s\*| ≤ 2,5 mm (1 Zelle), Wert ± 0,02 K. Allgemein verschiebt eine Welligkeit δ das Optimum um bis zu √(2δ/|f″|); für `field.max` ergibt das √(kR/(8w)) Zellen (hier 2), unabhängig von Δx. In dieser Szene ist der gemessene Verlauf um s\* aber streng einhöckrig (15,7383 K bei 0,0550 m, stückweise linear steigend bis 15,7500 K bei 0,0600 m, spiegelbildlich fallend), weil s\* und die Kanten der Quelle zellbündig liegen – deshalb genügt eine Zelle. Wer die Szene ändert (anderes h, w oder Gitter), muss mit 2 Zellen rechnen. Budget je 20.

#### Orakel C – Lage (x, y) einer Wärmequelle im Rechteck (zwei Stellgrößen)

Rechteck a × b (k), alle vier Seiten Dirichlet T₀, quadratische Quelle der Seite w aus dem Material des Hintergrunds mit Leistung P. Zielgröße `field.mean` maximal. Reziprozität wie in B: T_mean − T₀ = P/(a b) · (Mittel von v über die Quelle), v löst −k∇²v = 1 mit v = 0 am Rand (dieselbe Reihe wie die Torsionsfunktion des Rechtecks, Timoshenko & Goodier):

```
v(x, y) = 16/(π⁴ k) · Σ_{m,n ungerade} sin(mπx/a) sin(nπy/b) / ( m n (m²/a² + n²/b²) )
Mittel über ein Quadrat der Seite w um (x, y):  v(x, y) − w²/(24 k) + O(w⁴)        (wegen ∇²v = −1/k)
```

v ist symmetrisch zu beiden Mittelachsen und hat in einem konvexen Gebiet genau ein Maximum → **Optimum in der Mitte (a/2, b/2)**; der Optimierer kennt die Symmetrie nicht (Start und Grenzen unsymmetrisch).

| Größe | Wert |
|---|---|
| Gebiet, Gitter | 0,12 m × 0,08 m, 48 × 32 (Δx = Δy = 2,5 mm) |
| Hintergrund | k = 1,0 W/(m·K), Anfangstemperatur 293,15 K |
| Quelle | Rechteck 0,01 m × 0,01 m, Material des Hintergrunds, P = 20 W/m |
| Ränder | alle vier Dirichlet 293,15 K |
| Stellgrößen | x ∈ [0,01; 0,10] m, y ∈ [0,01; 0,07] m, r = Δx/4 = 0,625 mm (N = 144 bzw. 96), Start (0,03; 0,06) |
| **Erwartet** | **(0,060; 0,040) m**; v(a/2, b/2) = 6,449368·10⁻⁴ m²K/W (Reihe bis m, n < 400) → T_mean − T₀ = 20/0,0096·(6,449368·10⁻⁴ − 4,17·10⁻⁶) = **1,3349 K** |

Nachgerechnet: in der Mitte 1,33652 K (Abweichung 1,6·10⁻³ K = 0,12 %); an (0,0456; 0,0333) 1,24842 K gegen 1,24818 K; die spiegelbildlichen Lagen (0,03; 0,06) und (0,09; 0,02) liefern denselben Wert. Die Mustersuche mit Modell findet exakt (0,06000; 0,04000) in 39 Auswertungen (r = Δx/2: 28); höchstens eine Zelle vom Optimum ist der beste Punkt ab der 6. Auswertung.

**Toleranz:** |x − 0,06|, |y − 0,04| ≤ 2,5 mm (1 Zelle; flaches Optimum, vgl. 8.3), Wert 1,3349 K ± 0,007 K (0,5 %: Diskretisierung O(Δx²) und vernachlässigte O(w⁴)-Glieder). Budget 60.

#### Orakel D – wie B, mit Nebenbedingung

Szene B; Ziel `field.mean` maximal unter der Nebenbedingung `field.max` ≤ T∞ + 15,5 K. Aus T_max(s): R₁(R − R₁) ≤ 15,5·R/(q″(1 − w/(2kR))) = 0,0251937 → R₁ ≤ 0,139843 oder R₁ ≥ 0,180157, also s ≤ 0,039843 m oder s ≥ 0,080157 m. Das freie Optimum 0,075 m ist unzulässig; der nähere Rand gewinnt (v ist eine Parabel um 0,075): **s\* = 0,080157 m**, T_mean − T∞ = 10,295 K.

Nachgerechnet: Brent mit Zulässigkeitsregel findet von Start 0,15 m und von 0,03 m aus s = 0,08125 m (zulässig, `field.max` − T∞ = 15,468 K, `field.mean` − T∞ = 10,289 K) in je 13 Auswertungen. **Toleranz:** Ergebnis zulässig und |s − s\*| ≤ 2,5 mm (Welligkeit 0,0156 K von `field.max` bei Steigung 24,6 K/m verschiebt die Grenze um 0,63 mm, dazu ein Rasterschritt). Budget 22.

### 10.3 Geprüft und verworfen

- **Kritischer Dämmradius r_kr = k/h** (Incropera u. a., Kap. 3.3): nicht darstellbar. (1) Wärmeübergang (Robin) gibt es nur an den vier Gebietsseiten (`scene-format.md`); die Außenfläche einer Rohrdämmung ist eine innere Grenzfläche. (2) Ein Ersatz – dünner Film mit k_f = h·δ zwischen Dämmung und einem Körper fester Temperatur – bräuchte zwei gekoppelte Radien (Dämmung und Innenkontur des festen Körpers), die keine Stellgröße gemeinsam ändert, und feste Zellen sind binär. (3) Das Optimum ist flach: Für r_i = r_kr/2 ändert ± 20 % im Radius den Wärmestrom nur um 0,9–1,6 % (Q ∝ 1/(ln(r/r_i) + r_kr/r)); die Leitung über gekrümmte Grenzen ist auf dem kartesischen Gitter nicht exakt (`Task_06`, 3.3). Die Lage des Optimums wäre damit nicht prüfbar. Für die ebene Wand gibt es keinen kritischen Wert (die Übergangsfläche wächst nicht).
- **Zweischichtwand mit Gesamtdicke oder Kosten als Nebenbedingung:** Der Widerstand ist linear in den Dicken – das Optimum liegt immer in einer Ecke des zulässigen Bereichs (lineares Programm), als Orakel für ein inneres Extremum untauglich. Die Reihenschaltung ist in Orakel A enthalten.
- **Rippe:** bräuchte Wärmeübergang an inneren Oberflächen (wie oben) oder `depthLoss` mit der Tiefe als Stellgröße (nicht vorgesehen).

## 11. Grenzen und ehrliche Hinweise (Nutzerdoku, Bericht)

- **Lokales Optimum:** Beide Verfahren sind lokale Suchen. Vorabtastung (1D) und Neustarts (nD) mindern das Risiko, beweisen aber nichts. Text: „Gefunden wurde ein lokales Optimum im gewählten Bereich. Andere, bessere Lösungen sind möglich; ⟨k⟩ von ⟨m⟩ Läufen endeten im selben Punkt.“
- **Budget:** Bei `budget` als Abbruchgrund ist das Ergebnis der beste bisherige Stand, nicht abgenommen. Text: „Das Budget war aufgebraucht, bevor die Suche abgeschlossen war; die Schrittweite lag zuletzt bei ⟨Δ⟩.“ Richtwerte: 1 Größe 10–15, n Größen etwa 20·n Auswertungen bei glatten Zielen (gemessen 37/54/73/95/120 für n = 2…6), das Zwei- bis Dreifache bei Tälern.
- **Auflösung:** Stellgrößen werden auf ¼ Zellweite gerundet; feiner unterscheidet das Gitter nicht. Flache Optima sind nur auf ± u bestimmt (8.3). Ergebnis mit feinerem Gitter gegenprüfen.
- **Stufen:** Körper fester Temperatur und Zielgrößen aus Zellwerten (`T_max` eines Körpers) ändern sich in Stufen einer Zelle; das Ergebnis liegt dann auf ± 1 Zelle fest.
- **Enge, gekrümmte Täler** (stark gekoppelte Stellgrößen, z. B. zwei Größen, die sich fast aufheben): Auf dem Raster kann die Suche im Tal vor dem Optimum enden, weil kein Koordinatennachbar besser ist. Gemessen an Rosenbrock ohne aktive Grenze (zwei Stellgrößen): je nach Raster und Start Ende 0,6 / 4,2 / 12,6 Rasterschritte neben dem Optimum (f = 4·10⁻⁴ / 2·10⁻⁴ / 4·10⁻³; N = 256 bzw. 512 von (−1,2; 1) bzw. N = 256 von (0; 0)) nach 101–118 Auswertungen; mit aktiver Grenze x ≤ 0,8 in vier Konfigurationen stets getroffen (123–207 Auswertungen). Für drei und mehr Stellgrößen ist das Verhalten in Tälern **nicht gemessen**; dort greift die vollständige Durchmusterung des Modells nur bei kleinen Schrittweiten. Abhilfe: Neustart vom Ergebnis mit engerem Bereich, weniger gekoppelte Stellgrößen wählen. Die „Abnahme“ (lokal optimal auf dem Raster) gilt nur für Koordinatennachbarn.
- **Sollwert mit mehreren Stellgrößen** ist unterbestimmt: Es gibt viele Lösungen; geliefert wird die vom Start aus zuerst erreichte.
- **Nebenbedingungen:** Das Ergebnis ist zulässig auf dem gerechneten Gitter, liegt aber auf der Grenze – ein feineres Gitter kann es knapp unzulässig machen. Reserve einplanen. Getestet ist eine Nebenbedingung je Aufgabe.
- **Diskrete Größen:** Kombinationen mit schlechtem Zwischenstand bekommen weniger Budget; eine Kombination, die erst spät aufholt, kann übersehen werden. Bei kleinem M lieber Budget erhöhen.
- **Unzuverlässige Läufe** (rote Ampel, nicht konvergiert) werden nicht gewertet; häufen sie sich, ist der Bereich oder das Gitter ungeeignet.
- **Zeitabhängige Läufe** (feste Dauer): Zielgröße ist der Endwert; Zeitschrittrauschen kommt zum Löserrauschen hinzu (Modus „Genau“ empfohlen).
- **GPU/f32:** In der App rechnet die GPU in f32; Zielwerte sind auf etwa 10⁻⁴ der Spanne reproduzierbar (`Task_11`). Die Störschwelle ε = 10⁻³ der Spanne deckt das ab.

## Quellen

Gelesen bzw. abgefragt am 2026-12-11. Im Volltext gelesen sind nur Moré & Wild und die CMA-ES-Seite; bei den übrigen Einträgen dieser Liste lag nur die Zusammenfassung (Websuche) vor – Aussagen daraus sind entsprechend vorsichtig zu lesen:

- J. J. Moré, S. M. Wild: Benchmarking derivative-free optimization algorithms, SIAM J. Optim. 20(1) (2009) 172–191 – Volltext der Preprint-Fassung (PDF) gelesen (Datenprofile, Abschnitte 5.1–5.3, 6; Zahlen in 2.2).
- N. Hansen: The CMA Evolution Strategy, [cma-es.github.io](https://cma-es.github.io/) – Seite gelesen (Vergleich mit Quasi-Newton, Einsatzgebiet). Populationsgröße λ = 4 + ⌊3 ln n⌋ aus N. Hansen: The CMA Evolution Strategy: A Tutorial, arXiv:1604.00772 (2016) – aus dem Gedächtnis.
- C. Audet, J. E. Dennis Jr.: Mesh adaptive direct search algorithms for constrained optimization, SIAM J. Optim. 17(1) (2006) 188–217 – nur Zusammenfassung über Websuche (dichte Abfragerichtungen, extreme Barriere).
- R. M. Lewis, V. Torczon: Pattern search algorithms for bound constrained minimization, SIAM J. Optim. 9(4) (1999) 1082–1099, DOI 10.1137/S1052623496300507 – nur Zusammenfassung über Websuche (Koordinatensuche und Hooke-Jeeves gelten unverändert mit Grenzen, Konvergenz gegen KKT-Punkt).
- A. J. Booker, J. E. Dennis Jr., P. D. Frank, D. B. Serafini, V. Torczon, M. W. Trosset: A rigorous framework for optimization of expensive functions by surrogates, Structural Optimization 17 (1999) 1–13, [DOI](https://dx.doi.org/10.1007/BF01197708) – Zusammenfassung.
- A. L. Custódio, H. Rocha, L. N. Vicente: Incorporating minimum Frobenius norm models in direct search, Comput. Optim. Appl. 46(2) (2010) 265–278, [DOI](https://link.springer.com/doi/10.1007/s10589-009-9283-0) – Zusammenfassung.
- A. R. Conn, S. Le Digabel: Use of quadratic models with mesh-adaptive direct search for constrained black box optimization, Optim. Methods Softw. 28(1) (2013) 139–158, [Preprint](https://optimization-online.org/2011/03/2955/) – Zusammenfassung.
- K. Deb: An efficient constraint handling method for genetic algorithms, Comput. Methods Appl. Mech. Engrg. 186 (2000) 311–338, [Nachweis](https://repository.ias.ac.in/9407) – Zusammenfassung (drei Vergleichsregeln, kein Strafparameter).
- L. M. Rios, N. V. Sahinidis: Derivative-free optimization: a review of algorithms and comparison of software implementations, J. Global Optim. 56 (2013) 1247–1293 – nur Zusammenfassung über Websuche (22 Löser, 502 Probleme; NEWUOA vorn beim Verfeinern einer Näherungslösung).
- M. J. D. Powell: The BOBYQA algorithm for bound constrained optimization without derivatives, Report DAMTP 2009/NA06, Cambridge (2009) – nur Zusammenfassung über Websuche (m = 2n + 1 Interpolationspunkte).
- npm-Register: `fmin`, `nlopt-js`, `optimization-js`, `ml-direct`, `bayesian-optimizer` (Version, Lizenz, Größe, Änderungsdatum; Abschnitt 2.4).

Aus dem Gedächtnis zitiert (bibliografische Angaben und Kernaussagen nicht erneut eingesehen):

- R. P. Brent: *Algorithms for Minimization without Derivatives*, Prentice-Hall 1973, Kap. 5 (`localmin`). J. Kiefer: Sequential minimax search for a maximum, Proc. Amer. Math. Soc. 4 (1953) 502–506.
- J. A. Nelder, R. Mead: A simplex method for function minimization, Computer J. 7 (1965) 308–313. K. I. M. McKinnon: Convergence of the Nelder–Mead simplex method to a nonstationary point, SIAM J. Optim. 9(1) (1998) 148–158. M. A. Luersen, R. Le Riche: Globalized Nelder–Mead method for engineering optimization, Computers & Structures 82 (2004) 2251–2260.
- R. Hooke, T. A. Jeeves: „Direct search“ solution of numerical and statistical problems, J. ACM 8 (1961) 212–229. V. Torczon: On the convergence of pattern search algorithms, SIAM J. Optim. 7(1) (1997) 1–25. C. Audet, J. E. Dennis Jr.: Analysis of generalized pattern searches, SIAM J. Optim. 13(3) (2003) 889–903. T. G. Kolda, R. M. Lewis, V. Torczon: Optimization by direct search: new perspectives on some classical and modern methods, SIAM Review 45(3) (2003) 385–482.
- A. R. Conn, K. Scheinberg, L. N. Vicente: *Introduction to Derivative-Free Optimization*, SIAM 2009. C. Audet, W. Hare: *Derivative-Free and Blackbox Optimization*, Springer 2017. M. J. D. Powell: The NEWUOA software for unconstrained optimization without derivatives, in: Large-Scale Nonlinear Optimization, Springer 2006, 255–297.
- D. R. Jones, M. Schonlau, W. J. Welch: Efficient global optimization of expensive black-box functions, J. Global Optim. 13 (1998) 455–492.
- K. Jamieson, A. Talwalkar: Non-stochastic best arm identification and hyperparameter optimization, AISTATS 2016. Z. Karnin, T. Koren, O. Somekh: Almost optimal exploration in multi-armed bandits, ICML 2013.
- M. D. McKay, R. J. Beckman, W. J. Conover: A comparison of three methods for selecting values of input variables in the analysis of output from a computer code, Technometrics 21(2) (1979) 239–245. J. H. Halton: On the efficiency of certain quasi-random sequences of points in evaluating multi-dimensional integrals, Numer. Math. 2 (1960) 84–90.
- F. P. Incropera, D. P. DeWitt, T. L. Bergman, A. S. Lavine: *Fundamentals of Heat and Mass Transfer*, Wiley, Kap. 3.1 (ebene Wand, Reihenschaltung), 3.3 (kritischer Dämmradius), 3.5 (Leitung mit Wärmequellen). H. S. Carslaw, J. C. Jaeger: *Conduction of Heat in Solids*, 2. Aufl., Oxford 1959, Kap. XIV (Greensche Funktionen, Symmetrie). S. P. Timoshenko, J. N. Goodier: *Theory of Elasticity*, 3. Aufl., McGraw-Hill 1970 (Reihe für −∇²v = 1 im Rechteck).

Projektintern: `Task_06-szenenmodell-rasterung.md` (Teilzellen, Halbzellen-Regel, feste Zellen), `Task_11-mehrgitter-stationaer.md` (Toleranzen, f32-Grenzen), `docs/project-format.md`, `src/api/case-results.ts`.

Eigene Herleitungen und Messungen: Verfahrensvergleich und alle Auswertungszahlen (2.3, 4, 5, 10.1; Prototyp), Rasterschema und Fortsetzen über den Speicher (3.1), Neustartregel (3.5), Budgetstaffel (6), Diagnose der Lageunsicherheit (8.3), Orakel A–D mit Nachrechnung am f64-Kern (10.2), Lageformel für die Quelle endlicher Breite und Reziprozitätsargument (10.2 B, C), Abschätzung zum kritischen Radius (10.3).
