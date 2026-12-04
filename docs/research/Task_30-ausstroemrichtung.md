# Task_30 – Ausströmrichtung von Ventilator-Körpern – Aufarbeitung

> Wann lesen: bevor du die Rolle `fan` (`src/core/scene/types.ts`, `validate.ts`), `sceneFans` (`src/sim/flow-scene.ts`), `fanNodes` (`src/sim/gpu/convection.ts`), `addFanForce` (`src/sim/ref/convection.ts`), die Kantenwahl im Editor oder die Ausströmpfeile änderst. Strömungsschema: [`Task_13-stroemung-projektion.md`](Task_13-stroemung-projektion.md); Kopplung und bisheriges Ventilatormodell: [`Task_14-konvektion-kopplung.md`](Task_14-konvektion-kopplung.md), Abschnitt 2; Rasterung/Abstandsfelder: [`Task_06-szenenmodell-rasterung.md`](Task_06-szenenmodell-rasterung.md).
>
> **Nachgezogen bei der Umsetzung (Task_30, 2026-12-03):** Alle [prüfen]-Stellen gegen den Code nach Task_23/27 abgeglichen, Ergebnis jeweils als „Umgesetzt:“ vermerkt. Abschnitt 0 (`sceneFans`/`fanNodes`/`FanSpec`) stimmte noch; `FanSpec` bekam `direction?` und `region?` (`ellipse` bzw. `rings` – Polygone und Pfade gleich als Ringe relativ zur Rahmenmitte, Gerade-Ungerade-Regel, Löcher damit ausgenommen). Kanal-Testfall im f64-Löser nur 4 statt 16 Zellen breit (c hängt nicht von der Breite ab; sonst > 60 s Laufzeit).

> Stand: 2026-12-03, **vorab** erstellt (vor dem Start von Task_30, vom Nutzer beauftragt). Task_23 (Freiform/Spline) und Task_27 (Drehen/Sperren) waren zu diesem Zeitpunkt noch offen – beim Start von Task_30 die mit **[prüfen]** markierten Stellen gegen den dann aktuellen Code abgleichen.
>
> Kennzeichnung: **[Q]** aus Quelle, **[H]** eigene Herleitung, **[N]** numerisch nachgerechnet (f64-Referenzlöser dieses Repos, Wegwerf-Skript außerhalb des Repos, Werte unten).

## 0. Ausgangspunkt (übernommen, nicht wiederholt)

- Ventilator = Formrolle `{ kind: "fan", speed: U }`. `sceneFans` macht daraus je Form ein **Rechteck** `FanSpec { x, y, width, length, angle, speed }` (Ellipse/Polygon: umschreibendes Rechteck der lokalen Hülle), `angle = transform.rotation` ist zugleich Lage des Rechtecks **und** Blasrichtung.
- `fanNodes(grid, fans)` → je u- und v-Knoten Gewicht `w` (Anteil von 4×4 Abtastpunkten der Knotenzelle im Rechteck) und Ziel (`uTarget = U cos angle`, `vTarget = U sin angle`); bei Überlappung gewinnt das größere Gewicht.
- Kraft je freiem Knoten `f = w κ (U_soll − u)`, `κ = 1/(2Δt)` (`addFanForce`, WGSL-Kernel `force`), konstant über den Schritt in beiden Heun-Stufen, danach Projektion (`stepFlow`). Der GPU-Pfad bekommt nur den fertigen Knotenpuffer (`GpuConvection.setFans`) – **der Shader kennt weder Form noch Richtung**.
- Einzige mitgelieferte Szene mit Ventilator: `src/core/scene/examples/kuehlkoerper-ventilator.json` (Rechteck, Drehung 0).

## 1. Wie CFD-Werkzeuge Ventilatoren modellieren

| Ansatz | Prinzip | Beispiele | Eingabe des Nutzers | Eignung für Heat2D |
|---|---|---|---|---|
| **A Sprungfläche** | unendlich dünne Fläche, Drucksprung Δp(v_n) (Kennlinie), Richtung = Flächennormale | Fluent „Fan“ **[Q1]**, OpenFOAM `fan`/`fanPressureJump` auf `cyclic`-Paar **[Q2]** | Kennlinie Δp(V̇) | Braucht eine innere Randfläche im Gitter. Auf dem kartesischen MAC-Gitter nur für achsparallele Flächen sauber; schräge Flächen würden Treppen. Nutzer hat keine Kennlinie. Richtung wäre auf die Flächennormale festgelegt. |
| **B Volumenkraft (Aktuatorscheibe)** | fester Impulsquellterm `f = Δp/(ρ L) · d` in einer Zellmenge | OpenFOAM `actuationDiskSource` (wirkt ausdrücklich auf Zellvolumen statt Flächen) **[Q3]**, Aktuatorlinie/-scheibe für Rotoren **[Q8]** | Schub bzw. Δp | Einfach und Δt-unabhängig; die Geschwindigkeit ergibt sich aus dem Strömungswiderstand der Szene. Ändert die Bedeutung von `speed` in vorhandenen Szenen. Kandidat für einen späteren Task „Ventilatorkennlinie“. |
| **C Geregelte Kraft auf einen Mittelwert** | Kraft wird je Schritt so nachgestellt, dass das Volumenmittel der Geschwindigkeit den Sollwert trifft | OpenFOAM `meanVelocityForce` **[Q4]** | mittlere Geschwindigkeit | Trifft den Volumenstrom exakt, ist aber eine globale Zwangsbedingung (Reduktion über das Gebiet je Schritt, auf der GPU ein zusätzlicher Readback oder Reduktionspass). |
| **D Weiche Geschwindigkeitsvorgabe (Penalisierung / Rückkopplungskraft)** | `f = (χ/η)(U_soll − u)` in einer Maske χ | Brinkman-/Volumen-Penalisierung **[Q5]**, Feedback Forcing **[Q6]**; Grenzfall `η = Δt`: Direct Forcing **[Q7]**; Teilzellen-Gewichtung der Kraft mit dem Volumenanteil **[Q7][Q9]** | Zielgeschwindigkeit | **Vorhandenes Modell.** Keine inneren Ränder, beliebige Maske und Richtung, Divergenzfreiheit bleibt Sache der Projektion. |

Einordnung des vorhandenen Modells **[H]**: Mit `κ = 1/(2Δt)` ist es eine Penalisierung mit `η = 2Δt` bzw. ein halb unterrelaxiertes Direct Forcing: Direct Forcing setzt `f = (U_soll − u*)/Δt` und erzwingt den Wert in einem Schritt **[Q7]**, hier wird je Schritt die halbe Differenz nachgezogen. Das Gewicht `w` ∈ [0, 1] ist die Volumenanteil-Gewichtung, die Fadlun et al. als eine von drei Randbehandlungen untersuchen **[Q7]** und Kajishima et al. als `u = (1 − α) u_f + α u_p` verwenden **[Q9]**. Die bekannte Schwäche der Rückkopplungskraft – steife Gleichungen bei großen Verstärkungen **[Q6]** – tritt nicht auf, weil `κΔt = ½` fest ist (Abschnitt 4.2).

### Modellentscheidung

**Die weiche Vorgabe (D) bleibt; geändert werden nur Zielvektor und Maske.** Begründung:

1. Die Richtungswahl ist in D ein reiner Datenwechsel: `U_soll = U·(cos ψ, sin ψ)` mit beliebigem ψ. In A wäre die Richtung an eine Gitterfläche gebunden.
2. Die Maske darf jede Form haben (Volumenanteil je Knoten); Divergenzfreiheit und Stabilität hängen nicht von ihr ab (Abschnitt 4).
3. Kein Shader-, Puffer- oder Löserumbau: `fanNodes` ist die einzige Stelle, die Form und Richtung kennt.
4. Alte Szenen mit Rechteck-Ventilator bleiben bitgleich (Abschnitt 4.1).
5. B und C wären physikalisch reizvoll (Kennlinie bzw. exakter Volumenstrom), ändern aber die Bedeutung von `speed` und gehören nicht zu diesem Task (im Task unter „Gehört nicht dazu“ ergänzen bzw. als Folge-Task anregen).

Bekannte Eigenschaft des Modells, die durch die Richtungswahl sichtbarer wird (Abschnitt 5.1, **[H][N]**): Der Ventilator wirkt wie eine **lineare Kennlinie** `Δp(c) = ρ κ L_f (U − c)` mit Leerlaufgeschwindigkeit U und Stillstandsdruck `ρ L_f U/(2Δt)`; `L_f` ist die Ausdehnung des Wirkgebiets **in Blasrichtung**. Der Stillstandsdruck hängt also von Δt und von `L_f` ab. Bei nicht quadratischen Körpern ändert die Wahl einer anderen Kante `L_f` und damit (leicht) den Volumenstrom.

## 2. Datenmodell

### 2.1 Formatfeld

```ts
/** Austrittsrichtung eines Ventilators (Task_30). */
export type FanOutlet =
  /** Kante der Kontur; Richtung = nach außen zeigende Normale dieser Kante */
  | { edge: number }
  /** Richtung im lokalen System der Form, rad gegen die lokale +x-Achse (dreht mit der Form) */
  | { angle: number };

| { kind: "fan"; speed: number; outlet?: FanOutlet }
```

Blasrichtung im Gebiet: `ψ = transform.rotation + α`, α = lokaler Austrittswinkel:

| `outlet` | α |
|---|---|
| fehlt | 0 (bisheriges Verhalten, lokale +x-Achse) |
| `{ edge: i }` | Winkel der äußeren Normale der Kante i (Abschnitt 3) |
| `{ angle: φ }` | φ |

Kantennummerierung:

- **Rechteck:** 0 = +x (rechts), 1 = +y (oben), 2 = −x (links), 3 = −y (unten), jeweils im lokalen System; α = i·π/2. Kante 0 ist damit gleichbedeutend mit „fehlt“.
- **Polygon:** Kante i läuft von `points[i]` nach `points[(i + 1) mod n]`.
- **Ellipse:** keine Kanten → nur `angle` zulässig.
- **Pfad aus Task_23 [prüfen]:** Kante i = Segment i der Kontur. Für gerade Segmente wie Polygon. Für gekrümmte Segmente Empfehlung: `edge` nicht zulassen, ein Klick speichert wie bei der Ellipse `{ angle }` aus der Normale am Klickpunkt. *Umgesetzt:* Segmente werden über alle Konturen fortlaufend gezählt; gekrümmte Segmente lehnt die Prüfung ab („Kante i ist gekrümmt – angle verwenden“), ein Klick darauf speichert `{ angle }` (Normale am Klickpunkt, Einrasten auf die Achsen).

Prüfung (`validate.ts`, Fehlermeldung mit Pfad wie üblich):

- `outlet` ist ein Objekt mit **genau einem** der Felder `edge`, `angle`.
- `edge`: ganze Zahl, `0 ≤ edge < Kantenzahl` (Rechteck 4, Polygon n); bei Ellipse Fehler „Ellipsen haben keine Kanten, `angle` verwenden“. Die Prüfung braucht die Geometrie der Form → in `shape(…)` nach dem Dekodieren von Geometrie und Rolle, nicht in `role(…)` allein.
- `angle`: endliche Zahl (rad). Die Oberfläche schreibt normalisiert auf (−π, π].
- `speed` bleibt „endlich“; **negativ = Ansaugen** an der gewählten Seite (schon heute gültig).

### 2.2 Rückwärtskompatibilität

- **Kein Versionssprung.** Das Feld ist optional und ändert keine alte Bedeutung (Regel in `docs/scene-format.md`, „Versionierung und Migration“; Präzedenz: `depth`, `mu`, `beta`, `emissivity`). Keine Migration.
- Alte Dateien, Teilen-Links und Galerieszenen laden unverändert. `serializeScene` schreibt `outlet` nur, wenn es gesetzt ist → Rundreise alter Dateien bytegleich.
- Wie bei allen früheren optionalen Feldern lehnt eine **ältere** App-Version (strenge Prüfung, unbekanntes Feld) Dateien mit `outlet` ab. Betrifft z. B. eine noch nicht aktualisierte PWA; hinnehmbar und dokumentieren.
- **Verhaltensänderung trotz gleicher Datei:** Ellipsen- und Polygon-Ventilatoren wirken nach Abschnitt 4.1 auf ihrer echten Fläche statt auf dem umschreibenden Rechteck (Ellipse: π/4 ≈ 78,5 % der bisherigen Fläche). Keine mitgelieferte Szene ist betroffen. Offene Frage im Task (Akzeptanzkriterium „alte Szenen verhalten sich unverändert“ gilt dann nur für Rechtecke).

### 2.3 Kante bleibt gültig, wenn sich die Geometrie ändert

`edge` zeigt auf einen Index. Kommandos, die die Geometrie ändern (`updateShape` mit `geometry`, künftig Knoten einfügen/löschen und Vereinigen aus Task_23), können ihn ungültig machen. Regel **[H]**: Ist `edge` für die neue Geometrie außerhalb des Bereichs oder wechselt die Geometrieart, wird `outlet` in `applyCommand` durch `{ angle: α_alt }` ersetzt (α_alt = lokaler Normalenwinkel der Kante in der alten Geometrie). So bleibt die physikalische Richtung erhalten und die strenge Prüfung des Ergebnisdokuments schlägt nicht fehl. Skalieren eines Rechtecks/Polygons ändert die Kantenzahl nicht; bei nicht gleichförmiger Skalierung eines Polygons dreht die Normale der Kante mit – das ist gewollt (Kante bleibt Kante).

Drehen (`transform.rotation`) ändert `outlet` nie; ψ dreht mit. Sperren aus Task_27 **[prüfen]**: Die Richtungswahl ändert weder Größe, Lage noch Drehung und bleibt bei gesperrter Form möglich (Empfehlung; Entscheidung im Task). *Umgesetzt:* so entschieden, auch bei „alles gesperrt“. Spiegeln (Task_27, `flipShape`) spiegelt die Richtung mit: `{ angle: α }` → `{ angle: −α }`, Rechteckkante 1 ↔ 3; Polygon-/Pfadkanten behalten ihren Index.

## 3. Kantenwahl und Normalen

### 3.1 Äußere Normale einer Polygonkante **[H]**

Kante `e = P_{i+1} − P_i`, vorzeichenbehaftete Fläche `A = polygonSignedArea(points)` (positiv gegen den Uhrzeigersinn, `src/core/scene/geometry.ts`):

```
n_i = sgn(A) · (e_y, −e_x) / |e|        α_i = atan2(n_i,y, n_i,x)
```

Für ein einfaches Polygon ist die rechte Normale einer Kante bei Umlauf gegen den Uhrzeigersinn die äußere; `sgn(A)` hebt den Umlaufsinn auf. `|e| > 0` und `A ≠ 0` garantiert `isSimplePolygon`. Im Gebiet: `n_welt = R(rotation) · n_i`; das Modell kennt keine Spiegelung (kein negatives Skalieren im `Transform`), also kein weiterer Vorzeichenfall.

Unabhängige Probe für Tests (auch für konkave Polygone): Kantenmitte `M`, kleines ε (z. B. 10⁻⁶ · Hülldiagonale): `M + ε n` liegt außerhalb, `M − ε n` innerhalb (`containsPoint`).

Löcher und mehrteilige Körper aus Task_23 **[prüfen]**: „nach außen“ heißt „vom Material weg“. Bei einer Lochkontur zeigt das in das Loch hinein. Statt Vorzeichenregeln je Kontur die Probe oben als Definition verwenden (ein Punktetest je Kante, nur beim Setzen bzw. Auswerten). *Umgesetzt:* Polygone über `sgn(A)`, Pfade über die Probe (Kantenmitte + ε·n außerhalb nach Gerade-Ungerade-Regel aller Konturen).

### 3.2 Ellipse: Normale am Klickpunkt **[H]**

Eine Ellipse hat keine Kanten. Empfehlung: Klick setzt `{ angle }` = Winkel der Normale am Klickpunkt. Für einen lokalen Punkt (u, v) nahe dem Rand, Halbachsen a = width/2, b = height/2:

```
n ∝ (u / a², v / b²)        α = atan2(v / b², u / a²)
```

Das ist der Gradient der Ellipsengleichung, exakt auf dem Rand und dieselbe Näherung erster Ordnung wie `ellipseSdf` (`src/sim/raster/sdf.ts`). Kreis: radial. Zahlenbeispiel für Tests: a = 2, b = 1, Randpunkt t = 45° → (u, v) = (√2, √2/2) → α = atan2(√2/2, √2/4) = atan(2) = 63,434 948 8°. (Die radiale Richtung wäre 26,565°; der Unterschied ist der Grund, die Normale zu nehmen: die Luft soll senkrecht zur Oberfläche austreten.)

Einrasten: auf die Hauptachsen (0°, 90°, 180°, 270° lokal) innerhalb von ±5°; mit Umschalt auf 15°-Schritte (wie `ROTATE_STEP` im Controller). Klick genau im Mittelpunkt (u = v = 0): keine Änderung.

### 3.3 Nächste Kante zum Zeiger **[H]**

Eingabe: Zeiger in Bildschirm-px, ausgewählte Ventilator-Form. Reine Funktion im Kern (ohne DOM), z. B. `nearestEdge(shape, pWelt, tolWelt)`:

1. Zeiger in lokale Koordinaten (`worldToLocal`).
2. Je Kante Abstand Punkt–Strecke `d_i` (wie `distToSegment` in `shape-ops.ts`) und Fußpunkt.
3. Kandidat = Kante mit kleinstem `d_i`. An Ecken (zwei Kanten gleich nah, Unterschied < 10⁻⁹ · Kantenlänge) gewinnt die Kante mit dem größeren `n_i · (p − Ecke)` (Voronoi-Zuordnung außerhalb der Ecke).
4. Treffer, wenn `d_min · Maßstab ≤ EDGE_PX` (Vorschlag wie die Griffe: Maus 6, Stift 8, Touch 22 px; Wert im Design festlegen). Im ausdrücklichen Modus „Austrittsfläche wählen“ zählt zusätzlich jeder Klick **innerhalb** der Form: nächste Kante ohne Toleranz (große Trefferfläche für Touch).

Rechteck: dieselbe Routine auf den vier Kanten der lokalen Hülle in der Nummerierung aus 2.1.

### 3.4 Lage der Pfeile (Vorschlag für das Design, keine Physik)

- `{ edge }` bzw. Rechteck ohne `outlet`: n = clamp(round(Kantenlänge_px / 28), 1, 7) Pfeile gleichmäßig auf der Kante, Länge fest in Bildschirm-px (nicht mit Zoom oder Geschwindigkeit skaliert), Richtung `sgn(speed) · n`.
- `{ angle }` und Ellipse: Stützpunkte auf der Geraden durch die Mitte senkrecht zu d, je Stützpunkt Strahl in Richtung d bis zum Austritt aus der Form; dort beginnt der Pfeil. Bei konvexen Formen liegen die Pfeile auf der Austrittssilhouette.
- Achromatisch (`.ol-halo`/`.ol-ink`/`.ol-arrow` gibt es schon für den Wärmestromsensor in `FieldView.svelte`).

## 4. Physik-Änderung

### 4.1 Zielvektor und Wirkgebiet

`FanSpec` wird **abwärtskompatibel erweitert** (die vorhandenen Felder und ihre Bedeutung bleiben, der bestehende GPU-Test `tests/browser/sim/gpu/convection.test.ts` ruft `fanNodes` mit einem alten Literal auf und darf nicht geändert werden):

```ts
export interface FanSpec {
  x: number; y: number;      // Mittelpunkt des Rahmenrechtecks (wie bisher)
  width: number;             // Ausdehnung quer zur Rahmenachse
  length: number;            // Ausdehnung entlang der Rahmenachse
  angle: number;             // Rahmenachse gegen +x (= Drehung der Form)
  speed: number;
  /** Blasrichtung im Gebiet, rad gegen +x; fehlt: `angle` (bisheriges Verhalten) */
  direction?: number;
  /** tatsächliche Form im Rahmen (Koordinaten l entlang, w quer zur Rahmenachse, Ursprung Rahmenmitte); fehlt: Rechteck */
  region?: { kind: "ellipse" } | { kind: "polygon"; points: readonly (readonly [number, number])[] };
}
```

`fanNodes`:

- Ziel: `ux = speed · cos(direction ?? angle)`, `uy = speed · sin(direction ?? angle)`.
- Gewicht: unverändert Anteil der 4×4 Abtastpunkte der Knotenzelle, die **in der Form** liegen. Rechteck: bisheriger Test `|l| ≤ length/2 ∧ |w| ≤ width/2`; Ellipse: `(2l/length)² + (2w/width)² ≤ 1`; Polygon: Gerade-ungerade-Test in (l, w) (wie `containsPoint`).
- Suchfenster (`r = Hülldiagonale/2 + max(Δx, Δy)`), „größeres Gewicht gewinnt“ bei mehreren Ventilatoren und das Überspringen nicht freier Knoten in `addFanForce` bleiben.

`sceneFans` füllt `direction = rotation + α` nur, wenn `outlet` gesetzt ist, und `region` nur für Ellipse/Polygon. Damit läuft ein Rechteck ohne `outlet` durch **dieselben Rechenoperationen** wie heute → **bitgleiche Knotengewichte und Ziele**.

Warum Punktabtastung und nicht die exakten Halbebenen-Anteile der Rasterung (`shapeSdf` + `halfPlaneCoverage`)? Die exakten Anteile wären für gerade Kanten genauer und beim Verschieben stetig, ändern aber die Gewichte vorhandener Rechteck-Ventilatoren in beliebiger Lage (1/16-Stufen → stetige Werte) und damit das Verhalten alter Szenen. Die Maske ist außerdem keine Bilanzgröße: der Flächenfehler der Abtastung (unten 3·10⁻⁴) liegt weit unter dem Modellfehler der weichen Vorgabe. Der Umstieg auf exakte Anteile ist eine offene Frage im Task (Empfehlung: nicht in Task_30).

Nicht umgesetzt wird ein eigenes Rasterfeld „Ventilatoranteil“ (`FIELD_COUNT` 13 → 14, GPU-Rasterkernel, inkrementelle Rasterung): großer Eingriff ohne physikalischen Gewinn. Folge, wie heute: Der Ventilator wirkt auf seiner **geometrischen** Fläche, auch wo eine andere Fluidform darüber liegt; Festkörper darüber sperren über die Knotenart (nicht freie Knoten bekommen keine Kraft).

Gemessen **[N]** (Ellipse, Halbachsen 8 × 4 Zellen, um 30° gedreht, 48² Zellen): Σ w · ΔxΔy = 1,00500·10⁻² m² für u- und v-Knoten, analytisch πab = 1,00531·10⁻² m² (−3,1·10⁻⁴); das umschreibende Rechteck hätte 1,28·10⁻² m² (+27 %).

### 4.2 Stabilität **[H]**

Die Kraft geht als konstanter Zusatz über den Schritt ein (`stepFlow`, Option `force`). Für einen Knoten ohne andere Terme:

```
u* = uⁿ + Δt · w κ (U_soll − uⁿ) = (1 − w/2) uⁿ + (w/2) U_soll,      κ Δt = ½
```

Der Verstärkungsfaktor `1 − w/2` liegt für w ∈ [0, 1] in [½, 1], unabhängig von Δt, Richtung, Betrag und Form der Maske. Die Vorgabe ist damit eine konvexe Kombination aus altem Wert und Ziel: unbedingt stabil, kein Überschwingen, **keine neue Zeitschrittgrenze**. Die bestehenden Grenzen (CFL, viskos, 0,8·Δt_pos, Beschleunigungskriterium des Auftriebs) bleiben. Ein Beschleunigungskriterium wie beim Auftrieb (Task_17) ist nicht nötig: Der Zuwachs je Schritt ist durch |U_soll − u|/2 beschränkt, egal wie groß Δt ist; der folgende Schritt bekommt sein Δt aus der CFL-Reduktion des neuen Feldes.

Beide Komponenten werden vorgegeben: Bei Blasrichtung +y ist `uTarget = 0` mit vollem Gewicht, der Ventilator dämpft also Querströmung in seinem Gebiet (Gleichrichter). Das ist das bisherige Verhalten (bisher `vTarget = 0`) und bleibt so, damit die Lösung unter Drehung der Szene mitdreht (Abschnitt 5.2).

### 4.3 Divergenzfreiheit **[H][N]**

Die Kraft wirkt nur auf u*; danach folgt die Projektion mit Flächenanteilen (Task_13, Abschnitt 3.3). Sie entfernt den nicht divergenzfreien Anteil jedes Kraftfelds, gleich welcher Maske und Richtung; ein maskiertes, schräg gerichtetes Feld erzeugt lediglich ein anderes Druckfeld. Die Projektion ist orthogonal im θ-gewichteten Skalarprodukt und kann die kinetische Energie nicht erhöhen (Task_13). Massenerhaltung ist deshalb **unabhängig von dieser Änderung**; gemessen: max |∇·u| = 5·10⁻¹⁹ … 1·10⁻¹⁸ 1/s in allen Fällen aus Abschnitt 5 (f64, PCG-Toleranz 10⁻¹²).

### 4.4 Was sich im Code **nicht** ändert

`addFanForce`, `stepCoupled`, `convection.wgsl` (Kernel `force`), `GpuConvection.setFans`, Puffergrößen, Zeitschrittsteuerung. `changedRegion` (`src/sim/raster/region.ts`) nimmt die Rolle in die Signatur der Form auf: Eine geänderte Austrittsrichtung löst eine (unnötige, billige) Neu-Rasterung des Formbereichs aus; die Knotengewichte setzt `SimRuntime` bei jeder Szenenübernahme neu (`this.conv.setFans(fanNodes(…, sceneFans(doc)))`) **[prüfen: per Test absichern, dass eine reine `outlet`-Änderung dort ankommt]**.

## 5. Testorakel

Alle Zahlen: ρ = 1,2 kg/m³, μ = 1,8·10⁻⁵ Pa·s, Δx = Δy = 0,01 m, isotherm (kein Auftrieb), Start aus der Ruhe, festes Δt. f64 = `stepFlow` + `addFanForce` + `fanNodes`.

### 5.1 Analytische Kanalströmung (Ventilator über den ganzen Querschnitt) **[H][N]**

Kanal mit Gleitwänden, **beide Enden Auslass** (p = 0; bei Rückströmung Gesamtdruckbedingung `p_b = −½ρu_n²`, Task_13, Abschnitt 3.6). Ventilator: Rechteck über die ganze Kanalhöhe, Länge `L_f` in Strömungsrichtung, Vorgabe U längs des Kanals. Die Lösung ist eindimensional und gleichförmig, `u ≡ c`:

- Stationäre Impulsbilanz längs des Kanals: Druckanstieg im Ventilator `ρ κ L_f (U − c)` = Eintrittsverlust `½ρc²` (am Ansaugende strömt Umgebungsluft aus der Ruhe ein, am Austritt p = 0):

```
κ L_f (U − c) = ½ c²      ⇒      c = sgn(U) · ( √((κL_f)² + 2 κL_f |U|) − κL_f ),      κ = 1/(2Δt)
```

- Erster Schritt aus der Ruhe (Projektion mittelt über die Kanallänge L): `u¹ = U · L_f/(2L)`.

| Fall | Gitter | Δt (s) | L_f (m) | U (m/s) | c analytisch (m/s) | f64 nach 3000–4000 Schritten, rel. Abw. |
|---|---|---|---|---|---|---|
| K1 | 64 × 16 | 0,01 | 0,10 | 0,3 | 0,291 502 622 129 181 | −1,0·10⁻¹⁵ |
| K2 | 64 × 16 | 0,005 | 0,20 | 0,3 | 0,297 783 130 184 438 | +2,2·10⁻¹⁵ |
| K3 | 64 × 16 | 0,01 | 0,10 | −0,3 | −0,291 502 622 129 181 | −1,0·10⁻¹⁵ |
| K4 | 64 × 16 | 0,01 | 0,05 | 0,5 | 0,458 039 891 549 808 | −1,1·10⁻¹⁶ |

K1 außerdem: u¹ = 0,3 · 0,1/(2 · 0,64) = 0,023 437 5 m/s (gemessen 0,023 438); Feld gleichförmig (max − min = 6·10⁻¹⁶), |v|max = 8·10⁻¹⁷.

Ventilator in K1–K4: Mittelpunkt (0,32; 0,08) m; als Szenenform ein Rechteck `length × 0,16 m` (ganze Kanalhöhe). Die u-Knoten bei x = 0,27 und 0,37 m sind halb überdeckt (w = ½), die neun dazwischen voll → Σ w Δx = L_f.

**Test für Task_30:** derselbe Kanal **hochkant** (16 × 64, Gleitwände West/Ost, Auslässe Süd/Nord), Ventilator-Rechteck `0,16 × L_f` (Drehung 0) mit `outlet: { edge: 1 }` („oben“): v ≡ c mit denselben Zahlen; mit `{ edge: 3 }` v ≡ −c; mit `{ angle: π/2 }` identisch zu `{ edge: 1 }`. Toleranzen: f64 |v/c − 1| ≤ 10⁻⁹ nach 3000 Schritten (Reserve gegenüber 10⁻¹⁵ für die PCG-Toleranz 10⁻¹²); GPU ≤ 10⁻⁴ (f32, wie der bestehende GPU↔f64-Vergleich; `setTimeControl({ dtFixed })`, Drucklöser wie im bestehenden Ventilator-Test). Der Fall prüft Richtung, Vorzeichen, Betrag und das Zusammenspiel mit der Projektion gegen eine geschlossene Formel, nicht gegen die eigene Ausgabe.

Die Formel zeigt zugleich die Δt- und `L_f`-Abhängigkeit des Modells (K1 → K2: 0,2915 → 0,2978 m/s).

### 5.2 Gedrehter Referenzfall: Transpositions-Symmetrie **[H][N]**

Das Schema auf dem MAC-Gitter ist unter Vertauschen von x und y invariant (Gitter, MUSCL, Projektion, Abtastung der Maske). Für eine Szene S und ihre transponierte Szene Sᵀ (nx ↔ ny, Ränder West↔Süd und Ost↔Nord, Formen an der Diagonale gespiegelt, Blasrichtung ψ → π/2 − ψ) gilt nach jedem Schritt `u_S(i, j) = v_Sᵀ(j, i)` und `v_S(i, j) = u_Sᵀ(j, i)`.

| Fall | Aufbau | gemessen (max. Abweichung) | Toleranz Test |
|---|---|---|---|
| T1 | Haftwand-Kasten 48 × 32, Rechteck-Ventilator Mitte (0,20; 0,15), 0,03 m in Blasrichtung × 0,04 m quer, U = 0,3, ψ = 0; Sᵀ: Kasten 32 × 48, Mitte (0,15; 0,20), ψ = 90°; 300 Schritte, Δt = 0,01 | 2,2·10⁻¹⁶ m/s bei \|u\|max = 0,391 m/s | 10⁻¹² · U (f64); GPU gegen f64 je Szene ≤ 10⁻⁴ · U_max |
| T2 | Kanal K1 gegen den hochkanten Kanal | 3,9·10⁻¹⁶ m/s | 10⁻¹² · U |
| T3 | Haftwand-Kasten 40², Ventilator Mitte (0,20; 0,20), 0,05 × 0,06 m, ψ = 45°: `u(i, j) = v(j, i)` im selben Feld | 2,2·10⁻¹⁶ m/s | 10⁻¹² · U |

Im Task_30-Test wird Sᵀ **über die neue Schnittstelle** gebaut: dieselbe Rechteckform ungedreht mit vertauschten Seiten und `outlet: { edge: 1 }` (statt Drehung 90°). Zusätzlich: Form um 90° gedreht mit `{ edge: 3 }` bläst wie ungedreht ohne `outlet` (ψ = 90° − 90° = 0) – Knotengewichte und Ziele stimmen überein (Formkanten auf Zellgrenzen, kein Abtastpunkt liegt auf einer Kante; Toleranz 10⁻¹⁵ auf die Ziele wegen cos/sin).

Wird die Symmetrie verletzt, ist das ein Befund in der Implementierung (z. B. Richtungsabhängigkeit in `fanNodes`), kein Grund, die Toleranz zu lockern.

### 5.3 Massenerhaltung **[N]**

- max |∇·u| nach der Projektion ≤ 10⁻¹² 1/s (f64) in allen Fällen aus 5.1, 5.2 und 5.4; gemessen ≤ 1,2·10⁻¹⁸.
- Geschlossener Kasten: Netto-Volumenstrom durch jede volle Schnittlinie = 0; gemessen −6,5·10⁻¹⁹ m²/s (T3, Linie i = 13); Toleranz 10⁻¹⁴ m²/s.
- Kanal K1 und hochkant: Volumenstrom durch jeden Querschnitt = c · H; Toleranz 10⁻¹² relativ.
- GPU: Divergenzmaß und Toleranzen wie in Task_13 (je Modus), **gleich groß mit und ohne `outlet`** bei sonst gleicher Szene.

### 5.4 Echte Form und schräge Richtung **[N]**

Haftwand-Kasten 48², Ellipse Mitte (0,24; 0,24), Halbachsen 0,08 × 0,04 m, Drehung 30°, U = 0,3, Δt = 0,01, 1500 Schritte, Maske = Ellipse:

| Blasrichtung ψ | \|u\|max (m/s) | max \|∇·u\| (1/s) |
|---|---|---|
| 30° (lokale +x) | 0,338 | 5,6·10⁻¹⁹ |
| 120° (lokale +y) | 0,315 | 5,6·10⁻¹⁹ |
| 57,3° (1 rad) | 0,349 | 5,6·10⁻¹⁹ |

Test: Feld endlich, |u|max < 1,5 · U (Schranke aus 4.2: die Vorgabe selbst überschreitet U nicht; Überhöhung nur durch Einschnürung der Rückströmung), Divergenz wie 5.3. Flächenorakel der Maske: Σ w ΔxΔy gegen die analytische Fläche (`shapeArea`): Rechteck auf Zellgrenzen exakt (10⁻¹²), Ellipse oben −3,1·10⁻⁴ (Toleranz 1 %), Dreieck/Polygon Toleranz 1 %; das umschreibende Rechteck läge 27 % daneben, der Test unterscheidet also beide Modelle.

### 5.5 Geometrie-Orakel (analytisch)

- Rechteck: α(edge) = 0, 90°, 180°, 270°; um θ gedreht ψ = θ + α (10⁻¹²).
- Polygon gegen und im Uhrzeigersinn (gleiche Punkte, umgekehrte Reihenfolge; die Kantenindizes ändern sich, die Menge der äußeren Normalen nicht); konkaves L-Polygon: Normale der einspringenden Kanten zeigt in die Kerbe; Probe aus 3.1.
- Ellipse a = 2, b = 1, t = 45°: α = 63,434 948 8°; Kreis: radial.
- Ohne `outlet`: ψ = rotation.

## 6. Risiken und Grenzen

1. **Δt- und Längenabhängigkeit der Ventilatorstärke** (Abschnitt 1, 5.1): besteht schon heute; die Kantenwahl an länglichen Körpern ändert `L_f`. In `docs/user-guide.md` und im Hilfetext ehrlich benennen („Zielgeschwindigkeit im Körper, kein Volumenstromregler“). Abhilfe wäre Modell B/C – eigener Task.
2. **Ellipsen-/Polygon-Ventilatoren alter Dateien** werden schwächer (echte Fläche). Entscheidung des Nutzers nötig; keine mitgelieferte Szene betroffen.
3. **Kantenindex und Task_23** (Knotenbearbeitung, Vereinigen, gekrümmte Segmente, Löcher): Regel 2.3 und Probe 3.1; Details erst festlegbar, wenn das Pfadformat steht.
4. **Zwei Darstellungen derselben Physik:** negative Geschwindigkeit an Kante i = positive an der Gegenkante (Rechteck). Eine Bedienaktion „Umkehren“ sollte genau eine davon benutzen (Empfehlung im Task).
5. **Überdeckung:** Ventilator wirkt auf seiner geometrischen Fläche, nicht auf der sichtbaren (4.1).
6. **Ältere App-Versionen** lehnen Dateien mit `outlet` ab (2.2).
7. **Design-Abnahme** für Pfeile, Kantenhervorhebung und Auswahlmodus ist Voraussetzung für den UI-Teil (Roadmap/AGENTS.md, Abschnitt 6).
8. **Abtastung 4×4:** Gewichte in 1/16-Stufen; beim langsamen Verschieben ändert sich der Volumenstrom in kleinen Sprüngen (wie heute).

## Quellen

- **[Q1]** ANSYS Fluent User's Guide, „Fan Boundary Conditions“ (unendlich dünne Fläche, Drucksprung als Funktion der Normalgeschwindigkeit): <https://www.afs.enea.it/project/neptunius/docs/fluent/html/ug/node254.htm>; aktuelle Fassung: <https://ansyshelp.ansys.com/public/Views/Secured/corp/v242/en/flu_ug/flu_ug_bcs_sec_bound_cond.html>
- **[Q2]** OpenFOAM, Randbedingung `fan` (Sprung über ein `cyclic`-Patchpaar, Kennlinie Druckanstieg über Geschwindigkeit): <https://doc.openfoam.com/2606/tools/processing/boundary-conditions/rtm/derived/coupled/fan>; `fanPressureJump`: <https://cpp.openfoam.org/v12/classFoam_1_1fanPressureJumpFvPatchScalarField.html>
- **[Q3]** OpenFOAM, `actuationDiskSource` (Impulsquelle in einer Zellmenge): <https://doc.openfoam.com/2606/tools/processing/numerics/fvoptions/sources/rtm/actuationDisk>
- **[Q4]** OpenFOAM, `meanVelocityForce` (Kraft hält eine volumengemittelte Geschwindigkeit): <https://doc.openfoam.com/2606/tools/processing/numerics/fvoptions/sources/rtm/meanVelocityForce>
- **[Q5]** P. Angot, C.-H. Bruneau, P. Fabrie: A penalization method to take into account obstacles in incompressible viscous flows. Numerische Mathematik 81 (1999) 497–520. <https://doi.org/10.1007/s002110050401> (Volltext: <https://www.math.u-bordeaux.fr/~chabrune/publi/ABF-NM.pdf>)
- **[Q6]** D. Goldstein, R. Handler, L. Sirovich: Modeling a no-slip flow boundary with an external force field. J. Comput. Phys. 105 (1993) 354–366. <https://doi.org/10.1006/jcph.1993.1081>
- **[Q7]** E. A. Fadlun, R. Verzicco, P. Orlandi, J. Mohd-Yusof: Combined immersed-boundary finite-difference methods for three-dimensional complex flow simulations. J. Comput. Phys. 161 (2000) 35–60. <https://doi.org/10.1006/jcph.2000.6484>
- **[Q8]** J. N. Sørensen, W. Z. Shen: Numerical modeling of wind turbine wakes. J. Fluids Eng. 124 (2002) 393–399. <https://doi.org/10.1115/1.1471361>
- **[Q9]** T. Kajishima, S. Takiguchi, H. Hamasaki, Y. Miyake: Turbulence structure of particle-laden flow in a vertical plane channel due to vortex shedding. JSME Int. J. Ser. B 44 (2001) 526–535. <https://doi.org/10.1299/jsmeb.44.526>
- Überblick eingetauchte Ränder: R. Mittal, G. Iaccarino: Immersed boundary methods. Annu. Rev. Fluid Mech. 37 (2005) 239–261. <https://doi.org/10.1146/annurev.fluid.37.061903.175743>
- Rückströmung am offenen Rand (Gesamtdruckbedingung, in 5.1 benutzt): Aufarbeitung Task_13, Abschnitt 3.6 (Dong, Karniadakis & Chryssostomidis 2014).
- Eigene Herleitungen: Einordnung κ = 1/(2Δt) (1), Normalenregel und Probe (3.1), Ellipsennormale (3.2), Kantenzuordnung (3.3), Stabilität (4.2), Kanalformel (5.1), Transpositions-Symmetrie (5.2).

Hinweis zur Belegtiefe: [Q1]–[Q4] wurden am 2026-12-03 über die verlinkten Dokumentationsseiten geprüft. Von [Q5]–[Q9] wurden Titel, Fundstelle und Kernaussage geprüft, die DOI-Links von [Q6]–[Q9] sind aus der Fundstelle gebildet und nicht einzeln geöffnet. Keine Formel dieser Aufarbeitung stammt ungeprüft aus einer Quelle: Alle verwendeten Formeln sind hergeleitet und, wo angegeben, mit dem f64-Referenzlöser nachgerechnet.
