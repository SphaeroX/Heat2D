# Task_42: Lektionen, Ansicht per API und Kleinigkeiten

Aufarbeitung zu Task_42 (Lücken L26, L31–L33 aus [Task_28](Task_28-energy2d-funktionsabgleich.md)). Eigene
Herleitung, kein Energy2D-Quelltext, keine Energy2D-Beispieldateien; die Lektionstexte sind eigene Texte zu den
eigenen Galerieszenen (Task_21).

## 1. Graustufen-Farbskala (L26)

**Ziel:** Feldbilder, die auch im Schwarz-Weiß-Druck und für Menschen ohne Farbsehen eindeutig lesbar bleiben.

**Konstruktion:** 10 Stützstellen gleichabständig in CIE 1976 L* von 0 bis 100 (wahrnehmungslinear), unbunt
(R = G = B). Umrechnung L* → Y (CIE 15:2004): Y = ((L* + 16)/116)³ für L* > 8, sonst Y = L*/903,3; Y → sRGB mit der
Übertragungsfunktion aus IEC 61966-2-1 (12,92·Y bis 0,0031308, sonst 1,055·Y^(1/2,4) − 0,055), auf 8 bit gerundet:
`#000000 #1E1E1E #353535 #4E4E4E #696969 #858585 #A2A2A2 #C0C0C0 #DFDFDF #FFFFFF`. Weil die sRGB-Kurve L* fast
linear folgt, ist auch die lineare Interpolation zwischen den Stützstellen streng monoton in L*.

**Orakel:** L* jeder Stützstelle = 100·i/9 ± 0,5; LUT (256 Einträge) monoton in L*; Stützstellen = `docs/design.md`.

## 2. Anzeigeeinheit °F (L26)

**Definition** (NIST SP 811, Anhang B.9): T_F = T_K · 9/5 − 459,67. Nur Anzeige und Eingabe; intern, in Szenendateien
und in der API bleibt alles in K. Allgemein gilt für die drei Einheiten Anzeige = (T − offsetK)·factor mit
K (0; 1), °C (273,15; 1), °F (459,67·5/9 = 255,372…; 9/5).

**Isothermen:** Der Shader zeichnet Linien bei T = offsetK + n·stepK. Mit offsetK wie oben und stepK = Δ/factor liegen
die Linien genau auf Vielfachen des Abstands Δ in der Anzeigeeinheit (bei °F z. B. alle 10 °F). Der Abstand Δ
(„Automatisch“ oder 0,1 … 50) gilt in der Abstandseinheit: K bei K und °C, °F bei °F. Damit bleiben °C und K
bitgleich zum Stand vor Task_42.

**Orakel:** 0 °C = 32 °F, 100 °C = 212 °F, −40 °C = −40 °F; Rundreise; automatische Grenzen auf schönen °F-Werten;
Isothermen-Niveaus ganzzahlige Vielfache des °F-Abstands; Eingabe „68 °F“, „68 degF“, „68 ℉“.

## 3. Ansicht per API (L33)

Energy2D-Skripte kennen Ansichtsbefehle (Isothermen, Stromlinien, Farbskala, Bereich …). Heat2D bildet das mit
zwei Kommandos auf die vorhandenen Ansichtseinstellungen ab (Browser-Einstellung `heat2d.view`, nicht Teil der Szene):

- `view.get` → `{ field, colormap, range ("auto" | { min, max } in K), isotherms, isoStep, arrows, arrowMode,
  overlays { materials, tracers, streamlines, fluxLines, velocityArrows, rulers, grid, viewFactors, sunRays }, unit }`
- `view.set` mit denselben Teilen, nur die genannten werden geändert; Temperaturen auch als Text mit Einheit.
  Schema: Aufzählungen für Feld, Farbskala, Pfeillänge, Einheit; Bereich mit min < max; nur bekannte Overlays mit
  Wahrheitswerten; isoStep nur aus der Liste der Abstände. Fehler → `invalid_params`.

Die reinen Ansichtseinstellungen liegen dafür jetzt in `src/render/view-settings.ts` (die API darf nicht aus
`src/ui/` importieren); `src/ui/view-settings.ts` reicht sie weiter.

## 4. Alles verschieben/skalieren (L32)

Ähnlichkeitsabbildung p' = o + s(p − o) + d (Bezugspunkt o, Standard Gebietsmitte; Maßstab s > 0; Verschiebung d)
als **ein** Stapelkommando (ein Undo). Betroffen sind alle Lagen und Längen: Formen (Lage, Geometrie inkl.
Pfadgriffe, Wanddicke der Behälter, Heliostat-Ziel), Sensoren (Lage, Länge, Fläche), Feldobjekte (Lage, Größe,
Versatz der Beschriftung), Partikel (Lage, Drehmitte), Partikelquellen (Lage, Breite), Verschatter (Lage, Größe),
radiale Schwerkraft (Mitte). **Nicht** betroffen: Gebiet und Gitter (sonst wäre es nur ein Zoom), Drehwinkel,
Stoffwerte, Leistungen (W/m je Form), Partikeldurchmesser (physikalische Größe), Schriftgrößen.

**Orakel:** Flächen skalieren mit s² (Verhältnisse bleiben, `shapeArea`), Lagen nach der Formel, Drehwinkel
unverändert, Undo bitgleich.

## 5. Lektionen (L31)

Eine Lektion ist eine Folge von Schritten; jeder Schritt verweist auf ein Galeriebeispiel, hat Titel und Erklärtext
(DE/EN) und optional eine Ansichtsvorgabe (Teil der Ansichtseinstellungen). Vor/zurück lädt die Szene des Schritts
(Zeit t = 0) und setzt die Ansicht. Start aus der Galerie (Reiter „Lektionen“) oder über die Adresse
`?lesson=<id>&step=<n>` (n ab 1), auch mit `embed=1` in der Einbettung. Zwei Lektionen zum Start („Wie Wärme durch
Stoffe wandert“: Kupferstab, Löffel, Wärmebrücke mit Graustufen; „Strahlung und Sonne“: Infrarotheizung,
Strahlungsschild, Sonne mit Sonnenstrahlen). Nur Beispiele ohne WebGPU-Pflicht, damit jede Lektion im CPU-Modus läuft.

## 6. Entscheidung per Delegation

- Graustufen als fünfte Skala hinter den vier Farbskalen (`MONO_COLORMAP_NAMES`); die Liste der Farbskalen bleibt.
- °F nur als Anzeigeeinheit; Abstände bei °F in °F, sonst in K.
- Ansicht nicht in der Szene und nicht im Teilen-Link (Browser-Einstellung wie bisher); Lektionen tragen die Ansicht
  je Schritt. Ein Ansichtsfeld im Szenenformat wäre die Erweiterung (optional, ohne Versionssprung möglich).
- Lektionen als Datei im Code (`src/gallery/lessons.ts`) statt im Szenenformat: keine Formatänderung, Texte
  übersetzbar und testbar.
- „Alles verschieben/skalieren“ im Menü Bearbeiten als Dialog (Maßstab in %, Bezugspunkt Gebietsmitte/Ursprung,
  Verschiebung) und als API-Kommando `scene.transformAll`; Sperren (Task_27) gelten für einzelne Formen, dieser
  Befehl wirkt bewusst auf alles.
