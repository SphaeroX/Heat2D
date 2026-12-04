# Task_31 – Behälter mit Füllung: Modell, Geometrie, Physikgrenzen, Testorakel

> Wann lesen: bevor du das Modell „Hülle mit Füllung“ (`Shape.container`), die Zerlegung in Teilformen, den Halbebenen-Beschnitt der Rasterung, die Fluidwahl der Strömung (`sceneFluid`) oder die Behälter-Orakel änderst. Grundlagen: [`Task_06-szenenmodell-rasterung.md`](Task_06-szenenmodell-rasterung.md) (Teilzellen, Restpolygon, Halbzellen-k), [`Task_13-stroemung-projektion.md`](Task_13-stroemung-projektion.md), [`Task_14-konvektion-kopplung.md`](Task_14-konvektion-kopplung.md), [`Task_16-flaechenstrahlung.md`](Task_16-flaechenstrahlung.md).

Stand: 2026-12-03 (Vorab-Research, vor der Umsetzung; **beim Start von Task_31 auf Aktualität prüfen** – insbesondere gegen das Ergebnis von Task_23, dessen Aufarbeitung `Task_23-freiform-splines.md` zu diesem Zeitpunkt noch nicht vorlag). SI-Einheiten, 2D-Schnitt, integrale Größen je Meter Tiefe. Zahlen in Abschnitt 6 sind mit einem unabhängigen Python-Skript (numpy/scipy, f64) nachgerechnet; es ist nicht Teil des Repositories, die Formeln stehen hier vollständig.

## 1. Ausgangslage im Code (geprüft am 2026-12-03)

| Befund | Fundstelle | Folge für den Behälter |
|---|---|---|
| Formen werden von oben nach unten je Teilzelle am **Restpolygon** geschnitten; eine obere Form verdeckt die untere exakt, anstoßende Formen bleiben fugenlos | `src/sim/raster/raster-cpu.ts`, Aufarbeitung Task_06, 2.3 | Ein Behälter, der **vor** der Rasterung in gestapelte Teilformen zerlegt wird, ist per Konstruktion identisch zu denselben Einzelformen. Die Rasterung braucht kein „Behälter“-Wissen. |
| Rasterdatensatz je Form: 20 Werte, Arten `rect`, `ellipse`, `polygon`; keine Löcher, kein Beschnitt | `src/sim/raster/shapes.ts` (`SHAPE_STRIDE`, `KIND`), `sdf.ts`, `raster.wgsl` | Wand = Außenkontur, Hohlraum und Füllung liegen **darüber** (Stapel statt Loch). Teilfüllung nicht rechteckiger Hohlräume braucht eine Ergänzung (Abschnitt 3.4). |
| Waagerechte Kante exakt auf einer Zellfläche: der offene Flächenanteil hängt am Vorzeichen von `d` (Rundung) | `sampleSegmentFluid`, Zweig `|g| ≤ 1e-12`; Task_06, Abschnitt 7 | Zwei **deckungsgleiche** Kanten verschiedener Formen an einer Öffnung können die Öffnung für die Strömung verschließen → Öffnungen nie durch deckungsgleiche Kanten bilden (3.3). |
| Splitter < `MIN_OPEN_FRACTION` = 10⁻³ gelten als geschlossen; abgeschlossene Fluidtaschen werden verankert | `src/sim/ref/flow.ts` (`MIN_OPEN_FRACTION`, `anchorClosedPockets`) | Ein geschlossener Behälter mit Fluidfüllung ist ein geschlossenes Teilgebiet; der Drucklöser kommt damit zurecht. |
| **Ein Fluid je Szene:** `sceneFluid` nimmt das Hintergrundmaterial, wenn es ein Fluid ist, sonst das erste Fluid der Formliste; dessen ρ, μ, β, c_p gelten für die **ganze** Strömung | `src/sim/flow-scene.ts` | siehe Abschnitt 5 |
| **Alle** Materialien mit `phase: "fluid"` sind für die Strömung offen (`S.FLUID` = 1), egal welches Fluid | `compileShapes` | siehe Abschnitt 5 |
| Advektion der Temperatur mit `cf = ρ c_p` des Szenenfluids auf allen offenen Flächen; die Speicherkapazität je Zelle kommt dagegen aus der Rasterung (richtiges Material) | `src/ui/sim-runtime.ts` (`updateConvection`), `src/sim/ref/convection.ts` (`advectionRate`) | siehe Abschnitt 5 |
| Flächenleitwert zwischen zwei Zellen ist immer die Reihenschaltung beider **Halbzellen**, auch wenn eine Zelle Dirichlet-Zelle ist | `src/sim/ref/coefficients.ts` (`gx`, `gy`) | „Füllung mit fester Temperatur“ wirkt über eine halbe Zelle Füllmaterial; bei Wasser neben Messing verfälscht das ein Flussorakel (6.2). |
| Strahlungsflächen entstehen aus Formkonturen an Grenzen undurchsichtig ↔ durchsichtig; durchsichtig = `phase === "fluid"`; Ellipsen werden dafür polygonisiert (≥ 64 Ecken) | `src/sim/radiation/model.ts` (`outline`, `sceneSampler`, `buildPatches`) | Die Teilformen des Behälters liefern die Innenflächen automatisch, wenn `outline`/`sceneSampler` die zerlegten Teile sehen (4.3). |
| Ampel „Kleinster Körper“: kleinste lokale Ausdehnung aller Formen in Zellen; gut ≥ 10, prüfen ≥ 2 | `src/sim/balance.ts` (`minCellsAcrossBodies`, `ACCURACY_THRESHOLDS.resolution`) | Die Wanddicke muss als eigene Ausdehnung eingehen (4.5). |
| Robin-Rand (h, T∞) gibt es nur an den vier Gebietsseiten, nicht an Formen | `docs/scene-format.md` | Orakel „konzentrierte Kapazität“: Behälter = ganzes Gebiet (6.3). |
| Kein Galeriebeispiel hat Strömung **und** zwei benutzte Fluide | `src/core/scene/examples/*.json` (nur `loeffel-tee.json` nutzt Luft und Wasser, ohne `flow`) | Eine Änderung der Fluidregel (5.3) ändert kein vorhandenes Beispiel. |
| Task_23 nennt im Umfang Pfade, Löcher, Vereinigen/Abziehen/Schnitt – **keinen Konturversatz** | `Roadmap/Tasks/Task_23.md` | Der Versatz für Freiformen ist Arbeit von Task_31 (3.6); die Bibliothekswahl in Task_23 entscheidet, ob er fertig vorliegt. |

## 2. Modellentscheidung

### 2.1 Varianten

| Variante | Rasterung | Undo / API | Rollen, Strahlung, Sensoren | Urteil |
|---|---|---|---|---|
| A: neue Geometrieart `container` in `Geometry` | Rasterkern müsste Ringe/Teilfüllungen als eigene Art können (CPU + WGSL) | ein Kommando | zwei Materialien und zwei Rollen passen nicht in „Geometrie“; alle Geometrie-Nutzer (Strahlung, Sonne, Ventilator, Bilanz, Treffertest) brauchen einen neuen Fall | verworfen: vermischt Geometrie mit Material, größter Eingriff |
| B: Gruppe aus Einzelformen (gemeinsame Gruppen-ID) | unverändert | jede Geste = Batch über mehrere Formen | je Form wie heute | verworfen als Behältermodell: Wanddicke und Füllhöhe wären nicht gespeichert, sondern nur in Koordinaten versteckt; Teile laufen bei Skalieren/Drehen auseinander oder brauchen einen Zwangslöser. Eine allgemeine Gruppe bleibt eine eigene, unabhängige Funktion (offene Frage im Task). |
| **C: optionales Feld `container` an der Form, Ableitung der Teilformen vor der Rasterung (gewählt)** | Rasterkern sieht nur Teilformen in Stapelreihenfolge → identisch zu Einzelformen | ein `updateShape` je Geste; `changes.container` | Wandrolle = `shape.role`, Füllrolle im Feld; Strahlung/Sonne/Bilanz arbeiten auf den Teilformen | **gewählt** |

### 2.2 Gewähltes Modell

Die Form bleibt die **Außenkontur** mit dem **Wandmaterial**; `material`, `role`, `initialTemperature` der Form gelten für die Wand. Ein optionales Feld beschreibt Hohlraum und Inhalt:

```ts
interface Shape { /* wie bisher */ container?: Container }

interface Container {
  /** Wanddicke, m (> 0): einheitlich, oder je Seite im lokalen System (nur Rechteck) */
  wallThickness: number | { left: number; right: number; bottom: number; top: number };
  /** Oberseite (lokal +v) offen: keine Wand oben (zunächst nur Rechteck); fehlt: geschlossen */
  open?: boolean;
  /** Inhalt; fehlt er, ist der Hohlraum leer (Hohlkörper) */
  fill?: {
    material: string;            // Schlüssel in materials
    /** Füllstand 0…1 als Anteil der Hohlraumhöhe längs lokal +v; fehlt: 1 */
    level?: number;
    role?: Role;                 // nur none | heater | fixed
    initialTemperature?: number; // K
  };
  /** Material des leeren Hohlraumteils geschlossener Behälter; fehlt: Hintergrundmaterial */
  emptyMaterial?: string;
}
```

Begründung der Einzelpunkte:

- **Optionales Feld ohne Versionssprung** (wie `sensors`, `flow`, `depth`): alte Dateien, Teilen-Links und Galerieszenen bleiben gültig und rastern bitgleich; `SCENE_VERSION` bleibt 1. Ältere App-Stände lehnen neue Dateien wegen des unbekannten Felds ab – gleiche Praxis wie bei allen bisherigen Erweiterungen.
- **Füllstand als Anteil** (dimensionslos): bleibt beim Skalieren erhalten, der Inspector zeigt zusätzlich die Höhe in mm. Bezug ist das **lokale** System der Form (dreht mit). Die Alternative „waagerecht im Weltsystem“ ist mit dem Halbebenen-Beschnitt (3.4) technisch gleich einfach, verlangt aber Flächenerhaltung beim Drehen (Füllstand aus A(h) = A₀ durch Bisektion) – als Erweiterung `levelFrame: "world"` möglich, ohne das Modell zu ändern.
- **Mehrschichtige Wände** bleiben möglich: `wallThickness` und Wandmaterial könnten später zu einer Liste von Schichten werden; das Stapelprinzip (3.1) trägt beliebig viele ineinander liegende Konturen.
- **IDs der Teile** (für Wärmequellen-Slots, Energiebericht, Thermostat): Wand = `id`, Füllung = `id + "#fill"`, Leerraum = `id + "#empty"`. Die Prüfung nimmt die abgeleiteten IDs in die Menge der vergebenen IDs auf (keine Kollision mit Formen oder Sensoren).

### 2.3 Eine zentrale Ableitung

`expandShapes(doc): RasterPart[]` in `src/core/scene/container.ts` (reine Funktion, kein DOM) liefert für jede Form 1…3 Teile in Stapelreihenfolge am Rang der Form. `RasterPart = Shape & { clip?: HalfPlane }` ist ein interner Typ (nicht im Dateiformat). **Alle** Geometrie-Nutzer lesen die Teile statt `doc.shapes`: `compileShapes`, `changedRegion`, `outline`/`sceneSampler` (Strahlung), Sonne/Schatten, `minCellsAcrossBodies`, `defaultHeaterSlots`/`SceneCompiler.updateSlots`, `sceneFluid`. Editor-Treffertest, Auswahl und Griffe arbeiten weiter auf der Form (Außenkontur) – der Behälter ist **ein** Objekt.

Folgen:

- **Rasterung:** bitgleich zu den Einzelformen, die „Auflösen“ erzeugt, sofern kein Beschnitt beteiligt ist (Vollfüllung, leerer Hohlraum, offenes Rechteck). Mit Beschnitt (Teilfüllung): gleiche Flächen bis Rundung, siehe 3.4.
- **Undo:** jede Geste (Aufziehen, Wanddicke, Füllstand, Material) ist ein `updateShape`/`addShape` → eine Stufe. „Füllung hinzufügen“ = `updateShape { container }`; „Auflösen“ = `batch [deleteShape, addShape …]` → eine Stufe, Undo stellt den Behälter exakt wieder her.
- **Sensoren:** unverändert (messen Felder am Ort). Thermostate verweisen auf Sensor-IDs, nicht auf Teile.
- **Wärmequelle in der Wand:** „gleichmäßig über die sichtbare Fläche“ – die Normierung `q = P·φ_h/A_h` (Task_06, Abschnitt 4) nutzt die gerasterte **sichtbare** Fläche; Hohlraum und Füllung liegen darüber, also verteilt sich P exakt auf die Wandfläche.

## 3. Geometrie

Lokales System der Form: Ursprung = Position, u nach rechts, v nach oben (vor der Drehung). „Unten“ = kleinstes v.

### 3.1 Stapelprinzip

```
geschlossen:   [ Wand = Außenkontur, Wandmaterial ]
               [ Leerraum = Innenkontur, emptyMaterial ]      (nur wenn level < 1 oder keine Füllung)
               [ Füllung = Innenkontur, beschnitten v ≤ v_F ] (nur wenn Füllung und level > 0)
```

Regel: **Jede Grenzfläche wird von genau einer Formkante bestimmt** (Überdeckung statt Anstoßen). Wand ↔ Hohlraum bestimmt die Innenkontur; Füllung ↔ Leerraum die Beschnittgerade; Füllung und Leerraum benutzen **denselben** Konturdatensatz, ihre Ränder sind deshalb bitgleich – es entsteht kein Film aus Leerraum-Material (z. B. Luft) zwischen Füllung und Wand. Ein solcher Film wäre der künstliche Kontaktwiderstand, den Task_06, 2.3 ausschließt.

### 3.2 Rechteck (exakt)

Außenmaße W × H, a = W/2, b = H/2, Wanddicken t_l, t_r, t_b, t_t (einheitlich: alle = t).

```
Hohlraum:  u ∈ [−a + t_l, a − t_r],  v ∈ [−b + t_b, b − t_t]
           w_i = W − t_l − t_r,  h_i = H − t_b − t_t,  Mitte (c_u, c_v) = ((t_l − t_r)/2, (t_b − t_t)/2)
Füllung:   v ≤ v_F = −b + t_b + level · h_i
Flächen:   A_Hohl = w_i h_i,  A_Füll = level · w_i h_i,  A_leer = (1 − level) w_i h_i,  A_Wand = W H − w_i h_i
```

Gültig für t_l + t_r < W und t_b + t_t < H (einheitlich: t < ½ min(W, H)). Im Weltsystem ist der Mittelpunkt des Hohlraums `localToWorld(transform, [c_u, c_v])`, die Drehung ist die der Form. Beim Rechteck ist die Füllung selbst wieder ein Rechteck (Breite w_i, Höhe level·h_i, Mitte (c_u, −b + t_b + level·h_i/2)); `expandShapes` darf hier statt des Beschnitts ein gewöhnliches Rechteck über dem Leerraum-Rechteck erzeugen. Empfehlung: **überall den Beschnitt verwenden** (ein Weg, bitgleiche Seitenkanten von Füllung und Leerraum); „Auflösen“ schreibt für Rechtecke echte Rechtecke.

### 3.3 Offenes Rechteck

`open: true` heißt t_t = 0 und keine Wand über dem Hohlraum. Der naheliegende Stapel (Hohlraum-Rechteck bis zur Oberkante) hat an der Öffnung zwei deckungsgleiche Kanten (Außen- und Hohlraum-Oberkante, aus verschiedenen Mittelpunkten berechnet, also um einige ulp verschieden). Liegt die Oberkante auf einer Zellfläche (Rasten am Gitter), entscheidet die Rundung, ob `sampleSegmentFluid` dort Wand sieht – die Öffnung könnte für die Strömung zu sein. Deshalb:

```
offen:   [ Füllung = Unterlage-Rechteck  u ∈ [−a + t_l/2, a − t_r/2],  v ∈ [−b + t_b/2, v_F] ]   (unter der Wand)
         [ Wand = U-Polygon mit 8 Ecken ]                                                          (darüber)
U-Polygon (lokal, gegen den Uhrzeigersinn):
  (−a, −b), (a, −b), (a, b), (a − t_r, b), (a − t_r, −b + t_b), (−a + t_l, −b + t_b), (−a + t_l, b), (−a, b)
```

Die Unterlage reicht bis zur **Wandmitte** und wird dort von der Wand verdeckt; sichtbar bleibt sie nur in der Kerbe unterhalb des Füllstands. Alle Kontakte Wand ↔ Füllung bestimmt das U-Polygon allein, die Kerbe oberhalb des Füllstands ist echt offen (dort gilt, was in der Zeichenreihenfolge darunter liegt, normalerweise der Hintergrund) – ein `emptyMaterial` gibt es für offene Behälter nicht. Flächen wie 3.2 mit t_t = 0; A_Wand = W H − w_i (H − t_b).

Offene Behälter anderer Formen brauchen die Differenz aus Task_23 (3.6).

### 3.4 Teilfüllung: Halbebenen-Beschnitt im Rasterdatensatz

Der Füllbereich „Innenkontur ∩ {v ≤ v_F}“ ist bei Kreis und Ellipse ein Kreis-/Ellipsenabschnitt, bei nicht konvexen Konturen ggf. mehrteilig – als Rechteck/Ellipse/Polygon nicht (oder nur genähert) darstellbar. Varianten:

| Variante | Genauigkeit | Aufwand | Urteil |
|---|---|---|---|
| Abschnitt als Polygon (N Ecken) über dem nativen Kreis | Polygon weicht um die Pfeilhöhe vom Kreis ab → Film aus Leerraum-Material zwischen Füllung und Wand (bei r = 50 mm, N = 128: bis 15 µm Luft ≙ 5,8·10⁻⁴ m²K/W, das 35-Fache einer 2-mm-Messingwand) | kein Kerneingriff | verworfen (künstlicher Kontaktwiderstand) |
| Reihenfolge umdrehen (Füllung = volle Innenkontur, Leerraum-Polygon darüber) | Film aus Füllmaterial an der oberen Innenwand, thermisch unbedeutend, aber unsauber; mehrteilige Füllungen nicht abgedeckt | kein Kerneingriff | Rückfallebene |
| **Beschnitt-Halbebene je Rasterdatensatz (gewählt)** | Gerade exakt (wie jede gerade Kante), Ecken wie Task_06, 2.4 (≤ ¼ Teilzelle je Ecke); nicht konvexe und mehrteilige Füllungen ohne Zusatz | `SHAPE_STRIDE` 20 → 23 (`CLIP_NX`, `CLIP_NY`, `CLIP_C`, lokal; Kennung „kein Beschnitt“: Normale (0, 0)); `sdf.ts` und `raster.wgsl`: `d = max(d_Form, d_Ebene)`, Normale vom größeren | **gewählt** |

`max` zweier Abstandsfelder ist auf dem Rand der Schnittmenge exakt null und hat dort die richtige Normale; mehr braucht das Tangential-Halbebenen-Verfahren (Task_06, 2.2) nicht. Der Beschnitt ändert den gemeinsam genutzten Rasterkern → vollständige Suite, GPU ↔ f64-Toleranzen und „inkrementell = vollständig“ erneut belegen. Datensätze ohne Beschnitt müssen bitgleich wie heute rastern (Zweig überspringen, nicht `max` mit +∞ rechnen, damit f32 und f64 gleich bleiben).

Flächen des Füllbereichs (Füllhöhe h = level · Hohlraumhöhe, gemessen vom tiefsten Punkt):

```
Kreis, Radius r:        A(h) = r² arccos((r − h)/r) − (r − h) √(2 r h − h²),   0 ≤ h ≤ 2r
Ellipse, Halbachsen a (u), b (v), Sehne parallel u:
                        A(h) = a b [ arccos(1 − h/b) − (1 − h/b) √(2 h/b − h²/b²) ],   0 ≤ h ≤ 2b
Polygon:                Fläche des mit v ≤ v_F beschnittenen Polygons (Sutherland-Hodgman + Gaußsche Trapezformel)
```

Die Ellipsenformel folgt aus der Kreisformel durch die flächentreue Streckung (u, v) → (u·a/b, v) des Kreises mit Radius b (Flächen skalieren mit a/b; eigene Herleitung). Die Formeln gelten im lokalen System; eine Drehung der Form ändert die Flächen nicht, weil der Füllstand mitdreht. Der Füllstand schneidet eine gedrehte Form im Weltsystem also schräg – genau das prüft der Test „gedrehter Behälter“.

### 3.5 Ellipse: Die Parallelkurve ist keine Ellipse

Die Kurve im festen Abstand t innerhalb einer Ellipse (Parallelkurve) ist für a ≠ b **keine** Ellipse, sondern eine algebraische Kurve höheren Grades (Grad 8). Parameterform über den Normalenwinkel φ (Stützfunktion `H(φ) = √(a² cos²φ + b² sin²φ)`):

```
Außenpunkt:  P(φ) = (a² cos φ, b² sin φ) / H(φ)
Innenpunkt:  Q(φ) = P(φ) − t (cos φ, sin φ)
regulär (keine Spitzen, konvex) für  t < ρ_min = b²/a   (a ≥ b; kleinster Krümmungsradius an den Hauptscheiteln)
Fläche innen (Steiner-Formel für den inneren Parallelbereich eines konvexen Gebiets):  A_i = A − t L + π t²
Wandfläche:  A_Wand = t L − π t²,   L = 4 a E(e²),  e² = 1 − b²/a²  (vollständiges elliptisches Integral 2. Art)
```

Varianten:

| Variante | Fehler | Urteil |
|---|---|---|
| Kreis (a = b): Innenkreis r − t | exakt, nativ | **immer so** |
| Innenellipse mit Halbachsen (a − t, b − t) | Wand ist an den Scheiteln t, dazwischen dünner: in erster Ordnung `t_lokal/t = (b cos²θ + a sin²θ)/√(b² cos²θ + a² sin²θ)`, Minimum **2√(ab)/(a + b)** (eigene Herleitung; Verhältnis geometrisches/arithmetisches Mittel). Exakt nachgerechnet (kleinster Abstand, t/b = 0,02…0,2): a/b = 1,1 → −0,1 %; 1,2 → −0,4…−0,5 %; 1,5 → −2,0…−2,4 %; 2 → −5,8…−6,6 %; 3 → −13,5…−15,0 % | verworfen als Standard: Der Wandwiderstand (∝ t) wäre um denselben Betrag falsch, ohne dass der Nutzer es sieht |
| **Exakte Parallelkurve als flächentreues Polygon (gewählt für a ≠ b)** | Ecken Q(φ_k) mit gleichmäßigem Normalenwinkel φ_k = 2πk/N; Pfeilhöhe je Kante ≈ (ρ − t)(2π/N)²/8 ≤ (a²/b − t)(2π/N)²/8; danach alle Ecken um √(A_i/A_Polygon) strecken → **Fläche exakt** A_i, Konturabweichung ± halbe Pfeilhöhe | **gewählt** |

Wahl von N: Pfeilhöhe ≤ 1 % der Wanddicke (Wandwiderstand lokal auf 1 % genau), d. h. `N = ⌈2π √((a²/b − t)/(0,08 t))⌉`, begrenzt auf 64 … 512. Beispiel a = 60 mm, b = 40 mm, t = 4 mm: N = 103; unskalierter Flächenfehler bei N = 128: −5,3·10⁻⁴, bei 256: −1,3·10⁻⁴ (nachgerechnet). Wird die Obergrenze 512 erreicht (sehr dünne Wand an flacher Ellipse), meldet der Inspector die erreichte Schranke. Kosten: Polygon-Abstandsfeld O(N) je Teilzelle im Hüllrechteck – dieselbe Größenordnung wie Freiformkonturen nach Task_23.

Prüfung: `t < b²/a` (sonst Fehler „Wanddicke erreicht den kleinsten Krümmungsradius“), zusätzlich t < min(a, b).

### 3.6 Polygone und Freiformen (Konturversatz)

Die Innenkontur ist die **Erosion** der Außenkontur um t: {p : Abstand zum Äußeren ≥ t}. Ihr Rand hat an konvexen Ecken der Außenkontur scharfe Ecken (versetzte Kanten schneiden sich), an einspringenden Ecken Kreisbögen mit Radius t; sie kann in mehrere Teile zerfallen oder verschwinden.

- **Konvexes Polygon (ohne Bibliothek):** Kanten um t nach innen versetzen und schneiden. Solange keine Kante verschwindet: `A_i = A − t L + t² Σ_i cot(α_i/2)` mit den Innenwinkeln α_i (eigene Herleitung; Rechteck: Σ = 4 → (W − 2t)(H − 2t); regelmäßiges n-Eck: Σ = n tan(π/n); Grenzfall glatte Kurve: π → Steiner-Formel). Prüfung: Jede versetzte Kante behält positive Länge.
- **Allgemeines Polygon / Pfad (Task_23):** Versatz über eine Clipping-Bibliothek mit Offset-Funktion, z. B. Clipper2 `InflatePaths` mit negativem Delta und runden Verbindungen; die Bogentoleranz ist die Fehlerschranke (wie 3.5: ≤ 1 % von t). Bézier-Kanten werden vorher mit der Schranke aus Task_23 zerlegt. Zerfällt die Innenkontur in mehrere Teile, entstehen mehrere Hohlraum-Datensätze mit demselben Material; der Beschnitt (3.4) gilt für alle.
- **Offen bei beliebiger Form:** Wand = Außenkontur minus „Hohlraum nach oben verlängert“ (Differenz aus Task_23). Die genaue Definition der Öffnung für runde Formen ist eine offene Frage im Task.

**Abhängigkeit zu Task_23:**

| Ohne Task_23 möglich | Erst mit Task_23 |
|---|---|
| Rechteck geschlossen/offen, Wanddicke je Seite, Füllstand | Polygon nicht konvex, Pfad/Spline/Freihand als Außenkontur |
| Kreis und Ellipse geschlossen, einheitliche Wand, Füllstand (Beschnitt) | offene Behälter außer Rechteck |
| konvexes Polygon geschlossen (Kantenversatz) | Hohlraum, der in mehrere Teile zerfällt |
| Modell, Format, Editor, API, Orakel vollständig | „Auflösen“ einer Teilfüllung in exakte Einzelformen (Kreisabschnitt als Pfad mit Bogen) |

Die Roadmap ist streng numerisch; Task_23 ist beim Start von Task_31 archiviert. **Aber:** Konturversatz steht nicht im Umfang von Task_23. Liefert Task_23 keine Bibliothek mit Offset (z. B. `polygon-clipping` oder `martinez` statt Clipper2), muss Task_31 den Versatz selbst beschaffen (Lizenzprüfung, `npm install`, `npm run licenses`).

## 4. Folgen für die übrigen Schichten

### 4.1 Prüfung (`validate.ts`)

Pfade wie `scene.shapes[2].container.wallThickness`. Regeln: Wanddicke(n) > 0 und kleiner als die Grenzen aus 3.2/3.5/3.6; Objektform der Wanddicke und `open` nur bei `rect` (bis Task_23 mehr erlaubt); `level` in [0, 1]; `fill.material` und `emptyMaterial` vorhanden; `fill.role` nur `none | heater | fixed`; `emptyMaterial` nicht zusammen mit `open`; abgeleitete IDs kollisionsfrei.

### 4.2 Änderungserkennung (`region.ts`)

`rasterKey` muss `container` enthalten (die Teile liegen innerhalb der Außenhülle, das Hüllrechteck der Form genügt). Die Leistung einer Füll-Wärmequelle gehört wie bei der Wand nicht zum Schlüssel. Ändert sich das Hintergrundmaterial, ist ohnehin `"full"` – das deckt den Standard `emptyMaterial` ab.

### 4.3 Strahlung und Sonne

`outline()` und `sceneSampler()` arbeiten auf den Teilen; ein beschnittenes Teil liefert die mit der Halbebene beschnittene Kontur (Sutherland-Hodgman; bei nicht konvexen Konturen entstehen Brückenkanten auf der Beschnittgeraden, die `buildPatches` über die Besitzerprüfung `owner !== s` verwirft), der Innentest ist „in der Kontur **und** in der Halbebene“. Damit sind die Innenflächen (Wand ↔ Luft im Hohlraum, Füllstandslinie einer festen Füllung) eigene Strahlungsflächen. **Grenze:** Fluide sind für die Strahlung durchsichtig – auch Wasser. Für langwellige Strahlung ist das falsch (Wasser absorbiert Wärmestrahlung in wenigen µm, ε ≈ 0,96): Durch eine Wasserfüllung „sehen“ sich die Innenwände. Bei Behälter-Temperaturen ist der Fehler klein gegen Leitung im Wasser, muss aber in der Kurzanleitung stehen.

### 4.4 Rollen

| Teil | none | heater | fixed | fan |
|---|---|---|---|---|
| Wand (`shape.role`) | ja | ja, P über die sichtbare Wandfläche | ja | wie heute (wirkt über das umschreibende Rechteck, bei einem Behälter sinnlos → Inspector blendet es aus) |
| Füllung (`fill.role`) | ja | ja, eigener Slot `id#fill`, Thermostat möglich | ja (Hinweis 6.2: wirkt im Zellmittelpunkt, eine halbe Zelle Füllmaterial bis zur Wand) | nein (Prüfung lehnt ab) |

Ein nur am Boden beheizter Topf ist eine eigene Form (Heizplatte) unter dem Behälter – so auch das Galeriebeispiel.

### 4.5 Ampel für dünne Wände

`minCellsAcrossBodies` wertet je Teil die kleinste Ausdehnung: für die Wand die **kleinste Wanddicke**, für Füllung/Leerraum deren kleinste Ausdehnung (Füllhöhe bzw. Hohlraumbreite). Die vorhandenen Schwellen gelten unverändert (gut ≥ 10, prüfen ≥ 2 Zellen, darunter unzuverlässig). Was unterhalb der Auflösung physikalisch passiert: Die Laminat-/Halbzellen-Regel (Task_06, 3.2) rechnet eine gerade Wand **quer** zum Fluss auch dann exakt (Reihenwiderstand t/k an beliebiger Stelle der Zelle, Orakel „Schichtwand quer“ 1,7·10⁻¹⁴) und längs exakt (k·t); ungenau werden Ecken, gekrümmte und schräge Wände und – entscheidend – die **Strömung**: Eine Wand dünner als eine Teilzelle schließt Flächen nicht sicher, die Füllung kann durch die Wand „lecken“. Deshalb zusätzliches Kriterium bei eingeschalteter Strömung: Wanddicke < 1 Zelle → Stufe „unzuverlässig“ mit eigenem Text („Wand dünner als eine Zelle: für die Strömung nicht dicht“). Die Schwelle 1 Zelle ist eine Festlegung (4 Teilzellen); belegen durch den Test „Füllung bleibt im Behälter“ (kein offener Flächenanteil ≥ 10⁻³ zwischen Hohlraum und Umgebung).

## 5. Fluidfüllung bei einem Fluid je Szene

### 5.1 Was heute passiert (Wasser im Topf, Luft als Hintergrund, Strömung an)

`sceneFluid` wählt Luft. Die Wasserzellen sind für die Strömung offen und rechnen mit **Luftwerten**: ν = 1,51·10⁻⁵ statt 1,00·10⁻⁶ m²/s, β = 3,41·10⁻³ statt 2,07·10⁻⁴ 1/K (16-fach). Die Advektion trägt `ρc_p(Luft) = 1211 J/(m³K)`, gespeichert wird mit `ρc_p(Wasser) = 4,177·10⁶ J/(m³K)` – der advektive Wärmetransport im Wasser ist um den Faktor 2,9·10⁻⁴ zu klein. An einer offenen Oberseite strömt außerdem „Luft“ durch das Wasser, ohne dass sich die Materialverteilung bewegt. Das Ergebnis ist weder ruhendes Wasser noch konvektierendes Wasser: **physikalisch nicht deutbar**. Ohne `flow` ist alles richtig (reine Leitung mit den richtigen Stoffwerten).

### 5.2 Fälle

| Fall | Verhalten | Bewertung |
|---|---|---|
| keine Strömung | Füllung leitet mit k, ρc_p des Füllmaterials | richtig als „ruhende Füllung“ |
| Strömung, Füllmaterial = strömendes Fluid (Luft im Gehäuse in Luft; Wasser im Topf in einer Wasser-Szene) | Konvektion im Behälter mit richtigen Werten; geschlossener Hohlraum = verankerte Tasche | richtig (Boussinesq, Grenzen aus Task_14) |
| Strömung, Füllung ist ein **anderes** Fluid | heute: 5.1 | muss geändert oder gesperrt werden |

### 5.3 Empfehlung (Entscheidung des Nutzers, siehe offene Fragen im Task)

1. **Fremde Fluide ruhen:** Nur das strömende Fluid ist für die Strömung offen; jedes andere Fluid wird in `compileShapes` mit `S.FLUID` = 0 gerastert (bei eingeschalteter Strömung) und leitet nur. Statusleiste/Inspector: „Füllung Wasser ruht – es strömt nur Luft“. Ohne `flow` bleibt die Rasterung bitgleich wie heute.
2. **Strömendes Fluid wählbar:** optionales `flow.fluid` (Materialschlüssel); fehlt es, gilt die bisherige Regel. Damit kann das Galeriebeispiel das **Wasser** konvektieren lassen und die Luft ruhen. Ein Wechsel des strömenden Fluids ist für `changedRegion` `"full"`.
3. Für die Strahlung bleibt `phase` maßgeblich (4.3).

Grenzen, die damit in der Kurzanleitung stehen müssen:

- Eine ruhende Flüssigkeit ist die **untere Schranke** des Wärmetransports (Nu = 1). Beispiel Wasser, Schichthöhe 50 mm, ΔT = 10 K: Ra = g β ΔT L³/(ν α) = 9,80665 · 2,07·10⁻⁴ · 10 · 1,25·10⁻⁴ / (1,003·10⁻⁶ · 1,432·10⁻⁷) ≈ 1,8·10⁷ – weit über der Stabilitätsgrenze 1708; von unten beheiztes Wasser mischt real um eine Größenordnung schneller, als reine Leitung ergibt. Aufheiz- und Abkühlzeiten des Inhalts sind dann zu lang, die Schichtung zu stark.
- Keine freie Oberfläche: Über der Füllung liegt eine starre, haftende Grenze (statt einer freien Oberfläche; kritische Rayleigh-Zahl starr-starr 1708 gegenüber starr-frei ≈ 1101), keine Verdunstung, kein Sieden, kein Schwappen.
- Zwei strömende Fluide in **getrennten, geschlossenen** Kammern (Wasser im geschlossenen Behälter, Luft außen) wären ohne Grenzflächenmodell möglich: ν, gβ und C_f je zusammenhängendem Fluidgebiet; die Projektion bleibt unverändert, weil getrennte Gebiete nicht koppeln. Das verlangt Eigenschaftsfelder in `flow.wgsl`/`convection.wgsl` und ist ein eigener Folge-Task, nicht Teil von Task_31.

## 6. Testorakel

Stoffwerte der Bibliothek (`docs/materials.md`): Messing CuZn37 `brass-cuzn37` k = 120 W/(m·K), ρ = 8440 kg/m³, c_p = 377 J/(kg·K) → ρc_p = 3 181 880 J/(m³K). Wasser `water` k = 0,59801, ρ = 998,21, c_p = 4184,1 → ρc_p = 4 176 610,5 J/(m³K).

### 6.1 Geometrie (Unit, analytisch)

| Fall | Sollwerte (m²) | Toleranz analytische Funktionen |
|---|---|---|
| Rechteck 100 × 60 mm, t_l = t_r = t_t = 3 mm, t_b = 5 mm, level 0,75 | Hohlraum 94 × 52 mm; A_Füll = 3,666·10⁻³; A_leer = 1,222·10⁻³; A_Wand = 1,112·10⁻³; Summe 6,0·10⁻³ | rel. 10⁻¹² |
| dasselbe, offen | Hohlraum 94 × 55 mm; A_Füll = 3,8775·10⁻³; Kerbe frei 1,2925·10⁻³; A_Wand = 8,30·10⁻⁴ | rel. 10⁻¹² |
| Kreis r_a = 50 mm, t = 5 mm (r_i = 45 mm) | A_Hohl = 6,361725·10⁻³; A_Wand = 1,492257·10⁻³; A_Füll(level 0,25) = 1,243724·10⁻³ (19,5501 %); level 0,5 = 3,180863·10⁻³; level 0,8 = 5,455952·10⁻³ (85,7622 %) | rel. 10⁻¹² |
| Ellipsenabschnitt a = 50 mm, b = 30 mm, h = 15 mm | A = 9,212773·10⁻⁴ | rel. 10⁻¹² |
| Ellipse a = 60 mm, b = 40 mm, t = 4 mm | L = 0,31730879 m; A = 7,539822·10⁻³; A_i = 6,320853·10⁻³; A_Wand = 1,218970·10⁻³; ρ_min = 26,67 mm (zum Vergleich Innenellipse (56, 36): A_Wand = 1,206372·10⁻³, −1,03 %) | Polygonfläche nach Streckung rel. 10⁻¹²; jeder Polygonpunkt hat Abstand t zur Außenellipse auf ± 1 % von t |
| Summe der Teile = Außenfläche; gedreht um 0°, 30°, 90°, 137° | Flächen unverändert | rel. 10⁻¹² |

Gerasterte Flächen (Summe der Anteile je Teil): Rechteck achsparallel und zellbündig 10⁻¹²; sonst die Task_06-Schranken (≥ 10 Zellen: < 0,5 %, gemessen dort 4,2·10⁻⁴). Fugenlosigkeit: Summe aller Anteile je Zelle = 1 auf 10⁻¹², Anteil Hintergrund innerhalb der Außenkontur eines geschlossenen Behälters < 10⁻¹².

### 6.2 Kreisring-Leitung (stationär)

Lösung der Leitung im Kreisring (Lehrbuch): `T(r) = T₁ + (T₂ − T₁) ln(r/r₁)/ln(r₂/r₁)`, Wärmestrom je Meter Tiefe `Q' = 2π k (T₁ − T₂)/ln(r₂/r₁)`.

**Orakel A (scharf, empfohlen als Hauptorakel):** dickwandiges Messingrohr, r_a = 50 mm, t = 25 mm (r_i = 25 mm), Wasserfüllung mit Rolle **Wärmequelle** P = 10 000 W/m; außen ein Körper fester Temperatur aus Messing (Rechteck über das ganze Gebiet, unter dem Behälter, 293,15 K). Stationär fließt genau P durch jeden Kreis im Ring, also unabhängig von beiden Rändern

```
T(r_a) − T(r_b) = P ln(r_b/r_a) / (2π k) = 10 000 · ln(1,5) / (2π · 120) = 5,37765 K     (r_a = 30 mm, r_b = 45 mm)
```

Gemessen mit Thermometern auf vier Strahlen (0°, 90°, 45°, 137°), Mittel und Einzelwerte. Toleranz: 1 % bei 200 × 200 Zellen auf 120 × 120 mm (0,6 mm, Wand 42 Zellen) im f64-Referenzlöser (stationär, Task_11); die Abweichung muss beim Halbieren der Zellweite sinken (Konvergenztest, Ordnung ≥ 1). Die 1 % sind eine Vorgabe aus der Laminat-Regel an gekrümmten Grenzen; beim Start mit dem Referenzlöser belegen und den erreichten Wert festhalten.

**Orakel B (wie im Task-Text, mit Einschränkung):** Füllung feste Temperatur T₁ = 353,15 K, außen fest T₂ = 293,15 K: `Q' = 2π · 120 · 60/ln(2) = 65 266 W/m` (r_i = 25, r_a = 50 mm); für die dünne Wand r_i = 45 mm: 429 373 W/m. **Mit Wasser als fester Füllung ist dieses Orakel nicht scharf:** Dirichlet-Zellen halten T im Zellmittelpunkt, bis zur Wand liegt eine halbe Zelle Wasser (k = 0,598). Bei 0,6 mm Zellweite ist das ein Widerstand von ≈ 3·10⁻⁴/0,598 = 5·10⁻⁴ m²K/W gegenüber 25·10⁻³/120 = 2,1·10⁻⁴ m²K/W der Wand – der Fluss wäre um ein Mehrfaches zu klein und sinkt mit der Auflösung nur linear. Das ist kein Fehler des Behälters, sondern die Eigenschaft „feste Temperatur im Zellmittelpunkt“ (Task_04). Orakel B deshalb mit einer festen Füllung aus **Messing** (gleiches k wie die Wand; Treppenrand, Toleranz 2 % bei 200²) oder gar nicht; die Aussage „Wasser fester Temperatur heizt die Wand“ gehört als Hinweis in die Kurzanleitung.

### 6.3 Konzentrierte Kapazität (instationär)

Robin-Ränder gibt es nur am Gebietsrand → der Behälter **ist** das Gebiet: Rechteck 40 × 40 mm, Messingwand t = 2 mm ringsum (geschlossen), Wasser level 1, alle vier Seiten Robin h = 1 W/(m²K), T∞ = 293,15 K, Anfang 353,15 K, keine Strömung.

```
C' = ρc_p,Messing · A_Wand + ρc_p,Wasser · A_Füll = 3 181 880 · 3,04·10⁻⁴ + 4 176 610,5 · 1,296·10⁻³
   = 967,29 + 5412,89 = 6380,18 J/(m·K)
τ  = C' / (h · U) = 6380,18 / (1 · 0,16) = 39 876 s          (U = Umfang 0,16 m)
T̄(t) − T∞ = (T₀ − T∞) · exp(−t/τ)
```

Biot-Zahl Bi = h (A_Füll/U_innen)/k_Wasser = 1 · 0,009/0,598 = 0,015. Der langsamste Eigenwert des diskreten Problems (eigene Nachrechnung, 80 × 80 Zellen, zellweise Stoffwerte) liefert τ = 40 149 s, also **+0,68 %** gegenüber der konzentrierten Lösung; bei h = 5: +3,5 % (Bi = 0,075), h = 10: +7,1 %. Test: mittlere Temperatur (Bereichsmittel über das Gebiet) bei t = τ/2, τ, 2τ gegen die Exponentialfunktion, Toleranz **1,5 % von (T₀ − T∞)**; die Abweichung muss das Vorzeichen „langsamer als konzentriert“ haben. Exakter, statischer Teil: gespeicherte Anfangsenergie `E₀ = C' · (T₀ − T_ref)` aus den Rasterfeldern rel. 10⁻¹² (gerade, zellbündige Kanten); Variante level 0,5 mit Luft als Leerraum prüft `C' = Σ ρc_p A` über drei Teile.

### 6.4 Rasterung und Strömung

- Vollfüllung, leerer Hohlraum, offenes Rechteck: Felder **bitgleich** zu den Einzelformen aus „Auflösen“ (CPU f64 und GPU je für sich; inkrementell = vollständig).
- Teilfüllung Rechteck (Beschnitt) gegen Einzelrechtecke: je Feld rel. ≤ 10⁻¹² der Feldskala (f64).
- Offener Behälter, Oberkante zellbündig und um eine halbe Zelle versetzt, 0° und 30°: offene Flächenanteile in der Öffnung = 1, Wandanteil in der Kerbe = 0.
- Geschlossener Behälter mit Fluidfüllung: kein offener Flächenanteil ≥ `MIN_OPEN_FRACTION` zwischen Hohlraum und Umgebung, solange die Wand ≥ 1 Zelle dick ist; `anchorClosedPockets` verankert genau ein zusätzliches Gebiet.
- Regel 5.3 (falls beschlossen): Szene Luft + Wasserfüllung + `flow` → Wasserzellen `fluid` = 0; ohne `flow` Felder bitgleich wie vorher.

## 7. Risiken

1. **Eingriff in den Rasterkern** (Beschnitt, `SHAPE_STRIDE`): GPU und f64 müssen denselben Ablauf behalten; Datensätze ohne Beschnitt bitgleich wie heute. Rückfallebene ohne Kerneingriff: Variante 2 in 3.4.
2. **Konturversatz ist in Task_23 nicht eingeplant** (3.6): möglicher Mehraufwand und neue Abhängigkeit in Task_31.
3. **Fluidregel** (5.3) ändert das Verhalten von Szenen mit Strömung und zwei Fluiden (kein Galeriebeispiel betroffen) und fügt `flow.fluid` hinzu – braucht die Zustimmung des Nutzers; ohne sie darf eine fremde Fluidfüllung in Strömungsszenen nicht angeboten werden (Prüfhinweis statt falscher Physik).
4. **Viele Geometrie-Nutzer:** Wer `doc.shapes` statt `expandShapes(doc)` liest, sieht nur die Außenkontur (Strahlung würde den Behälter als Vollkörper sehen). Gegenmittel: ein Test je Nutzer, der einen Behälter gegen die aufgelösten Einzelformen vergleicht.
5. **Ellipsen-Polygon** (3.5): bis 512 Ecken je Behälter verlangsamen die CPU-Rasterung (Referenz, CPU-Modus) beim Ziehen; messen und mit den Werten aus Task_07/09 vergleichen.
6. **Feste Temperatur der Füllung** (6.2) überrascht bei schlecht leitender Füllung; Hinweis in Inspector/Kurzanleitung.
7. **Strahlung durch Wasser** (4.3): bewusst dokumentierte Grenze.
8. **Design:** Werkzeug, Griffe und Inspector-Abschnitte sind nicht entworfen; Abnahme durch den Nutzer vor dem UI-Code (Roadmap-Regel 6).

## 8. Umsetzung (Task_31, 2026-12-03)

- **Rasterkern unverändert (Rückfallebene, Risiko 1):** kein Beschnitt im Kern, kein neues `SHAPE_STRIDE`. Behälter werden vor der Rasterung in gestapelte Formen zerlegt (`src/core/scene/container.ts`): Wand = Außenkontur, Leerraum, Füllung. Teilfüllungen nicht-rechteckiger Hohlräume sind Polygone bzw. Pfade aus derselben Kontur (Sutherland–Hodgman für konvexe Polygone, Clipper2-Schnitt für Pfade); Rechteckfüllungen bleiben Rechtecke. „Auflösen“ liefert genau diese Teile → Rasterung bitgleich (Test für sieben Fälle, CPU und GPU).
- **Ellipse (3.5):** flächentreues Polygon der inneren Parallelkurve, N = clamp(⌈2π·√((a²/b − t)/(0,02 t))⌉, 64, 512), auf A − tL + πt² skaliert (10⁻¹²); Pfeilhöhe ≤ ¼ % von t (1 % ergab bei Teilfüllung eines Kreises 6,5·10⁻⁴ Flächenfehler). Voller Kreis/Ellipse ohne Teilfüllung: der Hohlraum bleibt eine Ellipse nur beim Kreis (exakte Parallelkurve), sonst Polygon.
- **Polygon/Pfad:** `offsetContours(shape, −t)` aus Task_23, verschwindender Hohlraum → Prüffehler.
- **Offene Behälter:** nur Rechtecke; Wand = U-Polygon (8 Ecken), Füllung = Rechteck bis zur Wandmitte *unter* der Wand (fugenlos).
- **Fluidregel 5.3 übernommen** (Nutzerentscheid: Empfehlungen übernehmen): fremde Fluide ruhen nur bei `flow`; `flow.fluid` wählt das strömende Fluid. Ohne `flow` bitgleich (Test).
- **Erreichte Werte:** Orakel A (Kreisring, Quelle in der Wasserfüllung, f64 stationär): Mittel über vier Strahlen −1,6 / −0,45 / −0,31 % bei 100² / 200² / 400²; einzelne Strahlen −7,7…+4,6 / −2,8…+2,0 / −1,5…+0,9 %. Die Streuung je Strahl kommt vom Treppenrand des festen Außenkörpers (vierzählige Störung, Ordnung ≈ 1) und gilt für jede Form, nicht nur Behälter. Testgrenzen deshalb: Mittel 1 %, je Strahl 3,5 % bei 200², beide Fehler sinken um ≥ 1,5 beim Halbieren. Orakel B (konzentrierte Kapazität, 80², Rückwärts-Euler Δt = τ/200): T̄ − T∞ = 36,560 / 22,277 / 8,272 K gegen 36,392 / 22,073 / 8,120 K bei τ/2, τ, 2τ (Abweichung 0,28 / 0,34 / 0,25 % von ΔT₀, langsamer als konzentriert wie erwartet); C′ aus den Feldern 10⁻¹².
- **Strahlung (4.3):** Wasser bleibt durchsichtig (dokumentierte Grenze); die Strahlung sieht die Teile über `expandScene`.
- **Gefunden, nicht behoben (betrifft alle Polygone):** Liegt eine Polygonkante exakt auf einer Zellfläche, lösen GPU (f32) und f64 den Gleichstand der offenen Flächenanteile verschieden auf (Abweichung bis 1). Für Behälter zellbündiger Rechtecke (Einrasten!) möglich; physikalisch ohne Belang für die Leitung, für die Strömung eine Fläche am Wandrand. Test platziert die Kanten deshalb neben die Zellflächen.

## Quellen

Die Links wurden für diese Aufarbeitung aus dem Gedächtnis angegeben und **nicht erneut abgerufen**; beim Start von Task_31 öffnen und Fundstellen bestätigen. Alle hier verwendeten Formeln sind zusätzlich hergeleitet oder numerisch nachgerechnet (Abschnitt 6).

- Aufarbeitungen im Repository: Task_06 (Restpolygon, Laminat, Eckfehler, Quellennormierung), Task_13 (ein Fluid je Szene, Druckoperator), Task_14 (Kopplung, C_f, β-Werte, Taschen), Task_16 (Konturen als Strahlungsflächen).
- Parallelkurve (Definition, Regularitätsbedingung über den Krümmungsradius, Länge und Fläche von Parallelkurven): [Wikipedia, „Parallel curve“](https://en.wikipedia.org/wiki/Parallel_curve); Parallelkurven der Ellipse (Parameterform, Grad 8): [MathWorld, „Ellipse Parallel Curves“](https://mathworld.wolfram.com/EllipseParallelCurves.html).
- Steiner-Formel (Fläche des Parallelbereichs konvexer Gebiete, A ± tL + πt²): [Wikipedia, „Steiner formula“ / „Mixed volume“](https://en.wikipedia.org/wiki/Mixed_volume); hier für den inneren Parallelbereich über die Stützfunktion nachgerechnet (Kreis: π(r − t)²).
- Kreisabschnitt: [Wikipedia, „Circular segment“](https://en.wikipedia.org/wiki/Circular_segment), Fläche über die Segmenthöhe.
- Ellipsenumfang über das vollständige elliptische Integral 2. Art: [Wikipedia, „Ellipse“, Abschnitt „Circumference“](https://en.wikipedia.org/wiki/Ellipse#Circumference).
- Leitung in der Zylinderschale, Q' = 2πkΔT/ln(r₂/r₁): [Wikipedia, „Thermal conduction“, Abschnitt „Cylindrical shells“](https://en.wikipedia.org/wiki/Thermal_conduction#Cylindrical_shells); Lehrbuch: Incropera et al., *Fundamentals of Heat and Mass Transfer*, Kap. 3.3.
- Konzentrierte Kapazität und Biot-Zahl (Gültigkeit Bi < 0,1): [Wikipedia, „Lumped-element model“, „Thermal systems“](https://en.wikipedia.org/wiki/Lumped-element_model#Thermal_systems), [„Biot number“](https://en.wikipedia.org/wiki/Biot_number); Incropera, Kap. 5.1–5.3.
- Rayleigh-Bénard, kritische Rayleigh-Zahlen 1707,76 (starr-starr) und ≈ 1100,65 (starr-frei): [Wikipedia, „Rayleigh–Bénard convection“](https://en.wikipedia.org/wiki/Rayleigh%E2%80%93B%C3%A9nard_convection).
- Emissionsgrad von Wasser ≈ 0,96: [Wikipedia, „Emissivity“](https://en.wikipedia.org/wiki/Emissivity).
- Polygon-Versatz: Clipper2, [Übersicht](https://www.angusj.com/clipper2/Docs/Overview.htm) und [Quelltext](https://github.com/AngusJ/Clipper2) (Boost Software License; `InflatePaths`, Bogentoleranz) – Lizenz und JS/TS-Portierung beim Start prüfen.
- Eigene Herleitungen: Stapelprinzip und Unterlage (3.1, 3.3), Beschnitt als `max` zweier Abstandsfelder (3.4), Ellipsenabschnitt durch Streckung (3.4), Dickenfehler der Innenellipse 2√(ab)/(a + b) (3.5), flächentreues Parallelkurven-Polygon (3.5), Flächenformel des versetzten konvexen Polygons (3.6), Befund zur Fluidkopplung (5.1), Halbzellen-Befund zum Flussorakel (6.2), Eigenwert-Nachrechnung (6.3).
