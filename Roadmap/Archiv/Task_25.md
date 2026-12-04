# Task_25: Materialfarben und Texturen für Körper

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_25.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Körper zeigen auf dem Feld, **aus welchem Material** sie bestehen: mit der Farbe des Materials und – besser noch – mit einer zum Material passenden **Textur** (z. B. Metall gebürstet, Holzmaserung, Ziegel, Dämmung, Glas). Die Darstellung ist **ausblendbar** (Standard: an) und vom Nutzer **veränderbar**: Farbe und Textur lassen sich je Material (und optional je Körper) selbst wählen. Das Temperaturfeld bleibt dabei lesbar – die Materialdarstellung darf die Ablesbarkeit von Temperatur, Isothermen und Pfeilen nicht zerstören.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_24 archiviert.
- **Relevantes Vorwissen:**
  - **Materialbibliothek (Task_08):** Jedes Bibliotheksmaterial hat bereits eine **Kennfarbe** `color` (`#RRGGBB`, geprüft in `src/core/materials/library.ts`, Daten `materials.json`), heute nur als `.swatch` in der Bibliotheksliste genutzt. Eigene Materialien haben keine Farbe (`.own-swatch`).
  - **Szenenmaterial (Task_06):** `Material` in `src/core/scene/types.ts` hat **keine** Farbe/Textur. Materialien liegen in der Datei, Bibliothekserkennung über `matchLibrary` (Schlüssel = ID, k/ρ/c_p/Phase unverändert) – Farbe/Textur dürfen diese Erkennung **nicht** brechen (reine Darstellungsattribute, physikalisch ohne Bedeutung). Formatänderung über `docs/scene-format.md`, „Versionierung und Migration“ (optionales Feld → ggf. ohne Versionssprung möglich; begründen).
  - **Design-Grundregeln (`docs/design.md`, oben):** (2) Overlays auf dem Feld sind **achromatisch** (weiße Kontur mit schwarzem Halo), (3) UI-Semantikfarben erscheinen nie als Fläche auf dem Feld. **Farbige Körperflächen widersprechen der heutigen Regel 2** – das ist eine bewusste Design-Änderung, die im Artefakt entworfen und vom Nutzer **ausdrücklich abgenommen** werden muss (keine Delegation für die Regeländerung selbst). Konturen: `.ed-overlay .ol-halo/.ol-ink`, feste Körper gestrichelt (`.ol-fixed`); Zeichnung in `FieldView.svelte` (`outline(s)`).
  - **Ansichtseinstellungen (Task_10):** `ViewSettings` (`src/ui/view-settings.ts`, Browser-Einstellung `heat2d.view`, nicht in der Szene) mit Schaltern für Isothermen/Pfeile/Tracer – der Schalter „Materialien“ gehört dorthin (Standard an), samt Anzeigeoptionen-Popover und Ansicht-Leiste.
  - **Rendering:** Temperaturfeld `src/render/field-renderer.ts` + `field.wgsl` (GPU) bzw. `field-2d.ts` (CPU-Modus, Canvas 2D); Overlays `src/render/overlay.ts`. Materialanteile je Zelle liegen aus der Rasterung vor (`src/sim/raster/`, Teilzellenanteile) – eine Materialebene kann daraus oder aus den analytischen Konturen (scharfe Kanten in Bildschirmauflösung) gezeichnet werden.
  - **Export (Task_20):** PNG-/Video-Export und iframe-Einbettung müssen die Materialdarstellung wie eingestellt mitnehmen (oder bewusst nicht – entscheiden und dokumentieren).
  - **Galerie (Task_21):** Beispielszenen nutzen Bibliotheksmaterialien → bekommen automatisch Farben.
  - **Abgenommenes Design:** `Roadmap/README.md`, Abschnitt "Design-Referenz", und `docs/design.md`; Gestaltungswerte nur aus den zentralen Tokens (Texturen als eigene, dokumentierte Design-Assets).

## Umfang

**Gehört dazu:**

- **Darstellungsarten** (im Design zu entscheiden, Vorschlag):
  1. *Mischung:* Temperaturfeld bleibt Hauptinhalt, Körper bekommen eine dezente Materialtextur/-tönung (Luminanzmuster bzw. geringe Deckkraft), sodass Temperaturfarben ablesbar bleiben.
  2. *Ansicht „Material“:* eigenes Feld neben Temperatur/Geschwindigkeit/Wirbelstärke, zeigt Körper voll in Materialfarbe und Textur (zum Aufbauen und Prüfen der Szene).
- **Schalter „Materialien anzeigen“** in den Ansichtseinstellungen, **Standard an**, Tastenkürzel; Zustand im Browser gespeichert.
- **Texturbibliothek:** kleine Menge prozeduraler, kachelbarer Muster (z. B. glatt, gebürstet, Maserung, Ziegel/Mauerwerk, Beton/Körnung, Dämmung/Faser, Glas/Schraffur, Kunststoff, Fluid = keine Textur), je Bibliothekskategorie eine Standardtextur; prozedural im Shader oder als kleine eigene Bilddateien (keine fremden Texturen ohne geklärte Lizenz). Muster skalieren mit dem Zoom und bleiben an den Körper gebunden (drehen mit der Form).
- **Nutzer kann ändern:** Farbe (Farbwähler, Hex) und Textur (Auswahl) je Material im Inspector bzw. in der Materialbibliothek („Eigenes Material“); optional Überschreibung je Körper. Änderungen sind Kommandos mit Undo, werden in der Szenendatei gespeichert, im Teilen-Link mitgegeben und erhalten die Bibliothekserkennung.
- **Eigene Materialien** bekommen eine automatisch gewählte, unterscheidbare Farbe.
- **Lesbarkeit und Barrierefreiheit:** Kontraste prüfen (hell/dunkel), Unterscheidbarkeit nicht nur über Farbe (Textur hilft), Materialname im Hover/Inspector.
- Kommando-API/MCP: Farbe/Textur setzen und lesen, Schalter setzen; `docs/api.md` neu erzeugen. i18n DE/EN, Kurzanleitung.

**Gehört nicht dazu:**

- Fotorealistische Bildtexturen oder Import eigener Bilddateien als Textur (Folge-Task, falls gewünscht).
- Physikalische Wirkung von Farbe (z. B. Farbe → solarer Absorptionsgrad); α_s/ε bleiben eigene Materialwerte.
- Änderungen an Löser oder Rasterungsphysik.

## Research vorab

**Vorab erledigt am 2026-12-03** (vom Nutzer am 2026-12-03 ausdrücklich beauftragt, vor dem Start des Tasks): Aufarbeitung [`docs/research/Task_25-materialfarben-texturen.md`](../../docs/research/Task_25-materialfarben-texturen.md). **Beim Start auf Aktualität prüfen** (nach der `RUN_`-Umbenennung, vor dem ersten Code): Stimmen die dort genannten Dateien, Funktionen und Befunde noch (insbesondere nach Task_23: neue Geometriearten; nach Task_24: Ansicht-Leiste)? Abweichungen in der Aufarbeitung nachziehen. Die Aufarbeitung enthält **keine Messungen im Browser** – Leistungswerte sind Budgets, die Bildqualität ist im Artefakt und per Screenshot zu beurteilen.

- **Geklärte Fragen (Ergebnis in Kurzform, Begründung und Quellen in der Aufarbeitung):**
  1. *Material und Temperatur gemeinsam zeigen:* Temperatur bleibt allein in der Farbskala, Material geht in den Textur-Kanal (Ware 2009, Healey & Enns 1999, Kovesi 2015). Eine farbige Tönung der Körper und bivariate Farbschemata sind abgelehnt (Legende gilt dann in Körpern nicht mehr). Musterlinien brauchen den Doppelstrich weiß/schwarz der vorhandenen Overlays: einfarbig verschwinden sie an einem Ende von Inferno (gerechneter Kontrast 1,01). Varianten A–E mit Bewertung: Abschnitt 3.
  2. *Zuordnung je Pixel:* aus den **analytischen Konturen** in Bildschirmauflösung, nicht aus Rasteranteilen (die Rasterung kennt keine Form-/Material-ID; ein neues Rasterfeld wäre grob und ein Eingriff in den Löserpfad).
  3. *Zeichenweg:* empfohlen **R1** – eigene Ebene (drittes Canvas `.ed-material`) mit **Canvas 2D**, eine Funktion für GPU-Modus, CPU-Modus und Export, Neuzeichnen nur bei Änderung. **R2** (WGSL-Pass, instanziertes Rechteck je Form, analytische Muster ohne Ableitungen) ist als Alternative ausgearbeitet; sie bräuchte den Canvas-2D-Weg für CPU-Modus und Export zusätzlich.
  4. *Muster:* zehn selbst gestaltete Textur-IDs (`none`, `plain`, `brushed`, `hatch`, `grain`, `brick`, `stipple`, `fiber`, `glass`, `dots`), an lokale Formkoordinaten gebunden, Periode in Weltmetern mit Zweierstufen (12–24 CSS-px auf dem Bildschirm).
  5. *Automatische Farben:* feste Palette aus 12 Farben, per Maximin in OKLab inklusive simulierter Rot-/Grün-Schwäche gewählt (8 Farben: ΔE_OK ≥ 0,10).
  6. *Format:* optionale Felder `color`/`texture`, nur ausdrückliche Werte gespeichert, Bibliothekswerte beim Anzeigen aufgelöst; `matchLibrary` bleibt unverändert; keine neue Formatversion.
- **Befunde, die den Plan ändern:** (a) Die heutigen Kennfarben der Bibliothek sind Kategorie-Rampen und auf dem Feld nicht unterscheidbar (Kupfer/Aluminium fast gleich, kleinster Abstand ΔE_OK 0,0155) → Umstellung auf materialnahe Farben nötig. (b) `physicsUnchanged` würde bei jeder Farbänderung den Löser zurücksetzen → erweitern. (c) PNG/Video/`view.image` zeigen bisher nur das Feld → Materialebene dort mitzeichnen.
- **Testorakel:** Aufarbeitung, Abschnitt 8 (byteweise gleiche Physik, veröffentlichte OKLab-/WCAG-Referenzwerte, Pixelproben, Lesbarkeitsmaß „≥ 75 % der Pixel im Körper unverändert“).
- **Freigabe durch den Nutzer vor der Umsetzung:** **ja** – Darstellungsvariante und Ergänzung der Grundregel 2 (Schritt 1) sowie die offenen Fragen unten.

## Umsetzungsschritte

Reihenfolge einhalten; je Schritt zuerst die genannten Tests rot, dann der Code (TDD). Dateinamen sind Vorschläge und beim Start gegen den Stand des Codes zu prüfen.

1. **Design (ausdrückliche Abnahme durch den Nutzer, keine Delegation):** In `docs/design/haupt-editor.html` einen Block „Materialdarstellung“ und in `docs/design/design-system.html` die neuen Bausteine entwerfen und vorlegen:
   - Varianten A (Schraffur achromatisch), C (Farbsaum + Schraffur, Empfehlung) und D (Ansicht „Material“) nebeneinander an derselben Szene (z. B. Wandaufbau Ziegel/Dämmung/Putz mit Kupferrohr), jeweils Inferno und Wärmebild, mit Isothermen und Pfeilen, bei zwei Zoomstufen und Gitter 128²/1024² (Moiré, Verwechslung mit Isothermen).
   - Musterblatt der zehn Texturen, Zuordnung je Kategorie/Stoff, neue materialnahe Kennfarben der 69 Bibliotheksstoffe, Palette der automatischen Farben.
   - Gestaltungswerte als Tokens/Konstanten: Deckkraft Kern/Halo des Musters, Saumbreite, Periode, Tinte in der Ansicht „Material“.
   - Bedienung: Schalter „Materialien“ in Ansicht-Leiste und Anzeigeoptionen (Kürzel `M`), viertes Feld „Material“ in der Feldwahl, Legende der Ansicht „Material“ (Liste Farbe/Muster/Name), Zeile „Darstellung“ (Farbfeld + Texturwahl + „Zurücksetzen“) im Inspector-Abschnitt Material und im Bibliotheksdialog, neue Komponente Farbwähler (Palette + Hex-Feld), Materialname am Zeiger in der Statusleiste; hell/dunkel, Desktop/Tablet (Touch-Ziele ≥ 44 px).
   - Neufassung der Grundregel 2 (und Klarstellung zu Regel 3) als Textvorschlag. Nach der Zustimmung: `docs/design.md` und `Roadmap/README.md` („Design-Referenz“) nachziehen, Abnahme mit Datum und Wortlaut in den Notizen festhalten. Ohne Zustimmung nicht weiter.
2. **Kern – Farbmathematik und Darstellung auflösen** (`src/core/materials/appearance.ts`, neu, ohne DOM; Tests `tests/unit/core/materials/appearance.test.ts`):
   - `TEXTURES` / `type TextureId`, `isTextureId`, `CATEGORY_TEXTURE`.
   - `srgbToOklab(hex)`, `deltaEOk(a, b)`, `simulateCvd(linRgb, "protan" | "deutan")`, `contrastRatio(hexA, hexB)`.
   - `AUTO_PALETTE` (12 Farben aus der Aufarbeitung), `autoMaterialColor(used: readonly string[]): string`.
   - `materialAppearance(key, material, doc?) → { color, texture, source: "own" | "library" | "auto" }` mit der Kette Material → Bibliothek (`matchLibrary`) → Kategorie → Rückfall.
3. **Kern – Format** (Tests in `tests/unit/core/scene/appearance.test.ts`, vorhandene Rundreise-Tests bleiben unverändert grün):
   - `Material.color?`, `Material.texture?` in `src/core/scene/types.ts`; Prüfung in `material()` (`src/core/scene/validate.ts`); Bibliothek: optionales `texture` in `LibraryMaterial`/`decodeLibrary`, neue Farben in `materials.json` (laut Abnahme).
   - `physicsUnchanged` (`src/core/scene/sensors.ts`): Materialien ohne `color`/`texture` vergleichen.
   - `matchLibrary`, `same()` und `toSceneMaterial` bleiben unverändert (Test schreibt das fest).
   - Falls der Nutzer die Überschreibung je Körper will: `Shape.appearance?: { color?, texture? }`, Prüfung in `shape()`, Auflösung zuerst an der Form.
4. **Kommandos und API** (Tests `tests/unit/core/scene/commands.test.ts`-Nachbar, `tests/unit/api/…`):
   - Kein neuer Kommandotyp: `setAppearanceCommand(doc, key, { color?, texture? } | null)` in `src/ui/editor/materials.ts` baut ein `setMaterial` mit dem bisherigen Material plus/minus Felder (Inverses liefert `applyCommand`); `saveMaterialCommand` vergibt beim Anlegen eines eigenen Materials `autoMaterialColor`.
   - `src/api/catalog.ts`: `material.set` nimmt `color`/`texture` an, neues `material.setAppearance { key, color?, texture? }`, `material.list` gibt die aufgelöste Darstellung zurück, neues `view.setMaterials { visible }`, `view.image` mit optionalem `materials` (Standard `false`, heutiges Bild bleibt gleich). `docs/api.md` neu erzeugen; MCP-Werkzeuge entstehen aus dem Katalog.
5. **Zeichnen** (`src/render/material-layer.ts`, `src/render/material-patterns.ts`, neu):
   - `shapeOutline(shape)` nach `src/core/scene/geometry.ts` herauslösen; `FieldView.outline` nutzt sie (bestehende Editor-Tests bleiben grün).
   - Rein und in Node testbar: `patternPeriod(domain, scale)` (Zweierstufen), `patternPrimitives(texture)` (Linien/Punkte in Kacheleinheiten, an den Kachelrändern stetig), `materialDrawList(doc, view, mode)`.
   - Browser: `patternTile(texture, sizePx, ink)` mit Cache, `drawMaterialLayer(ctx, { doc, view, mode, tokens })` nach dem Ablauf in der Aufarbeitung (Abschnitt 4.2); Tests `tests/browser/render/material-layer.test.ts` (Pixelproben auf `OffscreenCanvas`).
   - Messen (Neuzeichnen, Schrittrate) und Werte in `docs/architecture.md` eintragen. Reichen Leistung oder Qualität nicht: erst Linien als Vektoren, dann R2 – vorher beim Nutzer melden.
6. **Ansicht und Oberfläche:**
   - `src/ui/view-settings.ts`: `materials: boolean` (Standard `true`), `ViewField` um `"material"`, `Visual.materialLayer: "off" | "blend" | "full"` aus `resolveVisual` (in der Ansicht „Material“ bleiben Isothermen/Pfeile und Statistik wie bei Temperatur); `parseViewSettings` ergänzen (`tests/unit/ui/view-settings.test.ts`).
   - `FieldView.svelte`: Canvas `.ed-material` zwischen `.ed-field` und `.ed-overlay-gl`, Neuzeichnen per `$effect` auf Dokument/Vorschau, Ansicht, Größe, Modus; gleicher Weg in GPU- und CPU-Modus.
   - `App.svelte`/`ViewOptions.svelte`: Schalter, Feldwahl, Kürzel `M` (`src/ui/editor/shortcuts.ts`), Einbettung mit Adresszusatz `materials=0|1`; `Legend.svelte`: Materialliste in der Ansicht „Material“; `StatusBar`: Materialname am Zeiger (`hitShape`, sonst Hintergrund).
   - `Inspector.svelte` und `MaterialLibrary.svelte`: Zeile „Darstellung“, Farbwähler-Komponente, Kennfarbe eigener Materialien statt `.own-swatch`; i18n DE/EN.
7. **Export:** `fieldPngWithLegend` (`src/ui/field-image.ts`) und Video (`src/ui/video.ts`) zeichnen die Materialebene mit `drawMaterialLayer` über das Feld, wenn der Schalter an ist bzw. die Ansicht „Material“ gewählt ist; Galerie-Vorschaubilder und `view.image` ohne Parameter bleiben unverändert.
8. **Doku:** `docs/scene-format.md` (Felder, Auflösungskette, keine neue Version), `docs/design.md`, `docs/architecture.md` (Ebene, Messwerte), `docs/api.md`, `docs/user-guide.md`, `docs/materials.md` neu erzeugen, falls sich die Bibliotheksliste ändert.
9. **Abgleich:** Screenshots gegen das Artefakt, komplette Suite (`npm test`, `npm run test:e2e`, `npm run check`, `npm run lint`), Validierungsgalerie grün.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`). Orakel und Zahlen: Aufarbeitung, Abschnitt 8.

- **Unit – Format:** `#RRGGBB` (groß/klein) und bekannte Textur-ID werden angenommen; `"#12345"`, `"rot"`, unbekannte Textur liefern einen Fehler mit Pfad (`scene.materials.<key>.color`); Rundreise verlustfrei; alle Beispiel- und Galerieszenen laden und speichern **byteweise unverändert**; Teilen-Link überträgt die Felder.
- **Unit – Bibliothekserkennung:** `matchLibrary("copper", { …Kupfer, color: "#123456", texture: "brick" })` liefert den Eintrag; `assignLibraryMaterial` verwendet ein vorhandenes, umgefärbtes Bibliotheksmaterial wieder.
- **Unit – bitgleiche Physik:** zwei Dokumente, die sich nur in `color`/`texture` unterscheiden: `compileShapes`, CPU-Rasterfelder und Temperaturfeld nach 100 Schritten `RefHeatSolver` byteweise gleich; `physicsUnchanged` = true (und false bei geändertem k); `CpuEngine`: simulierte Zeit und Bilanz laufen über eine Farbänderung weiter.
- **Unit – Farbmathematik gegen veröffentlichte Werte:** OKLab für Weiß/Rot/Grün/Blau (± 1·10⁻⁴, Werte in der Aufarbeitung), WCAG-Kontrast 21 bzw. 4,54 (`#767676` auf Weiß), Zeilensummen der Fehlsichtigkeits-Matrizen = 1.
- **Unit – automatische Farben:** erste 8 Palettenfarben paarweise ΔE_OK ≥ 0,09, auch unter simulierter Protan-/Deuteranopie; alle 12 ≥ 0,06; `autoMaterialColor` ist deterministisch und wählt die Farbe mit dem größten Abstand zu den belegten; neue Bibliotheksfarben innerhalb jeder Kategorie paarweise ≥ 0,03.
- **Unit – Muster:** `patternPeriod` liefert für jeden Maßstab zwischen `MIN_ZOOM` und `MAX_ZOOM` eine Bildschirmperiode in [12, 24) CSS-px und nur Zweierstufen von P₀; Kachelränder stetig; mit den abgenommenen Deckkräften ist über alle vier Farbskalen (256 Einträge) `max(Kontrast Kern, Kontrast Halo) ≥ 1,5` und Kern-Deckkraft ≤ 0,42.
- **Browser – Pixelproben (`OffscreenCanvas`):** Ansicht „Material“, Rechteck `#3366CC`, `plain` → Mittelpunkt exakt (0x33, 0x66, 0xCC, 255); Mischung → Mittelpunkt Alpha 0, Probe 2 px innerhalb der Kante = Saumfarbe (± 2/255), außerhalb des Körpers Alpha 0; Überlappung zweier Körper zeigt nur den oberen, ohne doppelte Deckkraft; um 90° gedrehter Körper → Musterproben an den mitgedrehten Orten; Schwenken verschiebt das Muster exakt, Zoom × 2 lässt die Linien der gröberen Stufe am Ort; je Textur ≥ 75 % der Pixel im Körperinneren mit Alpha 0 (Mischung).
- **Browser/App:** Standard des Schalters ist „an“; Schalter aus → Materialebene vollständig transparent und Feld-Canvas pixelgleich wie vorher (pausiert); Kürzel `M`; Farbe und Textur im Inspector ändern → Ebene aktualisiert, ein Undo-Schritt stellt zurück, simulierte Zeit läuft weiter; eigenes Material bekommt beim Anlegen eine Palettenfarbe; CPU-Modus (`?backend=cpu`): Probe im Körper als Rauchtest.
- **API:** `material.setAppearance`, `material.list`, `view.setMaterials` gegen den kopflosen Host; `docs/api.md` aktuell (vorhandener Generator-Test).
- **Leistung:** Schrittrate mit Materialien an ≥ 97 % von aus (wie `tests/e2e/visual.spec.ts`); Neuzeichnen der Ebene Median ≤ 4 ms (Galerie-Szene, 1440 × 900); `edit-latency`-Benchmark hält seine Schwelle.
- **E2E:** Screenshots hell/dunkel, Mischung und Ansicht „Material“, Desktop und Tablet für den Design-Abgleich; PNG-Export enthält die Materialdarstellung bei eingeschaltetem Schalter (Probe) und ist bei ausgeschaltetem byteweise wie bisher.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün.
- Körper zeigen Materialfarbe und Textur, Standard an, per Schalter ausblendbar; Temperatur, Isothermen und Pfeile bleiben ablesbar.
- Farbe und Textur sind je Material (und ggf. je Körper) durch den Nutzer änderbar, mit Undo, gespeichert und teilbar.
- Physik und Benchmarks unverändert (bitgleiche Rasterung, Validierungsgalerie grün).
- Design-Änderung (Grundregel 2) vom Nutzer **ausdrücklich abgenommen** und in `docs/design.md` dokumentiert; übrige Doku aktualisiert.
- Abgleich mit dem abgenommenen Entwurf: Die betroffenen Oberflächenteile wurden im Browser gegen das Design-Artefakt geprüft (Screenshot), Abweichungen sind keine oder im Artefakt nachgezogen und abgenommen.

## Offene Fragen / Annahmen

**Entschieden per Delegation (2026-12-03):** alle Empfehlungen übernommen – C + Ansicht „Material“, materialnahe Farben, nur je Material, keine neue Formatversion, PNG/Video folgen dem Schalter, Einbettung mit `materials=0`, eigener Farbwähler. Abweichung: `view.image` hat (noch) keinen Materialparameter.

- **Offen (Design, Grundregel 2): Wie erscheint das Material über dem Temperaturfeld?** A nur achromatisches Muster · C Muster + schmaler Saum in Materialfarbe · B farbige Tönung. *Empfehlung: C*, weil Farbe sichtbar wird und das Körperinnere die exakte Skalenfarbe behält; A, falls keine Farbe auf dem Temperaturfeld gewünscht ist; B nicht (verfälscht jede Ablesung im Körper).
- **Offen (Design): Zusätzlich die Ansicht „Material“ (deckende Farben, Isothermen darüber möglich)?** *Empfehlung: ja* – dort ist die volle Farbe unschädlich, und sie hilft beim Aufbauen der Szene.
- **Offen: Neue Kennfarben der Bibliothek?** Die heutigen sind Kategorie-Rampen und auf dem Feld nicht unterscheidbar. *Empfehlung: materialnahe Farben* (Kupfer rotbraun, Aluminium hellgrau, Holz braun, Ziegel rot, Dämmung gelb …), im Artefakt vorgelegt; Alternative: Kategoriefarben behalten und nur spreizen.
- **Offen: Überschreibung je Körper?** *Empfehlung: zunächst nur je Material* (ein abweichend gefärbter Körper bekommt ein eigenes Material); das Format lässt `Shape.appearance` später ohne Bruch zu.
- **Offen: Formatversion.** *Empfehlung: keine neue Version* (optionale Felder, wie bei `depth`/`sensors`/`flow`); Preis: ein älterer installierter Stand meldet bei Dateien mit Farbe „unbekanntes Feld“ statt „bitte aktualisieren“. Alternative: Version 2 mit leerer Migration.
- **Offen: Export und Einbettung.** *Empfehlung:* PNG und Video folgen dem Schalter, Einbettung zeigt Materialien (abschaltbar mit `materials=0`), `view.image` für KI-Modelle bleibt ohne Materialien, solange nicht angefordert.
- **Offen: Farbwähler.** *Empfehlung: eigene kleine Komponente* (Palette + Hex-Feld) statt des nativen Browser-Farbdialogs – einheitlich in Theme, Touch und Tests.
- Annahme: Unveränderte Bibliotheksmaterialien speichern keine Farbe/Textur; sie werden beim Anzeigen aus der Bibliothek aufgelöst (alte Dateien und Galerie bekommen dadurch sofort Farben, Dateien bleiben byteweise gleich). Nur vom Nutzer geänderte Werte und die automatische Farbe eigener Materialien stehen in der Szenendatei.
- Annahme: Texturen sind selbst gestaltet und prozedural (an Schraffur-Konventionen technischer Zeichnungen angelehnt, keine Normgrafik, keine fremden Bilddateien, keine neue Abhängigkeit).
- Annahme: Farbe/Textur sind reine Darstellung; der Ein/Aus-Schalter und die Feldwahl sind Browser-Einstellungen (`heat2d.view`).
- Annahme: Das Muster über dem Temperaturfeld ist Zusatzinformation (Name immer über Zeiger, Inspector und Legende verfügbar) und darf deshalb unter 3:1 Kontrast bleiben; in der Ansicht „Material“ gilt 3:1.

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- **2026-12-03, Hinweis aus Task_23:** Alle Formen werden in `FieldView.svelte` als SVG-`path` mit `fill-rule="evenodd"` gezeichnet (`outline()` liefert `d`); Pfadformen haben Löcher und mehrere Teile – Füllung/Textur muss die gerade-ungerade-Regel übernehmen. Mehrfachauswahl (`selection`) existiert; weitere ausgewählte Formen haben `.ol-multi`.

- **2026-12-03, Reparaturbudget:** Der Abdeckungstest (≥ 75 % frei je Textur) brauchte vier Anläufe; der Nutzer hat danach ausdrücklich freigegeben, selbst zu entscheiden und weiterzuarbeiten. Lösung: Faserwelle über zwei Perioden in x (Kachel 2 × 3).

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] "Research vorab" (vorab erledigt am 2026-12-03, verlinkt) beim Start auf Aktualität geprüft
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Optionale Felder `Material.color` (#RRGGBB) und `Material.texture` (10 Texturen) ohne Versionssprung; materialnahe Bibliotheksfarben (69 Stoffe, je Kategorie ΔE_OK ≥ 0,036) und Kategorie-Texturen; `materialAppearance` (eigene → Bibliothek → Kategorie → 12er-Palette, stabil nach Schlüsselrang). Materialebene als eigenes Canvas 2D `.ed-material` zwischen Feld und Overlay-Canvas (gleich für GPU, CPU und Export): Mischung = Saum + Doppelstrich-Muster, Ansicht „Material“ = deckend + Tinte + Legende. Schalter „Materialien“ (M, Standard an), Inspector-Zeile „Darstellung“ (eigener Farbwähler, Muster, Zurücksetzen als Symbolknopf), Statuszeile nennt das Material, Bibliothek zeigt Farben eigener Materialien, PNG/Video, Einbettung `materials=0`, API `material.setAppearance`, `material.scene`, `view.setMaterials`. Abweichung: `view.image` ohne Materialparameter; keine Überschreibung je Körper.
- **Learnings & Stolpersteine:** Die 75-%-Regel misst Pixel mit Alpha 0 – Kantenglättung macht einen 2,5-px-Strich ≈ 4 px breit, steile Wellen fast doppelt so breit; Linienmuster brauchen deshalb 2–3-fachen Abstand der Grundperiode (Kacheln: Schraffur 3 × 3, Faser 2 × 3, Mauerwerk 4 × 4, Maserung 1 × 2). In Svelte darf `{@const}` nur direkt unter Blöcken stehen. Mehrere Quelldateien haben gemischte Zeilenenden – Python-Ersetzungen mit `?
`-Regex statt fester `nl`.
- **Wichtige Entscheidungen und ihre Gründe:** Muster in lokalen Formkoordinaten (dreht/wandert mit), oberste Form gewinnt per `clearRect` im Clip; Periode in Zweierstufen (12–24 px), damit Muster beim Zoomen nicht flimmern. Unveränderte Bibliotheksmaterialien speichern keine Farbe – alte Dateien bekommen sofort Farben und bleiben byteweise gleich. `physicsUnchanged` ignoriert Farbe/Textur (kein Neu-Rastern).
- **Auswirkungen auf Folge-Tasks:** Task_29 (Berichte) kann `drawMaterialOver` und `MaterialLegend` für Abbildungen nutzen; Task_31 (Behälter) und Task_30 (Ausströmrichtung) zeichnen über `.ed-material` – Reihenfolge der Ebenen in `FieldView` beachten. Grundsatz 2 hat jetzt eine dokumentierte Ausnahme (Materialfarben); weitere farbige Feld-Overlays brauchen eine neue Entscheidung.
- **Hinweise zu Tests und Befehlen:** `npx vitest run --project browser tests/browser/render/material-layer.test.ts` (Pixelproben, Abdeckung je Textur, Zeichenzeit), `tests/browser/ui/material-appearance.test.ts`; E2E `tests/e2e/materials.spec.ts` (Screenshots `app-materialdarstellung.png`, `app-ansicht-material.png` mit `HEAT2D_E2E_SHOTS`; Ebene ≈ 0,2 ms). Browser-Projekt als Ganzes läuft in Zeitüberschreitung – ordnerweise starten.
