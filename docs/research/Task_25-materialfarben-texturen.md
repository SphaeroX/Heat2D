# Task_25 – Materialfarben und Texturen für Körper (Aufarbeitung)

> Wann lesen: bevor du die Materialdarstellung auf dem Feld baust oder änderst (Darstellungsart, Muster, Farbvergabe, Formatfelder `color`/`texture`).
>
> Stand: 2026-12-03, Vorab-Research im Auftrag des Nutzers. **Nur Planung** – es wurde kein Anwendungscode geschrieben und nichts im Browser gemessen. Zahlen mit dem Vermerk „gerechnet“ stammen aus einem Wegwerf-Skript (OKLab/WCAG-Formeln auf die Farbwerte aus `docs/design.md` und `materials.json`); Leistungswerte sind Budgets, keine Messungen. Beim Start von Task_25 auf Aktualität prüfen (insbesondere nach Task_23: neue Geometriearten).

## 1. Befund im Code (Ausgangslage)

- **Zwei Canvas, kein gemeinsamer Shader.** Das Feld wird in **Gittergröße** gezeichnet und per CSS skaliert (`src/render/field-renderer.ts`, `field.wgsl`: nächster Nachbar, LUT). Alles in Bildschirmauflösung liegt auf dem zweiten Canvas `.ed-overlay-gl` (Viewport × dpr, vormultipliziertes Alpha, `src/render/overlay.ts`), darüber das SVG `.ed-overlay` mit den Konturen (`FieldView.svelte`, `outline(s)`). Eine Materialebene im Feld-Shader wäre also grob wie das Gitter (256² auf 1440 px ≈ 5 px Stufen) – feine Muster sind dort nicht möglich.
- **Rasterung kennt keine Materialzuordnung.** `src/sim/raster/fields.ts` liefert je Zelle 13 gemischte Größen (ρc_p, k je Halbzelle, Anteile fest/Quelle/Festkörper …), aber **keine Form- oder Material-ID**. Die analytische Geometrie liegt dagegen fertig vor (`compileShapes` in `src/sim/raster/shapes.ts`, Abstandsfelder `sdf.ts`/`raster.wgsl`, Punktlisten in `FieldView.outline`).
- **Kennfarben der Bibliothek taugen nicht fürs Feld.** `color` ist heute eine Helligkeitsrampe je Kategorie (Metalle graubraun, Kunststoffe violett, Elektronik grün …). Gerechnet: kleinster Abstand ΔE_OK = 0,0155 (Blei/Zink), innerhalb der 18 Metalle 0,0155, Kunststoffe 0,025 – das liegt unter bzw. an der Wahrnehmungsschwelle (JND ≈ 0,02). Kupfer `#6B6157` und Aluminium `#70665C` sind praktisch gleich und nicht „materialnah“.
- **Farbänderung würde heute den Löser zurücksetzen.** `physicsUnchanged` (`src/core/scene/sensors.ts`) nimmt nur die Wurzelfelder `name`, `sensors`, `depth` aus; jede Änderung in `materials` führt zu Neu-Rasterung und Bilanz-Reset (GPU `SimRuntime`, CPU `CpuEngine`).
- **Strenge Prüfung.** `material()` in `src/core/scene/validate.ts` lehnt unbekannte Felder ab; `matchLibrary` und `same()` (`assign.ts`) vergleichen nur Stoffwerte – Darstellungsfelder berühren sie nicht.
- **Export ohne Overlays.** PNG (`src/ui/field-image.ts`, OffscreenCanvas 2D), Video (`src/ui/video.ts`, `drawImage` des Feld-Canvas) und `view.image` zeigen nur das Feld in Gittergröße (Entscheidung Task_20).
- **Ansicht.** `ViewSettings` (`heat2d.view`) hat `field: "temperature" | "speed" | "vorticity"` und Schalter; die Kommando-API hat **kein** Ansichtskommando außer `view.image`. Taste `M` ist frei (`src/ui/editor/shortcuts.ts`). Die Statusleiste zeigt bereits die Temperatur unter dem Zeiger (`pointerT`), `hitShape` (`src/ui/editor/shape-ops.ts`) liefert die oberste Form an einem Punkt.

## 2. Literatur: Material und Temperatur gemeinsam zeigen

| Aussage | Quelle | Folgerung für Heat2D |
|---|---|---|
| Zwei Größen in **einer** Farbe (bivariate Farbschemata) werden ungenau abgelesen; Farbe für die eine und Textur für die andere Größe ist lesbarer. | Ware 2009, „Quantitative Texton Sequences for Legible Bivariate Maps“, IEEE TVCG 15(6), DOI 10.1109/TVCG.2009.175 – <https://scholars.unh.edu/ccom/482> | Temperatur bleibt allein in der Farbskala; Material geht in den **Textur-Kanal**. Keine Mischung von Materialfarbe und Temperaturfarbe in derselben Fläche. |
| Textur (Dichte, Regelmäßigkeit, Größe) und Farbe lassen sich kombinieren, wenn sie getrennt gewählt werden; Experimente zur gegenseitigen Störung. | Healey & Enns 1999, „Large Datasets at a Glance: Combining Textures and Colors in Scientific Visualization“, IEEE TVCG 5(2), DOI 10.1109/2945.773807 – <https://healey.csc.ncsu.edu/publications/15833.pdf> | Muster je Kategorie über **Form/Regelmäßigkeit** unterscheiden (Linien, Wellen, Fugen, Punkte), nicht über Farbe. |
| Feine Strukturen (hohe Ortsfrequenz) trägt das Auge über **Helligkeit**, nicht über Farbton; Farbskalen brauchen monotone Helligkeit. | Kovesi 2015, „Good Colour Maps: How to Design Them“, <https://arxiv.org/abs/1509.03700>; Rogowitz & Treinish 1998, „Data visualization: the end of the rainbow“, IEEE Spectrum 35(12), DOI 10.1109/6.736450 (Volltext hier nicht eingesehen – beim Start prüfen) | Dünne Musterlinien müssen ein **Helligkeitsmuster** sein (weiß/schwarz), sonst sind sie unsichtbar. Sie stören zugleich genau den Kanal, der bei Inferno die Temperatur trägt → Muster **dünn und spärlich** halten, damit die meisten Pixel die exakte Skalenfarbe zeigen. |
| Wissenschaftliche Farbskalen: gleichmäßig, geordnet, für Farbfehlsichtige lesbar; keine Verfälschung durch Zusatzfarben. | Crameri, Shephard & Heron 2020, „The misuse of colour in science communication“, Nature Communications 11, <https://www.nature.com/articles/s41467-020-19160-7> | Eine farbige Tönung der Körper (Alpha-Mischung) macht die Legende in Körpern ungültig → abgelehnt (Variante B). |
| Natürliche Texturen als eigener Darstellungskanal neben Farbe. | Interrante 2000, „Harnessing Natural Textures for Multivariate Visualization“, IEEE CG&A 20(6) (Link nicht geprüft – beim Start nachtragen) | Materialnahe Muster (Maserung, Mauerwerk) sind als Kategoriekanal üblich. |
| Schnittflächen werden in technischen Zeichnungen je Werkstoff **schraffiert** (achromatisch). | DIN 1356-1:2024-04 (Bauzeichnungen, Abschnitt „Schraffuren und Farben“), DIN ISO 128-50 (Flächen in Schnitten; laut DIN-Seite zurückgezogen) – Normtexte kostenpflichtig, **nicht eingesehen**; Übersicht <https://www.din.de/en/getting-involved/standards-committees/natg/publications/wdc-beuth:din21:46948186> | Heat2D zeigt 2D-Schnitte – Schraffur je Werkstoff ist die fachübliche, zur Grundregel 2 passende Form. Die Muster werden **selbst gestaltet** (an die Konvention angelehnt, keine Normgrafik übernommen). |
| Information nicht allein über Farbe; grafische Objekte, die zum Verständnis nötig sind, ≥ 3:1 Kontrast. | WCAG 2.1, SC 1.4.1 <https://www.w3.org/WAI/WCAG21/Understanding/use-of-color.html>, SC 1.4.11 <https://www.w3.org/WAI/WCAG21/Understanding/non-text-contrast.html> | Material nie nur über Farbe: Muster + Name (Zeiger/Statusleiste, Inspector, Legende der Ansicht „Material“). Das dezente Muster über dem Temperaturfeld ist Zusatzinformation (unter 3:1 zulässig, weil der Name immer verfügbar ist); in der Ansicht „Material“ gilt 3:1 für Muster gegen Fläche und Fläche gegen Nachbarfläche (über die Kontur weiß/schwarz erfüllt). |

**Gerechnete Sichtbarkeit von Musterlinien über Inferno** (WCAG-Kontrast der Linie gegen die Skalenfarbe darunter, Linie mit Deckkraft α):

| Skalenfarbe | weiß α 0,30 | schwarz α 0,30 | weiß α 0,45 | schwarz α 0,45 |
|---|---|---|---|---|
| `#000004` (kalt) | 2,47 | 1,00 | 4,42 | 1,00 |
| `#781C6D` | 2,12 | 1,38 | 3,10 | 1,60 |
| `#CF4446` | 1,59 | 1,72 | 2,03 | 2,27 |
| `#FB9B06` | 1,25 | 1,96 | 1,40 | 2,89 |
| `#FCFFA4` (heiß) | 1,01 | 2,10 | 1,02 | 3,33 |

Folgerung: Eine einfarbige Linie verschwindet an einem Ende der Skala. Nötig ist der **Doppelstrich** der vorhandenen Overlays (weißer Kern + schwarzer Halo); dann ist über die ganze Skala mindestens einer der beiden sichtbar (bei α 0,30: ≥ 1,7; bei α 0,45: ≥ 2,2). Damit Muster nicht mit Isothermen (Kern 0,85 / Halo 0,55) verwechselt werden, bleibt ihre Deckkraft höchstens halb so groß (≤ 0,42) und ihre Form regelmäßig.

## 3. Darstellungsvarianten (Vorlage für die Design-Abnahme)

Gemeinsame Bezeichnungen: „Mischung“ = Darstellung über dem Temperatur-/Geschwindigkeitsfeld; „Ansicht Material“ = eigenes Feld.

| | Variante | Beschreibung (Skizze in Worten) | Ablesbarkeit Temperatur | Material erkennbar | Grundregel 2/3 | Bewertung |
|---|---|---|---|---|---|---|
| A | **Schraffur achromatisch** | Im Körper ein dünnes, spärliches Muster je Textur (Doppelstrich weiß/schwarz, Deckkraft ≈ 0,3), sonst nichts. Kupferblock: feine kurze Striche längs; Ziegel: Fugenraster; Dämmung: Wellenlinien. | sehr gut: ≥ 75 % der Pixel im Körper zeigen die exakte Skalenfarbe | Kategorie über Muster; einzelnes Material nur über Namen | unverändert | sicherste Variante, aber **keine Farbe** auf dem Feld |
| B | Tönung | Körper mit Materialfarbe + Textur bei 25–35 % Deckkraft über dem Feld. | schlecht: jeder Pixel im Körper ist verfälscht, der Helligkeitsumfang der Skala schrumpft um den Deckkraftanteil, Farbton verschiebt sich; die Legende gilt in Körpern nicht mehr | gut | beide Regeln gebrochen (Farbfläche) | **abgelehnt** (Ware 2009, Crameri 2020) |
| C | **Farbsaum + Schraffur** | Wie A, zusätzlich ein innerer Saum in Materialfarbe entlang der Kontur (≈ 4 CSS-px, höchstens ¼ der kleineren Körperausdehnung, deckend), direkt innen an der weißen Kontur. Das Innere bleibt frei. | gut: Inneres wie A; Saum verdeckt einen schmalen Rand (dort liegt ohnehin die Kontur) | Farbe + Muster + Name | Regel 2 wird ergänzt (Materialfarbe als schmaler Saum erlaubt), Regel 3 bleibt (keine UI-Semantikfarben) | **Empfehlung für die Mischung** |
| D | **Ansicht „Material“** | Viertes Feld neben Temperatur/Geschwindigkeit/Wirbelstärke: Körper und Hintergrund deckend in Materialfarbe mit kräftigem Muster; Isothermen/Pfeile bleiben einschaltbar (Linien über Kategoriefarben wie auf geologischen Karten). Legende = Liste der Materialien der Szene (Farbe, Muster, Name). | Temperatur nur über Isothermen | sehr gut | Regel 2 wird ergänzt (in dieser Ansicht sind Flächen farbig) | **Empfehlung zusätzlich** (Aufbauen/Prüfen der Szene) |
| E | Bivariat (Farbton = Material, Helligkeit = Temperatur) | je Material eine eigene Farbrampe | schlecht: mehrere Legenden, Vergleich über Körpergrenzen unmöglich | gut | gebrochen | **abgelehnt** |

**Empfehlung:** C als Standard der Mischung (Schalter „Materialien“, an) **und** D als Ansicht; fällt die Abnahme gegen Farbe auf dem Temperaturfeld aus, ist A die Rückfallstufe (gleicher Code, Saum aus). Deckkräfte, Saumbreite und Musterperiode sind Gestaltungswerte und werden als benannte Konstanten/Tokens im Artefakt festgelegt (Startwerte: Muster Kern 0,35 / Halo 0,25; Saum 4 px deckend; Periode 16 CSS-px).

**Mustervorschlag (selbst gestaltet, prozedural, keine fremden Vorlagen):**

| Textur-ID | Muster | Standard für |
|---|---|---|
| `none` | keine Materialdarstellung (weder Saum noch Muster) | Fluide |
| `plain` | nur Farbe (Saum bzw. Fläche), kein Muster | Gipskarton; Rückfall für eigene Materialien |
| `brushed` | kurze, versetzte Striche längs der lokalen x-Achse („gebürstet“) | Metalle |
| `hatch` | 45°-Schraffur, weit | Elektronik (Si, GaAs, SiC, Diamant, FR-4, Lot, Paste) |
| `grain` | gewellte Parallellinien (Maserung) | Holz |
| `brick` | Läuferverband: Lagerfugen im Abstand P, Stoßfugen 2P, je Lage um P versetzt | Vollziegel |
| `stipple` | unregelmäßige Punkte zweier Größen (Körnung), kachelbar | Beton, Porenbeton, Putz, Naturstein, Sand, Keramik (Al₂O₃, AlN, ZrO₂) |
| `fiber` | Sinuswellen quer (Dämmstoff-Schlangenlinie) | Dämmung |
| `glass` | weit verteilte Gruppen aus drei kurzen 45°-Strichen | Gläser, Eis |
| `dots` | regelmäßiges Punktraster | Kunststoffe |

Zuordnung: Standard je Kategorie, einzelne Bibliotheksstoffe überschreiben (neues optionales Feld `texture` in `materials.json`, Bibliotheksversion bleibt 1). Achsparallele Muster (`brick`) können mit den vergrößerten Gitterzellen des Felds schweben (Moiré), wenn Periode ≈ Zellgröße – im Artefakt bei 128² und 1024² ansehen.

## 4. Technik: Wie kommt das Material in jedes Pixel?

### 4.1 Zuordnung je Pixel

| | Rasteranteile | Analytische Konturen (Empfehlung) |
|---|---|---|
| Daten | neues Rasterfeld „oberste Form“ je Zelle (`FIELD_COUNT` 13 → 14, CPU- und GPU-Rasterer, Readback) | Formliste des Dokuments, wie sie Konturen und Rasterer schon nutzen |
| Kanten | Gitterauflösung (Stufen, im CPU-Modus ≤ 256²), Mischzellen mehrdeutig | scharf in Bildschirmauflösung, deckungsgleich mit der SVG-Kontur |
| Risiko | Eingriff in Rasterformat und Löser-Puffer (8-Storage-Buffer-Grenze, bitgleiche Physik gefährdet) | keiner am Löser: reine Anzeige |
| Muster am Körper | braucht zusätzlich Form-Transformationen | lokale Koordinaten direkt vorhanden |

### 4.2 Zeichenweg: zwei Kandidaten

**R1 – eigene Ebene mit Canvas 2D (Empfehlung).** Ein drittes Canvas `.ed-material` (Viewport × dpr) zwischen Feld und `.ed-overlay-gl`. Eine Funktion zeichnet die Ebene für GPU-Modus, CPU-Modus **und** Export (PNG, Video, `view.image`):

```
drawMaterialLayer(ctx, { doc, view, mode: "blend" | "full", tokens })      // src/render/material-layer.ts
  leeren; bei "full": Gebiet in Farbe/Muster des Hintergrundmaterials füllen
  für jede Form in Zeichenreihenfolge (unten → oben):
    Pfad der Form (Punktliste wie die Kontur) in Gerätepixeln; ctx.clip(pfad)
    ctx.clearRect(Begrenzungsrechteck)          // oberste Form gewinnt, keine doppelte Deckkraft
    Textur "none" → fertig
    "full":  Fläche deckend in Materialfarbe; Muster in dunkler/heller Tinte (nach Helligkeit der Farbe)
    "blend": Muster als Doppelstrich (Halo, dann Kern); Saum = Kontur mit doppelter Saumbreite stricheln (Clip lässt die innere Hälfte)
```

- Muster als kleine **Kacheln** (Canvas je Textur, Periode in ganzen Gerätepixeln, mit Vektorbefehlen gezeichnet, Cache nach `(Textur, Kachelgröße, Modus)`), gefüllt über `createPattern` und `CanvasPattern.setTransform` (Drehung und Lage der Form, Restskalierung ≤ 4 %): <https://developer.mozilla.org/en-US/docs/Web/API/CanvasPattern/setTransform>. Gedrehte Kacheln werden bilinear abgetastet (1-px-Linien werden leicht weicher) – im Artefakt/Screenshot beurteilen; Ausweichweg für Linienmuster: Linien direkt als Vektoren im Clip zeichnen.
- **Bindung an den Körper:** Musterkoordinaten = lokale Koordinaten der Form (Ursprung Formposition, vor der Drehung) → Muster dreht und wandert mit dem Körper. **Zoom:** Periode in Weltmetern `P_k = P₀ · 2^k` mit `P₀ = max(Breite, Höhe)/64` und ganzzahligem `k` so, dass die Periode auf dem Bildschirm in [12, 24) CSS-px liegt. Innerhalb einer Stufe skaliert das Muster exakt mit dem Zoom; beim Stufenwechsel bleiben die Linien der gröberen Stufe an ihrem Ort (jede zweite entfällt bzw. kommt hinzu).
- **Neuzeichnen nur bei Änderung** (Dokument/Vorschau, Ansicht, Größe/dpr, Modus, Schalter) – während die Simulation läuft, kostet die Ebene nichts außer der Überlagerung im Browser-Compositor.
- Mischung über gewöhnliches Alpha (source-over) genügt: Abdunkeln = Schwarz mit Alpha, Aufhellen = Weiß mit Alpha, Saum = deckende Farbe. Das Feld-Canvas bleibt unberührt → „Schalter aus“ ist baulich pixelgleich zur heutigen Darstellung.
- Künftige Geometriearten (Task_23: Freiform, Splines, vereinigte Körper) brauchen nur „Form → Pfad“, kein neues Abstandsfeld im Shader.

**R2 – WGSL-Pass auf dem Overlay-Canvas (Alternative, ausgearbeitet für den Fall, dass R1 in der Messung oder Bildqualität nicht reicht).**

- Datenfluss: `compileShapes`-Datensätze als f32-Storage-Buffer (KIND, CX, CY, COS, SIN, P0, P1, V_OFF, V_CNT, Begrenzungsrechteck) + je Form `vec4` Farbe und Textur-ID; Polygonpunkte als zweiter Buffer; Uniform mit Welt→Bildschirm (Maßstab, Versatz, dpr), `P_k`, Modus, Deckkräften.
- Zeichnen: **ein instanziertes Rechteck je Form** (Begrenzungsrechteck, Zeichenreihenfolge) statt Vollbild-Schleife über alle Formen; Fragment-Shader wertet nur das Abstandsfeld *dieser* Form aus (Formeln wie `raster.wgsl`, per Text-Einfügen geteilt wie `face-flux.wgsl`), `discard` außerhalb, Blend „ersetzen“ (`one`/`zero`) → oberste Form gewinnt ohne Tiefenpuffer. Harte Kante ist zulässig, weil die SVG-Kontur (3 px Halo) darüber liegt. Danach Isothermen/Pfeile wie bisher (vormultipliziert, „über“).
- Muster analytisch aus lokalen Koordinaten `(u, v) = Rᵀ(p − c)`: Abstand zur nächsten Linie `d = |fract(v/P − ½) − ½| · P · Maßstab` in Pixeln, Deckung `clamp(½ + w/2 − d, 0, 1)` (Box-Filter über ein Pixel; Verfahren: Quilez, „Filtering procedurals“ <https://iquilezles.org/articles/filterableprocedurals/>, 2D-Abstandsfunktionen <https://iquilezles.org/articles/distfunctions2d/>). Da die Abbildung eine Ähnlichkeit ist (gleichmäßiger Maßstab + Drehung), ist die Pixelgröße bekannt – **keine Ableitungen** (`fwidth`) nötig, die WGSL-Falle „Derivate nur in gleichförmigem Kontrollfluss“ (Task_10) entfällt. Körnung über einen periodischen Ganzzahl-Hash (PCG; Jarzynski & Olano 2020, „Hash Functions for GPU Rendering“, JCGT 9(3), <https://www.jcgt.org/published/0009/03/02/>) mit Zellindex modulo Kachelzahl → kachelbar. Kachelbares Rauschen bei Bedarf: Gustavson & McEwan 2022, „Tiling Simplex Noise and Flow Noise“, JCGT 11(1), <https://jcgt.org/published/0011/01/02/> (MIT-Lizenz laut Veröffentlichung; nur verwenden, wenn die Lizenzdatei geprüft und in `THIRD_PARTY_LICENSES.md` aufgenommen ist – Empfehlung: nicht nötig, Hash-Punkte genügen).
- Kosten je Pixel (Schätzung): Rechteck/Ellipse ≈ 20 Rechenoperationen fürs Abstandsfeld + ≤ 40 fürs Muster, **kein** Texturzugriff, kein Buffer-Lesen außer dem Formdatensatz; Polygon O(Eckenzahl) je Pixel (bei Splines aus Task_23 mit Hunderten Punkten teuer → dann in eine Zwischentextur zeichnen und nur bei Änderung erneuern).
- Nachteil: Der CPU-Modus und die Exporte brauchen **trotzdem** den Canvas-2D-Weg → zwei Implementierungen, die gleich aussehen müssen, doppelte Tests und doppelte Design-Pflege. Deshalb R1.

### 4.3 Datenfluss (R1)

```
SceneDocument ──► materialAppearance(key, material)          src/core/materials/appearance.ts (ohne DOM)
   (preview ?? doc)      Farbe:  material.color ?? Bibliothek(matchLibrary).color ?? autoFallback(key)
                         Textur: material.texture ?? Bibliothek.texture ?? KATEGORIE_TEXTUR ?? (fluid ? "none" : "plain")
        │
        ├──► materialDrawList(doc, view, mode)               src/render/material-layer.ts (rein, in Node testbar)
        │        je Form: Punktliste (Welt), Farbe, Textur, Mustermatrix, Periode
        │
        └──► drawMaterialLayer(ctx, …)                        Canvas 2D: FieldView (.ed-material), PNG-/Video-Export
ViewSettings.materials (Schalter) + field === "material" ──► Visual.materialLayer: "off" | "blend" | "full"   (resolveVisual)
```

`FieldView.outline` und die Materialebene nutzen dieselbe Punktliste (neue Funktion `shapeOutline(shape)` in `src/core/scene/geometry.ts`) – Fläche und Kontur sind dadurch deckungsgleich.

## 5. Format und Bibliothekserkennung

- **Neue optionale Felder am Szenenmaterial:** `color?: string` (`#RRGGBB`, Hex-Ziffern groß oder klein; die Oberfläche schreibt Großbuchstaben) und `texture?: TextureId` (Liste aus Abschnitt 3). Fehler mit Pfad, z. B. `scene.materials.kupfer.color: muss #RRGGBB sein`.
- **Nur ausdrückliche Werte werden gespeichert.** Unveränderte Bibliotheksmaterialien bekommen Farbe und Textur beim Anzeigen aus der Bibliothek (Muster wie `materialEmissivity`). Folgen: alte Dateien und Galerie-Szenen zeigen sofort Farben, bleiben beim Speichern byteweise gleich, Links werden nicht länger; eine geteilte Szene sieht bei gleicher App-Version gleich aus.
- **Eigene Materialien:** beim Anlegen wird eine automatische Farbe gewählt und **gespeichert** (bleibt stabil, wenn später Materialien dazukommen). Für eigene Materialien alter Dateien ohne Farbe gilt ein stabiler Rückfall: Palettenfarbe nach dem Rang des Schlüssels unter den farblosen eigenen Materialien (alphabetisch).
- **`matchLibrary` bleibt unverändert** (vergleicht k, ρ, c_p, Phase, μ, β, ε – keine Darstellungsfelder); ebenso `same()` in `assign.ts`. Ein Bibliotheksmaterial mit geänderter Farbe bleibt Bibliotheksmaterial. Das ist per Test festzuschreiben, damit niemand die Felder später in den Vergleich aufnimmt.
- **Keine neue Formatversion** (Regel in `docs/scene-format.md`: Version steigt nur, wenn alte Dateien ungültig werden oder Bedeutungen sich ändern; Präzedenz: `depth`, `sensors`, `flow`, `radiation`, `sun`). Kehrseite: Eine ältere App-Version meldet bei einer Datei *mit* Farbe „unbekanntes Feld“ statt „bitte aktualisieren“ – betrifft nur bereits installierte Desktop-Stände; siehe offene Frage im Task.
- **`physicsUnchanged` erweitern:** Vergleich der Materialien ohne `color`/`texture` (und der Formen ohne eine etwaige Überschreibung), sonst setzt jede Farbänderung Löserzeit und Bilanz zurück.
- **Bibliotheksdatei:** `color` wird auf materialnahe, unterscheidbare Werte umgestellt (Datenänderung an 69 Einträgen, Vorschlag im Design-Schritt; bleibt „Datenwert, keine UI-Farbe“), neues optionales `texture`. `LIBRARY_VERSION` bleibt 1 (ein bestehender Test lehnt Version 2 ab, Task_13).

## 6. Automatische, unterscheidbare Farben

- **Farbraum:** OKLab (Ottosson 2020, <https://bottosson.github.io/posts/oklab/>); Abstand ΔE_OK = euklidisch in OKLab, JND ≈ 0,02 (CSS Color 4, <https://www.w3.org/TR/css-color-4/#color-difference-OK>).
- **Verfahren:** gierige Maximin-Auswahl (jede neue Farbe maximiert den kleinsten Abstand zu allen bisherigen; Glasbey et al. 2007, „Colour displays for categorical images“, <https://strathprints.strath.ac.uk/id/eprint/30312>), Abstand = Minimum aus Normalsicht und simulierter Protan-/Deuteranopie (Machado, Oliveira & Fernandes 2009, <https://www.inf.ufrgs.br/~oliveira/pubs_files/CVD_Simulation/CVD_Simulation.html>, Matrizen Schweregrad 1,0 auf linearem RGB – Werte beim Start gegen die Tabelle der Quelle prüfen). Vergleichbarer Ansatz mit Zugänglichkeitsgrenzen: Petroff 2021, <https://arxiv.org/abs/2107.02270>.
- **Ergebnis (gerechnet, Kandidaten OKLCH L ∈ {0,55; 0,65; 0,75; 0,85}, C ∈ {0,08; 0,12}, Farbton in 10°-Schritten, nur sRGB-darstellbar):**
  `#70B3F7`, `#767700`, `#E0D06E`, `#576CB7`, `#529F91`, `#5CE7DF`, `#4FC6A2`, `#C0AF4D`, `#638FD8`, `#2C807C`, `#949532`, `#B3DBAA`.
  Kleinster paarweiser Abstand: 6 Farben 0,155 (mit Fehlsichtigkeit 0,140), 8 Farben 0,101 (0,101), 12 Farben 0,078 (0,070). Die Auswahl meidet Rot/Grün-Paare von selbst. Die Palette wird als feste Liste im Code hinterlegt (das Verfahren steht im Test als Nachweis, nicht zur Laufzeit).
- **Vergabe:** `autoMaterialColor(belegteFarben)` → Palettenfarbe mit dem größten kleinsten Abstand zu den in der Szene aufgelösten Farben; bei Gleichstand die frühere; sind alle zwölf vergeben, von vorn.
- Grenze: Bei 69 Bibliotheksstoffen ist paarweise Unterscheidbarkeit allein über Farbe unmöglich; verlangt wird sie nur *innerhalb einer Kategorie* knapp über der Schwelle (ΔE_OK ≥ 0,03) – Kategorie und Stoff tragen Muster und Name.

## 7. Leistungsbudget (Budgets, zu messen)

| Größe | Budget | Messung |
|---|---|---|
| Schrittrate bei laufender Simulation, Materialien an vs. aus | ≥ 97 % (Ebene wird nicht neu gezeichnet) | wie `tests/e2e/visual.spec.ts` (`.ed[data-sps]`) |
| Neuzeichnen der Ebene (Galerie-Szene, 1440 × 900, dpr 1) | Median ≤ 4 ms, damit Ziehen/Zoomen im 16-ms-Bild bleibt | `performance.now()` um `drawMaterialLayer` |
| Szenenänderung beim Ziehen | bestehende Schwelle des `edit-latency`-Benchmarks bleibt | vorhandener Test |
| Kachel-Cache | ≤ 10 Texturen × 2 Modi × wenige Größen, je ≤ 96² Gerätepixel | – |
| R2 (falls gewählt) | Overlay-Kosten zusammen weiter ≤ 7 % Schrittrate bei 1024² | wie Task_10 |

## 8. Testorakel

1. **Bitgleiche Physik:** zwei Dokumente, die sich nur in `color`/`texture` unterscheiden → `compileShapes` (alle Float64-Felder), CPU-Rasterfelder und das Temperaturfeld nach 100 Schritten `RefHeatSolver` sind **byteweise gleich** (Vergleich der `ArrayBuffer`); `physicsUnchanged` = true; im `CpuEngine` läuft die simulierte Zeit über die Farbänderung weiter (kein Reset).
2. **Format:** Rundreise mit Feldern verlustfrei; alle Beispiel- und Galeriedateien laden und speichern byteweise unverändert; ungültige Werte (`"#12345"`, `"rot"`, unbekannte Textur) liefern den Pfad; Teilen-Link überträgt die Felder; `matchLibrary("copper", {…Kupfer, color: "#123456"})` liefert weiter den Eintrag.
3. **Farbmathematik gegen veröffentlichte Werte** (nicht gegen die eigene Ausgabe): sRGB Weiß → OKLab (1; 0; 0), Rot `#FF0000` → (0,62796; 0,22486; 0,12585), Grün `#00FF00` → (0,86644; −0,23389; 0,17950), Blau `#0000FF` → (0,45201; −0,03246; −0,31153), jeweils ± 1·10⁻⁴ (Ottosson bzw. CSS Color 4); WCAG-Kontrast Schwarz/Weiß = 21, `#767676` auf Weiß = 4,54 ± 0,01; Zeilensummen der Machado-Matrizen = 1 ± 2·10⁻⁶.
4. **Automatische Farben:** die ersten 8 Palettenfarben paarweise ΔE_OK ≥ 0,09 – auch unter simulierter Protan- und Deuteranopie (gerechnet 0,101); alle 12 ≥ 0,06 (gerechnet 0,070); Vergabe ist deterministisch und weicht belegten Farben aus.
5. **Musterlesbarkeit (aus Abschnitt 2 abgeleitet):** für alle vier Farbskalen und alle 256 LUT-Einträge ist mit den gewählten Deckkräften `max(Kontrast Kern, Kontrast Halo) ≥ 1,5`; Kern-Deckkraft ≤ 0,42 (halbe Isothermen-Deckkraft). Im Browser: je Textur haben in der Mischung ≥ 75 % der Pixel im Körperinneren (ohne Saum) Alpha 0.
6. **Pixelproben (Browser, OffscreenCanvas, `getImageData`):** Rechteck mit Farbe `#3366CC`, Textur `plain`, Ansicht „Material“ → Mittelpunkt exakt (0x33, 0x66, 0xCC, 255); Mischung → Mittelpunkt Alpha 0, Probe 2 px innerhalb der Kante = Saumfarbe; außerhalb des Körpers (Fluid, `none`) Alpha 0. Zwei überlappende Körper → Überlappung zeigt nur den oberen (Ansicht „Material“: exakt dessen Farbe; Mischung: keine doppelte Deckkraft). Körper um 90° gedreht → Musterproben liegen an den mitgedrehten Orten; Schwenken verschiebt das Muster exakt mit; Zoom × 2 lässt Linien der gröberen Stufe am Ort. Proben nur im Inneren (Kantenglättung ist plattformabhängig), Toleranz ± 2/255 bei teiltransparenten Proben.
7. **Schalter aus:** Materialebene vollständig transparent; Feld-Canvas vor/nach dem Umschalten pixelgleich (pausierte Simulation). CPU-Modus (`?backend=cpu`): dieselben Proben einmal als Rauchtest.
8. **Leistung und Export:** Budgets aus Abschnitt 7; PNG-Export enthält bei eingeschaltetem Schalter die Materialdarstellung (Probe im Körper), bei ausgeschaltetem ist er byteweise wie heute.

## 9. Risiken

- **Design:** Die Ergänzung der Grundregel 2 braucht die ausdrückliche Zustimmung des Nutzers (keine Delegation). Ohne sie bleibt nur Variante A + Ansicht „Material“ zu klären.
- **Bibliotheksfarben** sind heute ungeeignet (Abschnitt 1) – die Umstellung ist eine Datenänderung an 69 Einträgen und gehört in den Design-Schritt.
- **Verwechslung** von Mustern mit Isothermen/Stromlinien und **Moiré** mit dem Zellraster; im Artefakt und per Screenshot bei mehreren Zoomstufen und Gittern prüfen.
- **Löser-Reset bei Farbänderung**, falls `physicsUnchanged` nicht erweitert wird.
- **Canvas-2D-Qualität** gedrehter Kacheln und Kosten bei sehr vielen Formen sind nicht gemessen; Ausweichwege: Linien als Vektoren, R2.
- **Dünne Körper** (wenige Pixel): Saum würde die ganze Fläche füllen → Saumbreite ≤ ¼ der kleineren Ausdehnung, Muster entfällt unter einer Periode.
- **Ältere App-Stände** lehnen Dateien mit den neuen Feldern ab (strenge Prüfung).
- **Abhängigkeit Task_23:** neue Geometriearten müssen in `shapeOutline` vorkommen, sonst fehlt deren Materialfläche.
- **Farbwähler** gibt es im Design-System nicht – neue Komponente, zuerst im Artefakt.
- Nicht eingesehen: Normtexte DIN 1356-1/DIN ISO 128-50, Volltexte Rogowitz & Treinish und Interrante; die Folgerungen daraus sind als Konvention bzw. über Kovesi/Ware abgesichert.
