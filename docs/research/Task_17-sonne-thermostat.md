# Task_17 – Sonne und Thermostat – Aufarbeitung

Wann lesen: bevor Sonne, solare Stoffwerte, Strahlverfolgung der Direktstrahlung oder Thermostate geändert werden.

Recherche: Research-Subagent (Fable 5.2), Zahlen mit eigenen f64-Skripten nachgerechnet; Umsetzungsentscheidungen in Abschnitt 8.

Stand: 2026-12-02. Kennzeichnung: **[Q]** = aus einer in dieser Recherche geöffneten Quelle, **[H]** = eigene Herleitung, **[N]** = selbst numerisch nachgerechnet (f64-Skript, Node), **[S]** = Schätzung/Erfahrungswert, **[L]** = Lehrbuchwissen ohne geöffnete Quelle.

## 0. Ausgangspunkt (übernommen, nicht wiederholt)

- Bericht `reports/Energy2D Nachfolger Recherche und Plan.md` und `research_notes/…/energy2d_bestandsaufnahme.md` („Solar radiation (photon model)“, Issue #4, „Weak spots“): Energy2D sendet 24 Photonen je Emission unabhängig von der Gebietsgröße, Absorption/Reflexion binär, Leistung wird der Zelle zugewiesen statt addiert, Rand durchlässig, Thermostat = Zweipunkt (Sollwert 20 °C, Totband 1 °C).
- `physik_stand_der_technik.md`, Abschnitt 3: Solar als Parallelbündel, `q = α_sol · G_dir · cos θ`, Zwei-Band-Modell (α_sol ≠ ε_LW; Glas kurzwellig durchlässig, langwellig opak), dort ausdrücklich als „Lehrbuch, ungeprüft“ markiert – die Zahlen sind unten (Abschnitt 7) gegen geöffnete Tabellen geprüft. „Azimut außerhalb der Ebene nur als Projektionsfaktor“ wird in Abschnitt 2 hergeleitet.
- `numerik_und_solver.md` Z. 208: feste (nicht je Bild neu gewürfelte) Strahlensätze, damit der Operator zwischen Bearbeitungen konstant ist – hier durch deterministische Streifen erfüllt.
- `docs/research/Task_16-flaechenstrahlung.md`: Flächenstücke aus analytischen Konturen, `traceRay` (Eimergitter), Zellgewichte, linearisierte Zellquellen Q = A(T_lin − T) + B, Bilanzterm „Strahlung“. Die Sonne liefert nur einen temperaturunabhängigen **B-Anteil**.
- Nachgeprüft am Energy2D-Quelltext ([PhotonSolver2D.java](https://github.com/Institute-for-Future-Intelligence/multiphysics/blob/master/energy2d/src/org/energy2d/model/PhotonSolver2D.java)) **[Q]**: Die Sonne ist dort nur ein Winkel in der Bildebene (`sunAngle` ∈ [0, π]), kein Datum/Ort. `rayPower = solarPowerDensity · 24 / rayCount`; deponiert wird `q = E/(Δt · photonEmissionInterval)` – die Zellgröße und die Gebietsgröße kommen in der Formel nicht vor (Ursache von Issue #4). Teiltransparenz gibt es nicht: ein Teil mit Transmissionsgrad < 0,9999 unterdrückt nur die Emission in seinem Inneren.

---

## 1. Sonnenstand

### 1.1 Varianten

| Variante | Fehler (gemessen gegen Referenzen unten) | Aufwand |
|---|---|---|
| NOAA „General Solar Position Calculations“ (Fourier-Reihe nach Spencer; [solareqns.PDF](https://gml.noaa.gov/grad/solcalc/solareqns.PDF)) | Elevation bis **0,42°**, Azimut bis 0,31° **[N]** – zu knapp an der Testschranke 0,5° | 10 Zeilen |
| **NOAA-Rechner/-Tabellenblatt (Meeus, niedrige Genauigkeit)** ([calcdetails](https://gml.noaa.gov/grad/solcalc/calcdetails.html)) | Elevation ≤ **0,003°**, Azimut ≤ 0,004° **[N]** | 25 Zeilen |
| NREL SPA (Reda & Andreas 2004/2008, [DOI 10.1016/j.solener.2003.12.003](https://doi.org/10.1016/j.solener.2003.12.003)) | ±0,0003°, Jahre −2000…6000 **[Q]** | ~1000 Zeilen, Tabellen – nur als Referenz |

**Gewählt:** Meeus-Form des NOAA-Rechners. Gültigkeit laut NOAA **[Q]**: Tabellenblatt 1901–2099; Näherungen „sehr gut“ für 1800–2100; Sonnenauf-/-untergang auf ~1 min genau für |Breite| < 72°.

### 1.2 Gleichungen (Winkel in Grad, sofern nicht anders gesagt)

Eingaben: Datum/Uhrzeit **UTC**, Breite φ (Nord +), Länge λ (**Ost +**).

1. Julianisches Datum (gregorianisch; Meeus Kap. 7): für Monat ≤ 2: Jahr −1, Monat +12; A = ⌊J/100⌋; B = 2 − A + ⌊A/4⌋;
   JD = ⌊365,25 (J + 4716)⌋ + ⌊30,6001 (M + 1)⌋ + Tag + B − 1524,5 + UTC_h/24. (In JS einfacher: JD = unixMs/86 400 000 + 2 440 587,5.)
2. T = (JD − 2 451 545)/36 525 (julianische Jahrhunderte seit J2000).
3. Mittlere Länge L₀ = 280,46646 + T (36 000,76983 + 0,0003032 T) (mod 360).
4. Mittlere Anomalie M = 357,52911 + T (35 999,05029 − 0,0001537 T).
5. Exzentrizität e = 0,016708634 − T (0,000042037 + 0,0000001267 T).
6. Mittelpunktsgleichung C = sin M (1,914602 − T (0,004817 + 0,000014 T)) + sin 2M (0,019993 − 0,000101 T) + 0,000289 sin 3M.
7. Scheinbare Länge λ_s = L₀ + C − 0,00569 − 0,00478 sin Ω, Ω = 125,04 − 1934,136 T.
8. Schiefe ε = 23 + (26 + (21,448 − T (46,815 + T (0,00059 − 0,001813 T)))/60)/60 + 0,00256 cos Ω.
9. Deklination δ = asin(sin ε · sin λ_s).
10. Zeitgleichung (Minuten), y = tan²(ε/2):
    E = 4 · (180/π) · [y sin 2L₀ − 2e sin M + 4 e y sin M cos 2L₀ − ½ y² sin 4L₀ − 1,25 e² sin 2M].
11. Wahre Sonnenzeit (Minuten) t_s = (UTC_min + E + 4 λ) mod 1440; Stundenwinkel H = t_s/4 − 180 (H < 0 vormittags).
12. Elevation h: sin h = sin φ sin δ + cos φ cos δ cos H.
13. Azimut A (im Uhrzeigersinn von Nord): A = atan2(sin H, cos H sin φ − tan δ cos φ) + 180° (mod 360). (Die atan2-Form vermeidet die Fallunterscheidung der NOAA-acos-Form.)

Die Schritte 3–10 sind die Formeln des NOAA-Tabellenblatts (Meeus, *Astronomical Algorithms*, Kap. 25/28) **[L für die Koeffizienten, [N] bestätigt durch die Referenzfälle]**; die einfachere Fourier-Form (Zeitgleichung 229,18·(…), Deklination 0,006918 − 0,399912 cos γ + …) steht im geöffneten NOAA-PDF **[Q]**, wird aber nicht empfohlen.

Refraktion: nur nahe dem Horizont relevant (0,01° bei 58°, 0,05° bei 18°, ≈ 0,57° am Horizont; USNO-Korrekturen unten). **v1: geometrische Elevation ohne Refraktion.** NOAA-Näherung falls gewünscht **[Q]**: 5°…85°: (58,1/tan h − 0,07/tan³h + 0,000086/tan⁵h)/3600; −0,575°…5°: (1735 − 518,2 h + 103,4 h² − 12,79 h³ + 0,711 h⁴)/3600.

### 1.3 Eingabe ohne Längengrad

Der Task nennt nur „Datum/Uhrzeit/Breitengrad“. Mit bürgerlicher Uhrzeit braucht man zusätzlich Länge und Zeitzone (4 min je Grad Länge, Zeitgleichung ±16 min). **Empfehlung:** zwei Eingabearten: (a) **wahre Ortszeit** (Sonnenzeit): nur Datum, Sonnenzeit t_s, Breite → H = 15°·(t_s/h − 12), δ aus Schritt 9 (für 12:00 UTC des Tags); (b) UTC-Zeitpunkt + Breite + Länge (bürgerliche Zeit = UTC + Versatz in der UI). (a) ist für Lehrszenen verständlicher („12 Uhr = Sonne im Süden“).

### 1.4 Referenzfälle (Testorakel)

Alle Werte geometrisch (ohne Refraktion). USNO: „Celestial Navigation Data“-API des U.S. Naval Observatory, Feld `almanac_data` (hc = berechnete Höhe, zn = Azimut), am 2026-12-02 abgefragt **[Q]**. NREL: Beispiel des SPA-Berichts (NREL/TP-560-34302), Werte aus den pvlib-Tests übernommen ([pvlib `tests/test_spa.py`](https://github.com/pvlib/pvlib-python/blob/main/tests/test_spa.py)) **[Q]**: e0 = topozentrische Elevation ohne Refraktion.

| # | Ort (φ, λ) | Zeit UTC | Elevation Ref. | Azimut Ref. | Meeus-Form [N] | Quelle |
|---|---|---|---|---|---|---|
| 1 | Golden, CO (39,742476; −105,1786) | 2003-10-17 19:30:30 | **39,872046°** (mit Refraktion 39,888378°; Zenit 50,11162°) | **194,340241°** | 39,8721° / 194,3426° | NREL SPA |
| 2 | Berlin (52,52; 13,405) | 2026-06-21 10:00:00 | **58,146692°** | **149,363263°** | 58,1464° / 149,3604° | [USNO](https://aa.usno.navy.mil/api/celnav?date=2026-06-21&time=10:00:00&coords=52.52,13.405) |
| 3 | München (48,137; 11,575) | 2026-12-21 11:00:00 | **18,377703°** | **177,161411°** | 18,3772° / 177,1586° | [USNO](https://aa.usno.navy.mil/api/celnav?date=2026-12-21&time=11:00:00&coords=48.137,11.575) |
| 4 | (40,0; −105,0) | 2026-03-20 15:00:00 | **21,189282°** | **108,976928°** | 21,1915° / 108,9760° | [USNO](https://aa.usno.navy.mil/api/celnav?date=2026-03-20&time=15:00:00&coords=40.0,-105.0) |
| 5 | Sydney (−33,87; 151,21) | 2026-09-01 03:00:00 | **45,120589°** | **337,000234°** | 45,1216° / 337,0037° | [USNO](https://aa.usno.navy.mil/api/celnav?date=2026-09-01&time=03:00:00&coords=-33.87,151.21) |

Zusatzwerte Fall 1 (Zwischengrößen-Orakel, NREL): δ = −9,31434°, Stundenwinkel 11,10590°; Meeus-Form: δ = −9,3158°, E = 14,647 min **[N]**. Fälle 2–5: δ(USNO) = 23,437915° / −23,436762° / 0,003984° / 8,302351°.

Testschranke: Elevation und Azimut < 0,05° (Task verlangt < 0,5°); Südhalbkugel und Vormittag/Nachmittag sind abgedeckt.

---

## 2. 2D-Projektion in die Schnittebene

### 2.1 Herleitung **[H]**

Koordinaten Ost/Nord/Oben. Einheitsvektor **zur** Sonne: **s** = (cos h sin A, cos h cos A, sin h).
Die Szene ist ein **vertikaler Schnitt**, in der Tiefe unendlich fortgesetzt (prismatisch). Die Szenen-x-Achse zeigt in die Himmelsrichtung ψ (Azimut der +x-Achse, im Uhrzeigersinn von Nord), Szenen-y nach oben (`docs/scene-format.md`: Ursprung unten links, y nach oben). Tiefe **t** = waagrecht, senkrecht zu x.

- s_x = cos h · cos(A − ψ), s_y = sin h, s_t = cos h · sin(A − ψ).
- Jede Oberfläche der prismatischen Szene hat ihre Normale **n** in der Bildebene (n_t = 0). Bestrahlungsstärke einer Fläche: q = DNI · max(0, **s·n**) = DNI · (s_x n_x + s_y n_y). Die Tiefenkomponente s_t trägt nie bei.
- Mit **s∥** = (s_x, s_y), |s∥| = √(sin²h + cos²h cos²(A − ψ)) = √(1 − cos²h sin²(A − ψ)) und ŝ∥ = s∥/|s∥| gilt **exakt**:
  **q = G₂D · (ŝ∥·n), G₂D = DNI · |s∥|.**
  Die 2D-Szene wird also von einem Parallelbündel mit Richtung −ŝ∥ und der **effektiven Bestrahlungsstärke G₂D** (W/m², senkrecht zur projizierten Richtung) beleuchtet.
- Schatten: Weil die Geometrie in t unverändert ist, hängt die Verdeckung nur von der Projektion ab – der Schattenwurf mit ŝ∥ ist für prismatische Körper exakt.
- **Profilwinkel** (Höhenwinkel der Projektion): tan β = tan h / cos(A − ψ), allgemein β = atan2(sin h, cos h cos(A − ψ)) ∈ (0°, 180°) für h > 0 (β > 90°: Sonne steht auf der −x-Seite). Das ist der „profile angle“ der Verschattungsrechnung (Duffie & Beckman **[L]**; als „projected solar zenith angle“ in [pvlib.shading](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.shading.projected_solar_zenith_angle.html), Anderson & Mikofski, NREL/TP-5K00-76626 **[Q, nur Definition]**).

Grenzfälle:
- Sonne in der Schnittebene (A = ψ oder ψ + 180°): |s∥| = 1, β = h bzw. 180° − h.
- Sonne genau quer zur Ebene (A − ψ = ±90°): s∥ = (0, sin h) – Licht fällt in der Projektion **senkrecht von oben** mit G₂D = DNI sin h. Waagrechte Flächen erhalten DNI sin h (richtig), Wände mit Normale ±x nichts (richtig: die Sonne scheint an ihnen entlang).
- h ≤ 0: **G₂D = 0** (Nacht). Keine Sprungstelle: für h → 0⁺ geht s_y → 0, das Bündel wird waagrecht, die durch die Oberseite eintretende Leistung geht stetig gegen 0.
- Weglänge in halbdurchlässigen Körpern: der wahre 3D-Weg ist um 1/|s∥| länger als der Weg in der Bildebene; der wahre Einfallswinkel ist cos θ₃D = |s∥| cos θ₂D. Nur für winkel- oder weglängenabhängige Transmission relevant (Abschnitt 3.4).

**Horizontaler Schnitt (Grundriss):** Tiefe = Vertikale, alle Flächen sind unendlich hohe Wände. s∥ = cos h · (sin A, cos A), G₂D = DNI cos h, Richtung aus dem Azimut. Decke/Dach/Boden existieren nicht; bei hoher Sonne kommt (richtig) wenig an den Wänden an, aber die größten realen Gewinne (Dach, Boden hinter Fenstern) fehlen. **v1: nur vertikaler Schnitt** + direkte Winkeleingabe; der Grundriss lässt sich über die direkte Winkeleingabe (β, G₂D von Hand) abbilden.

Energy2D: nur Winkel in der Ebene, keine Projektion, Leistungsdichte ohne Einheit (s. Abschnitt 0).

### 2.2 Empfehlung v1

Sonnenobjekt mit zwei Arten: (1) **direkt**: Profilwinkel β (0…180°) und G₂D in W/m²; (2) **Ort/Zeit**: Datum, Zeit (Sonnenzeit oder UTC + Länge), Breite, Azimut ψ der +x-Achse, DNI. Daraus β und G₂D = DNI·|s∥|; h ≤ 0 → aus. In der UI β, G₂D, h, A anzeigen.

DNI im Tagesgang: v1 konstanter Nutzerwert (Standard 800 W/m² **[S]**, klarer Himmel 800–1000 laut Notizen). Optional „klarer Himmel“ nach Meinel ([PVEducation, Air Mass](https://www.pveducation.org/pvcdrom/properties-of-sunlight/air-mass)) **[Q]**: DNI = 1353 W/m² · 0,7^(AM^0,678), AM = 1/(cos θ_z + 0,50572 (96,07995° − θ_z)^−1,6364) (Kasten & Young, θ_z in Grad). Orakel **[N, Handrechnung]**: h = 30° → AM = 1,9943, DNI = 765,5 W/m².

### 2.3 Orakel Projektion **[H/N]**

h = 30°, A − ψ = 60°, DNI = 800 W/m²: s_x = 0,433013, s_y = 0,5, |s∥| = 0,661438, β = 49,1066°, G₂D = 529,150 W/m². Waagrechte Fläche: 400,000 W/m² (= DNI sin h); Wand mit Normale +x: 346,410 W/m² (= DNI cos h cos 60°); Wand mit Normale −x: 0.

---

## 3. Energieerhaltende Parallelstrahl-Verfolgung

### 3.1 Bilanz und Strahlgewicht **[H]**

Bündelrichtung **d** = −ŝ∥ (Einheitsvektor), Querachse **p** ⟂ **d**. Die Projektion des Rechtecks [0,W]×[0,H] auf **p** hat die Breite

**B⟂ = W |d_y| + H |d_x|**, eingestrahlte Leistung je Meter Tiefe **P_in = G₂D · B⟂** (W/m).

Der Querschnitt [0, B⟂] wird in Streifen k mit Breiten w_k (Σ w_k = B⟂) zerlegt; je Streifen läuft **ein** Strahl durch die Streifenmitte und trägt **P_k = G₂D · w_k**. Damit ist Σ P_k = P_in exakt – unabhängig von Strahlzahl, Gitter und Gebietsgröße (das ist der Unterschied zu Energy2D, wo die Photonenleistung nicht an die Streifenbreite gebunden ist). An jeder Wechselwirkung wird P_k vollständig aufgeteilt (absorbiert + reflektiert + weiterlaufend); der letzte Anteil wird als **Differenz** gebildet (z. B. `refl = P − abs − trans`), nie als eigenes Produkt – dann schließt die Bilanz in f64 auf Rundung (≈ 1e-15 relativ), weit unter den geforderten 1e-4.

Buchung (Konten je Meter Tiefe, W/m): `absorbiert` (in Zellen deponiert; getrennt nach frei/fest), `transmittiert aus dem Gebiet` (Strahl erreicht einen Gebietsrand), `reflektiert aus dem Gebiet` (Reflexion, die die Szene verlässt bzw. nach Abschnitt 4 über Umgebungsstücke entweicht). Testgröße: |P_in − Σ Konten| / P_in.

### 3.2 Varianten für Schatten/Treffer

| | (a) gleichmäßige Streifen (viele Strahlen) | (b) exakte Verdeckung (Polygon-Clipping/1D-Sichtbarkeit) | **(c) Ereignis-Streifen (empfohlen)** |
|---|---|---|---|
| Idee | N Streifen gleicher Breite w = B⟂/N, Mittelpunktsregel | Strecken auf **p** projizieren, nach Tiefe sortieren, beleuchtete Intervalle je Stück analytisch | Streifengrenzen = Projektionen **aller Stück-Endpunkte** auf **p** (sortiert); je Streifen ein Strahl durch die Mitte mit `traceRay` |
| Gesamtbilanz | exakt (3.1) | exakt | exakt (3.1) |
| Verteilung | Schattenkante auf ± w/2 genau → Fehler ≤ G₂D·w je Kante | exakt | **exakt** für polygonale Konturen: zwischen zwei benachbarten Endpunkt-Projektionen ändert sich die Trefferfolge nicht (keine Brechung, gerade Wege) |
| Halbdurchlässiges | natürlich (Strahl läuft weiter) | Schichtenbuchhaltung nötig, aufwendig | natürlich |
| Kosten | N ≈ B⟂/w; w = ¼ Zelle → ≈ 4·(nx+ny) Strahlen | O(n log n), aber viel Sonderfallcode | ≈ Anzahl Stücke + 1 Strahlen (300–1200, Task_16 Abschnitt 9) → < 1–2 ms |
| Code | `traceRay` wiederverwendet | neu | `traceRay` wiederverwendet |

**Gewählt (c)**, zusätzlich Streifen breiter als w_max = max(Δx, Δy) unterteilen (für die zellgenaue Deposition, 3.3) und Streifen schmaler als 1e-12·B⟂ überspringen (zusammenfallende Ereignisse; ihre Breite dem Nachbarn zuschlagen, damit Σ w_k = B⟂ exakt bleibt). Der Mittelstrahl trifft nie genau einen Eckpunkt. (a) ist die Rückfallebene, falls (c) an Rundung scheitert (Fehler dann ≤ G₂D·w je Schattenkante, Bilanz weiterhin exakt).

Ablauf je Strahl:
1. Eintrittspunkt = erster Schnitt der Geraden mit dem Gebietsrechteck (um RAY_OFFSET nach innen versetzt).
2. **Eintritt in einen Festkörper am Gebietsrand** (Material am Eintrittspunkt nicht durchsichtig): Dort gibt es keine Formstücke (Task_16, 3.4: „keine Stücke auf dem Gebietsrand“). Der Strahl wird sofort an der Randfläche behandelt: α_s·P in die Randzelle, Rest als „reflektiert aus dem Gebiet“ (bei halbdurchlässigem Material: wie Eintritt in den Körper, 3.4). Ohne diese Regel ginge die Leistung verloren oder träfe von innen eine Rückseite.
3. Sonst `traceRay(…, self = −1, …)` bis zum ersten Stück:
   - Formstück, undurchsichtig: absorbiert α_s·P → Zellen (3.3); Rest (1 − α_s)·P → Reflexion (Abschnitt 4). Strahl endet.
   - Formstück, halbdurchlässig (Glas): 3.4, Strahl läuft mit τ·P geradeaus weiter (neuer `traceRay` ab dem Austrittspunkt).
   - Randstück (Umgebung oder reflektierend) bzw. kein Treffer (`resolveLeak`-Fall): „transmittiert aus dem Gebiet“. Die Direktstrahlung verlässt die Szene an jedem Rand (wie Energy2D: „transparent boundary“); auch bei „reflektierender“ Strahlungsseite, s. offene Zweifel.
   - Rückseitiger Treffer eines undurchsichtigen Stücks (undichte Ecke): wie Vorderseite behandeln (absorbieren), damit nichts verschwindet.

Fallstrick Stückmenge: Task_16 erzeugt Stücke nur an Grenzen „undurchsichtig | durchsichtig“ mit durchsichtig = Fluid. Für die Sonne reicht diese Menge, **wenn** Glas beim Eintritt als Stück getroffen wird (Glas ist langwellig undurchsichtig → Stück vorhanden) und der Austritt als Rückseitentreffer desselben Körpers erkannt wird. Eine Grenze Glas | undurchsichtiger Festkörper hat **kein** Stück: nach dem Eintritt in Glas muss der Weg deshalb über die Rasterung/Materialabfrage entlang des Strahls verfolgt werden (Abtastung im Abstand ≤ ½ min(Δx, Δy) bis das Material wechselt), nicht nur über `traceRay`.

### 3.3 Deposition in Zellen

- Zelle wie bei Task_16: Punkt auf dem Stück − n·½ min(Δx, Δy) (undurchsichtige Seite). Statt die absorbierte Leistung über das ganze Stück zu verschmieren (Stücklänge 2–4 Zellen), wird sie über den **Fußabdruck des Streifens** verteilt: die Strecke auf dem Stück zwischen den Streifengrenzen, abgetastet im Abstand ≤ ½ min(Δx, Δy), gleiche Anteile je Abtastpunkt (Summe = absorbierte Leistung exakt). Mit der Unterteilung auf w_max ≤ 1 Zelle genügt auch der Trefferpunkt allein.
- Ergebnis: Feld S_c (W je Meter Tiefe und Zelle), **temperaturunabhängig, linear in G₂D**. Kopplung: B_c ← B_c + S_c in `radiationSources` (CPU) bzw. `cellsrc` (GPU); A_c unverändert → keine zusätzliche Zeitschrittgrenze. Bilanz unter „Strahlung“ (Empfehlung: zusätzlich getrennt als „Sonne“ ausweisen, weil der Nutzer P_in sonst nicht wiederfindet).
- Zellen fester Temperatur: absorbierte Leistung zählt im Konto `absorbiert (fest)`, wird aber nicht in die Wärmebilanz gebucht (wie Task_16, Abschnitt 5).
- Flächenleistung zur Kontrolle: S_c/Δ ≈ α_s G₂D |ŝ∥·n|.

### 3.4 Halbdurchlässige Körper (Glas)

Physik **[Q/N]**: Transmission einer Scheibe = Grenzflächenreflexion (Fresnel) × innere Absorption (Bouguer/Beer-Lambert) mit Mehrfachreflexion. Für eine Grenzfläche und unpolarisiertes Licht ([Sandia PVPMC, Physical IAM Model](https://pvpmc.sandia.gov/modeling-guide/1-weather-design-inputs/shading-soiling-and-reflection-losses/incident-angle-reflection-losses/physical-iam-model/), nach De Soto 2006; auch [pvlib.iam.physical](https://pvlib-python.readthedocs.io/en/latest/reference/generated/pvlib.iam.physical.html)):
θ_r = asin(sin θ / n); τ(θ) = e^(−K L / cos θ_r) · [1 − ½ (sin²(θ_r − θ)/sin²(θ_r + θ) + tan²(θ_r − θ)/tan²(θ_r + θ))]; τ(0) = e^(−K L) [1 − ((1 − n)/(1 + n))²]; typisch n = 1,526, K = 4 m⁻¹ („water white“, eisenarm), L = 2 mm.
Ganze Scheibe mit Mehrfachreflexion je Polarisation (geometrische Reihe, **[H]**), r = Grenzflächenreflexion, t = e^(−K L / cos θ_r): T = (1 − r)² t/(1 − r² t²), R = r + r (1 − r)² t²/(1 − r² t²), A = 1 − T − R.

Zahlen **[N]** (n = 1,526): r(0) = 0,0434. K = 4 m⁻¹, 4 mm: T = 0,902, R = 0,082. Normales Floatglas: K ≈ 25 m⁻¹ reproduziert T_sol = 0,828 / 0,788 / 0,716 für 4 / 6 / 10 mm (K = 25,4 / 25,2 / 24,7 m⁻¹, R = 0,076 / 0,073 / 0,068 – passt zu den Herstellermessungen in Abschnitt 7). Winkelabhängigkeit (K = 24 m⁻¹, 4 mm): T = 0,833 / 0,826 / 0,808 / 0,747 / 0,635 / 0,387 und R = 0,076 / 0,078 / 0,090 / 0,144 / 0,253 / 0,505 bei θ = 0 / 30 / 45 / 60 / 70 / 80°.

Varianten:

| | Beer-Lambert je Weglänge (κ in 1/m) | **Je Durchgang (τ_s, ρ_s je Körperdurchquerung) – empfohlen für v1** |
|---|---|---|
| Physik | richtig für dicke Körper (Wasserbecken, Glasblock) | richtig für „Scheibe wie im Datenblatt“ |
| Problem | Gezeichnete Scheiben sind wegen der Gitterweite meist 1–5 cm dick: mit realem κ ≈ 25 m⁻¹ ergäbe eine 4 cm dicke „Scheibe“ τ = e⁻¹ = 0,37 statt 0,83. Ohne Brechung ist der gerade Weg bei 60° um 2,0/1,22 zu lang. | dickenunabhängig; ein Strahl, der nur eine Ecke streift, wird wie ein voller Durchgang geschwächt |
| Daten | κ steht in keinem Bauprodukt-Datenblatt | τ_e, ρ_e, α_e nach EN 410 stehen im Datenblatt |
| Erhaltung | exakt | exakt (ρ_s + a_s + τ_s = 1) |

**v1:** Materialfelder `solarTransmittance` τ_s (0 = undurchsichtig) und `solarAbsorptance` α_s. Bei τ_s > 0 gilt je Durchquerung eines zusammenhängenden Körpers dieses Materials: reflektiert ρ_s = 1 − α_s − τ_s (am Eintritt), absorbiert α_s (gleichmäßig auf die Zellen entlang der Sehne im Körper verteilt, Abtastung ≤ ½ Zelle), weiter τ_s. Bei τ_s = 0: absorbiert α_s, reflektiert 1 − α_s. Validierung: α_s + τ_s ≤ 1. Fluide: τ_s = 1 (kein Feld). Winkelunabhängig; die Tabelle oben zeigt den Fehler (bis 60° < 10 % relativ, darüber stark) – als Gültigkeitsgrenze dokumentieren. Spätere Erweiterung ohne Formatbruch: Winkelkorrektur τ_s·T(θ₃D)/T(0) mit obiger Scheibenformel (θ₃D aus Abschnitt 2.1) oder `solarExtinction` κ für dicke Körper.

Brechung wird nicht verfolgt (gerade Wege): Bei planparallelen Scheiben ändert Brechung nur einen seitlichen Versatz < Scheibendicke. Linsen/Prismen sind damit nicht darstellbar (Nicht-Ziel).

### 3.5 Testorakel Strahlverfolgung **[H]**

Bezeichnungen: Gebiet W×H, Profilwinkel β (Sonne auf der −x-Seite → d = (cos β, −sin β), also von links oben), G = G₂D.

1. **Eintrittsleistung:** P_in = G (W sin β + H cos β) (β ≤ 90°). Beispiel W = 4 m, H = 3 m, β = 30°, G = 1000 W/m²: P_in = 1000·(2 + 2,598076) = **4598,076 W/m**. Leere Szene: `transmittiert` = P_in, `absorbiert` = 0.
2. **Unabhängigkeit:** gleiche Szene bei nx×ny = 64², 128², 256² und Gebiet ×2 (Formen mitskaliert): Bilanzfehler < 1e-10; `absorbiert` skaliert genau mit der Länge (×2) und ist gitterunabhängig bis auf die Rasterung der Formen (< 1e-9 bei Ereignis-Streifen, weil die Stücke aus den analytischen Konturen stammen – nur die Zellzuordnung hängt vom Gitter ab, nicht die Summe).
3. **Schatten eines Blocks:** Bodenplatte (Oberkante y = y₀) über die ganze Breite, Block Breite b, Höhe h_B auf dem Boden, linke Kante bei x₁. Schatten auf dem Boden: x ∈ [x₁ + b, x₁ + b + h_B/tan β]. Beispiel h_B = 1 m, β = 30°: Länge **1,732051 m**; β = 45°: 1,000 m. Zellen der Bodenoberfläche im Schatten: S_c = 0 **exakt** (nicht nur klein); beleuchtete: S_c/Δx = α_s G sin β. Blockoberseite: α_s G sin β · b; sonnenzugewandte Blockseite: α_s G cos β · h_B; abgewandte Seite: 0. Summe der aufgefangenen Leistung des Blocks = G·(b sin β + h_B cos β) (seine Projektion auf **p**).
4. **Geneigte Platte:** frei stehende dünne Platte der Länge w, Normale im Winkel θ zur Sonnenrichtung: absorbiert **P = α_s G w |cos θ|**. Beispiel G = 1000, w = 0,5 m, θ = 60°, α_s = 0,6: **150,000 W/m**; θ = 0°: 300; θ = 90°: 0 (bis auf die Stirnseiten der Dicke d: + α_s G d sin θ). Rückseite: 0.
5. **Glasscheibe vor Absorber:** Scheibe (τ_s = 0,83, α_s = 0,09, ρ_s = 0,08), dahinter schwarze Platte (α_s = 1), senkrechter Einfall, Breite w: Glas absorbiert 0,09 G w, Platte 0,83 G w, reflektiert 0,08 G w. Zwei Scheiben hintereinander (ohne Mehrfachreflexion zwischen ihnen, v1): Platte 0,83² = 0,6889 G w, zweite Scheibe absorbiert 0,83·0,09 = 0,0747 G w.
6. **Projektion:** Abschnitt 2.3 (400 / 346,41 / 0 W/m² × α_s).
7. **Nacht/Streiflicht:** h ≤ 0 → S ≡ 0, P_in = 0; β → 0: P_in → G·H.

---

## 4. Reflektierte Sonnenstrahlung

Varianten:

| Variante | Bewertung |
|---|---|
| (i) Reflektiertes verwerfen („verlässt die Szene“) | Bilanz formal geschlossen; für Außenflächen gut (reflektiertes Licht geht überwiegend in den Himmel), in Hohlräumen falsch: ein weißer Raum (α_s ≈ 0,3) verlöre 70 % der durchs Fenster eingestrahlten Leistung |
| (ii) In die langwellige Radiosität einspeisen (J_i += ρ_s·E_i) | **Falsches Band:** Absorption liefe mit ε statt α_s (weiße Farbe: ε = 0,9, α_s = 0,26 – der Kern des Zwei-Band-Modells ginge verloren), Glas wäre undurchlässig, und die T-unabhängige Solarleistung würde in die T⁴-Linearisierung gemischt |
| (iii) **Eigene kurzwellige Verteilung mit denselben Sichtfaktoren** (diffus) | richtiges Band, Geometrie/Verdeckung schon vorhanden (F aus Task_16), linear und temperaturunabhängig → nur bei Sonnen-/Geometrieänderung neu, im Worker |
| (iv) Spiegelnde Weiterverfolgung der Strahlen | nötig für Spiegel/Heliostaten/Glasblendung; verzweigt an Glas (Strahlbaum), braucht Abbruchregel mit Restbuchung; nach v1 |

**Empfehlung v1: (iii), alle Reflexion diffus**, als Stoßfolge (Neumann-Reihe), die bei jedem Abbruch exakt erhält **[H]**:

- Start: p_i⁽⁰⁾ = vom Direktstrahl an Stück i reflektierte Leistung (W/m), aus 3.2/3.4.
- Stoß: ankommend bei j: a_j = Σ_i p_i F_ij (F Zeilensumme 1 ⇒ Σ_j a_j = Σ_i p_i, Leistung bleibt erhalten; mit G_ij = ℓ_i F_ij aus Task_16 ist das p_i G_ij/ℓ_i). Aufteilung von a_j:
  - Formstück undurchsichtig: α_s,j a_j → Zellen (Stückgewichte w_jc), Rest → p_j⁽ⁿ⁺¹⁾;
  - Glasstück: α_s a_j → Zellen des Stücks, ρ_s a_j → p_j⁽ⁿ⁺¹⁾, τ_s a_j → Konto „reflektiert aus dem Gebiet“ (v1-Näherung: diffus durch die Scheibe Tretendes wird nicht weiterverfolgt);
  - Umgebungsstück: a_j → „reflektiert aus dem Gebiet“; reflektierendes Randstück (ε = 0): a_j → p_j (ρ = 1).
- Abbruch, wenn Σ p < 1e-6·P_in oder nach 50 Stößen; der Rest wird am aktuellen Ort **absorbiert** gebucht (Fehler ≤ 1e-6, Bilanz exakt). Konvergenz geometrisch mit ρ_max; für ρ ≤ 0,8 ≈ 60 Stöße bis 1e-6, typisch < 15.
- Kosten: je Stoß eine dünn besetzte Matrix-Vektor-Multiplikation (≤ 2K Einträge je Zeile, Task_16 Abschnitt 4): 1200 Stücke × 256 × 15 ≈ 5·10⁶ Operationen ≈ wenige ms.
- Voraussetzung: Das Strahlungsmodell (Stücke, F) muss existieren, sobald eine Sonne in der Szene ist. Ist die Flächenstrahlung abgeschaltet, entweder F trotzdem bauen (16–37 ms, Task_16 Abschnitt 9) oder auf (i) zurückfallen und das im Bilanzkonto ausweisen. Empfehlung: F bauen (die Stücke braucht der Direktstrahl ohnehin).

Gültigkeitsgrenze: polierte Metalle und Glas reflektieren tatsächlich spiegelnd; (iii) verteilt ihre Reflexion diffus (Leistung stimmt, Richtung nicht). Die Frage aus dem Task („diffus, spiegelnd oder beides“) wird damit zu: **v1 nur diffus**; spiegelnd (iv) als Folgepunkt.

Orakel **[H]**:
- Zwei unendlich breite parallele Platten gibt es im Gebiet nicht; stattdessen geschlossener Hohlraum: Direktstrahl durch eine Öffnung/Scheibe in einen Hohlraum mit einheitlichem α_s und Öffnungsanteil → Bilanz exakt, und für **einen schwarzen Hohlraum (α_s = 1)** ist `reflektiert` = 0, `absorbiert` = eintretende Leistung.
- Einzelne frei stehende Platte (konvex, sieht nur die Umgebung): absorbiert α_s G w |cos θ|, reflektiert aus dem Gebiet (1 − α_s) G w |cos θ| – Stoßfolge endet nach einem Stoß.
- Zwei senkrecht aneinanderstoßende gleich breite Streifen (F₁₂ = 0,292893, Task_16), nur Streifen 1 beleuchtet mit Leistung P, beide α: absorbiert in 2 nach dem ersten Stoß: (1 − α) P · 0,292893 · α; Reihe geschlossen: Streifen 2 gesamt = α(1 − α) F P /(1 − (1 − α)² F²), Streifen 1 gesamt = α P + α (1 − α)² F² P/(1 − (1 − α)² F²) (F = F₁₂ = F₂₁). Zahlen für α = 0,5, P = 100 W/m: q = (0,5·0,292893)² = 0,021447; Streifen 2: 0,25·0,292893·100/(1 − 0,021447) = **7,4828 W/m**; Streifen 1: 50 + 0,5·0,021447·100/0,978553 = **51,0958 W/m**; entwichen: 100 − 58,5786 = **41,4214 W/m**. (Strahlen-F weicht < 1 % von 0,292893 ab → Toleranz 1 % auf die Zusatzterme.)

---

## 5. Tagesgang

- Sonnenstand als Funktion der simulierten Zeit: t_UTC = t_Start + `simTime`. Die Sonnenstandsrechnung selbst kostet < 1 µs.
- Teuer ist nur die Neuverteilung S_c (Strahlen + Stöße ≈ wenige ms im Worker, Abschnitte 3.2, 4). S_c hängt von β (Geometrie) und linear von G₂D ab.
- Winkelgeschwindigkeit: Stundenwinkel 15°/h = 0,25°/min; β ändert sich mittags am schnellsten, bis ≈ 0,25–0,3°/min in der Größenordnung **[H]**.
- **Regel:** S_c neu berechnen, wenn |β − β_berechnet| ≥ Δβ (Interaktiv 0,5°, Genau 0,25° ≈ 1–2 simulierte Minuten); dazwischen S_c mit G₂D(t)/G₂D,berechnet skalieren (exakt in der Intensität, veraltet nur in der Richtung). Fehler der Schattenkante: Hebelarm × Δβ, z. B. 5 m × 0,5° = 4,4 cm (≈ 2–4 Zellen bei 256²–512² auf 5 m) – für Interaktiv hinnehmbar, in Genau halbiert.
- Zeitraffer: ×1000 bei 60 Bildern/s = 16,7 s je Bild → Neuberechnung alle 4–7 Bilder. Bei „max“ kann ein Bild mehr als 2 min simulierte Zeit umfassen: dann je Bild einmal neu (Stand der Bildmitte verwenden, Mittelpunktsregel) und im Worker „der neueste Auftrag gewinnt“. Kosten bleiben < 5 ms je Neuberechnung, also unkritisch.
- Bilanz im Tagesgang: P_in(t) = G₂D(t)·B⟂(β(t)); über das Bild integriert wird mit dem je Bild konstanten S_c, also bucht man konsistent `S_c · Δt_Bild` (die Bilanz der Wärmegleichung bleibt exakt; nur der Vergleich mit dem zeitkontinuierlichen P_in hat den Quadraturfehler der Bildschritte).
- Sonnenauf-/-untergang: h ≤ 0 → S ≡ 0; kein eigenes Ereignis nötig, weil P_in stetig gegen 0 geht.
- Die GPU-Puffer (`cellsrc`, B-Anteil) müssen bei jeder Neuberechnung hochgeladen werden: nx·ny·4 Byte bzw. nur die betroffenen Einträge – bei 512² ≈ 1 MB, unkritisch im Minuten-Takt.

---

## 6. Thermostate

### 6.1 Zweipunktregler mit Hysterese

Zustand u ∈ {0, 1}, Sollwert T_s, Schaltdifferenz Δ (K), Heizen: T ≤ T_s − Δ/2 → u = 1; T ≥ T_s + Δ/2 → u = 0; sonst unverändert. Kühlen (Leistung < 0): Bedingungen gespiegelt. Anfang: u = (T < T_s). Energy2D: Sollwert 20 °C, Totband 1 °C (Notizen, Bestandsaufnahme Z. 43) – als Standard übernehmen. Stellgröße im Graph: u (bei mehreren Schaltungen je Bild der zeitliche Mittelwert).

Analytik am konzentrierten Glied **[H]**: C dT/dt = u P − (T − T_a)/R, τ = R C, T_∞ = T_a + P R, T_lo = T_s − Δ/2, T_hi = T_s + Δ/2 (Voraussetzung T_a < T_lo, T_hi < T_∞):

- t_ein = τ ln((T_∞ − T_lo)/(T_∞ − T_hi)), t_aus = τ ln((T_hi − T_a)/(T_lo − T_a)), Periode t_ein + t_aus, Einschaltdauer D = t_ein/(t_ein + t_aus); für Δ ≪ P R: D ≈ (T_s − T_a)/(P R).
- Mit Abtastung/Verzögerung θ (Regler sieht den Wert um θ verspätet bzw. schaltet nur alle θ): Überschwingen ≤ (T_∞ − T_hi)(1 − e^(−θ/τ)) ≈ θ·(dT/dt), Unterschwingen ≤ (T_lo − T_a)(1 − e^(−θ/τ)).

Zahlen **[N]** (C = 5·10⁴ J/(m·K), R = 0,05 m·K/W, P = 1000 W/m, T_a = 5 °C, T_s = 20 °C, Δ = 1 K → τ = 2500 s, T_∞ = 55 °C): t_ein = **71,433 s**, t_aus = **166,728 s**, Periode **238,162 s**, D = 0,29994. Mit exaktem Schritt Δt und Regler je Schritt: Δt = 1 s → Bereich 19,497…20,506 °C, Periode 240 s; Δt = 10 s → 19,445…20,609 (Schranken 0,138/0,058 K eingehalten), Periode 260 s; Δt = 60 s → 19,186…21,149 (Schranken 0,818/0,344 K), Periode 420 s.

### 6.2 PI-Regler mit Anti-Windup

Zeitkontinuierlich: u_a = K_p e + I, dI/dt = (K_p/T_i) e, e = T_s − T, u = clamp(u_a, 0, 1). K_p in 1/K (Anzeige alternativ als Proportionalband X_p = 1/K_p in K), T_i in s. Leistung der Quelle = u·P.

Zeitdiskret (Abtastzeit h_s in **simulierter** Zeit), Form nach Åström & Murray, *Feedback Systems* 2. Aufl., Kap. 11.5, Gl. 11.16/11.17 und Pseudocode ([Kapitel-PDF](https://www.cds.caltech.edu/~murray/books/AM08/pdf/fbs-pid_24Jul2020.pdf)) **[Q]**:

```
e   = Ts − y
ua  = Kp·e + I
u   = clamp(ua, 0, 1)
I  += (Kp/Ti)·hs·e + (hs/Taw)·(u − ua)      // Rückrechnung (back-calculation)
```

- **Rückrechnung:** Der Rückführterm zieht I zurück, solange gesättigt; Taw = h_s/k_aw; laut Quelle k_aw „ein Vielfaches von k_i“ wählen, nicht zu groß (Messrauschen) **[Q]**. Praktisch Taw = T_i … T_i/10 **[S]**.
- **Klemmen (bedingte Integration):** I nur fortschreiben, wenn nicht gesättigt oder wenn e die Sättigung abbaut (u_a > 1 und e < 0, bzw. u_a < 0 und e > 0). Kein zusätzlicher Parameter. (Gängige Praxis, z. B. MathWorks-PID-Block; hier nicht aus einer geöffneten Quelle zitiert **[L]**.)
- Vergleich **[N]** (Beispielglied aus 6.1, K_p = 0,5 1/K, T_i = 600 s, h_s = 1 s, Start 5 °C → 20 °C, Stellgröße anfangs lange gesättigt): ohne Anti-Windup Überschwingen bis **26,42 °C**; Rückrechnung mit Taw = T_i: 20,71 °C; **Klemmen: 20,00 °C** (kein Überschwingen). Alle drei enden bei 20,000000 °C, I = u_∞ = 0,3.
- **Empfehlung v1: Klemmen** (parameterfrei, robust bei Anfahren aus kaltem Zustand, das ist der Normalfall in Lehrszenen). Regelzustand (I, u) gehört zur Laufzeit, nicht ins Dokument; Rücksetzen beim Zurücksetzen der Szene; Integration in simulierter Zeit (Pause ändert nichts).

Bleibende Abweichung: Im Stationären ist dI/dt = 0 ⇒ e = 0, sofern u_∞ = (T_s − T_a)/(P R) ∈ (0, 1) (Heizung stark genug, T_s > T_a). Sonst bleibt der Regler in der Sättigung – der Test muss einen erreichbaren Sollwert wählen.

Analytisches Orakel **[H]**: Strecke K = P R (K je Stellgröße 1), Zeitkonstante τ; mit T_i = τ (Pol-Nullstellen-Kürzung) ist der geschlossene Kreis erster Ordnung mit τ_c = τ/(K_p K):
T(t) = T_a + (T_s − T_a)(1 − e^(−t/τ_c)), u(t) = (T_s − T_a)/K · [1 + (τ/τ_c − 1) e^(−t/τ_c)], gültig solange u(0) = K_p (T_s − T_a) ≤ 1 (keine Sättigung), Start im Gleichgewicht T = T_a, I = 0.
Zahlen **[N]** (Glied wie oben, K = 50 K, τ = 2500 s, K_p = 0,04 1/K, T_i = 2500 s → τ_c = 1250 s, u(0) = 0,6, u_∞ = 0,3): T(1250 s) = **14,4818 °C**, T(12 500 s) = 19,999319 °C. Diskrete Simulation (exakter Streckenschritt): h_s = 0,5 s → max. Abweichung 7,5·10⁻⁴ K; 5 s → 7,5·10⁻³ K; 50 s → 0,076 K; mit einem Abtastschritt Totzeit: 5 s → 0,029 K, 50 s → 0,30 K. Fehler ∝ h_s (Euler-Integrator des Reglers).

### 6.3 Einstellregeln und Standardwerte

SIMC-Regeln (Skogestad; [Vorlesungsfolien NTNU 2024](https://skoge.folk.ntnu.no/prosessregulering/lectures/2024/SiS6SIMC_tuning.pdf), dort auch „The delay θ includes any measurement delay“ **[Q]**) für Strecke k e^(−θs)/(τ₁ s + 1):
**K_c = (1/k) · τ₁/(τ_c + θ), τ_I = min(τ₁, 4(τ_c + θ))**, empfohlen τ_c = θ (straff) bis größer (ruhiger).
- k = P·R_eff (Temperaturhub bei voller Leistung am Sensor, K), τ₁ = dominante Zeitkonstante am Sensor, θ = effektive Totzeit = Wärmelaufzeit Quelle→Sensor (≈ L²/a für Leitung über die Strecke L **[S]**) + Sensorverzögerung (0–1 Bild) + halbe Abtastzeit (Halteglied ≈ h_s/2 **[L]**) → θ ≈ 1,5 Bilder simulierte Zeit + Wärmelaufzeit.
- Stabilitätsprobe **[N]**: Glied wie oben, Abtastung 50 s mit 1 Schritt Totzeit, T_i = τ: Stabilitätsgrenze K_p ≈ 0,98 1/K; SIMC mit θ = 75 s: K_p = 0,333 (Abstand Faktor 3). Bei 500 s: Grenze 0,109, SIMC 0,033.
- Thermische Strecken (Zeitkonstanten Minuten bis Stunden, Hub 10–50 K): **Standard K_p = 0,5 1/K (X_p = 2 K), T_i = 600 s [S]** – für das Beispielglied bei θ ≤ 25 s nach SIMC noch zulässig (K_c,max = 2500/(50·50) = 1,0). Die Werte an der Beispielszene „Haus mit geregelter Heizung“ prüfen; im Inspector K_p und T_i editierbar, Hinweis „bei Schwingen K_p halbieren, T_i verdoppeln“.

### 6.4 Sensorverzögerung und Abtastung (GPU: 0–1 Bild verspätet)

- Die Verzögerung ist in **simulierter** Zeit zu rechnen: θ_sim ≈ (1…2)·(Schritte je Bild × Δt). Bei ×1 (16,7 ms je Bild) belanglos; bei ×1000 ≈ 17–33 s; bei „max“ beliebig groß.
- Zweipunkt: Band wird um ≈ θ_sim·|dT/dt| überschritten (6.1). PI: θ_sim geht in die SIMC-Totzeit ein; zu großes θ_sim macht feste K_p/T_i instabil.
- Varianten: (A) **Regler je Bild auf der CPU** (ein Code für GPU- und CPU-Rechenwerk; Stellgröße als Skalar/Uniform je Quelle; Verzögerung 1–2 Bilder); (B) Regler im Löser je Superschritt (GPU: Sensorwert und Reglerzustand in einem kleinen Puffer, eigener Mini-Pass je Superschritt; CPU: in `CpuEngine`) – exakt, aber deutlich mehr Code in beiden Rechenwerken.
- **Empfehlung v1: (A) plus Zeitgrenze:** Sind Thermostate aktiv, wird die simulierte Zeit je Bild auf eine „Regler-Abtastzeit“ begrenzt (wie `radiationDtLimitAt`), Standard **h_s,max = 10 s [S]** (Beispielglied: Überschwingen ≈ 0,14–0,28 K bei Δ = 1 K; PI-Fehler < 0,03 K). Das begrenzt „max“ auf 600×Echtzeit bei 60 Bildern/s; für Tagesgänge (24 h in 2,4 min) ausreichend. (B) als Folgepunkt, falls schnellere Zeitraffer mit Regelung gebraucht werden.
- Energiebilanz: Die Quelle bucht u·P·Δt mit dem u, das im Bild tatsächlich wirkte (u ist je Bild konstant) – Bilanz bleibt exakt.
- Verteilte Strecke ≠ konzentriertes Glied: Sitzt der Sensor entfernt von der Quelle, kommt die Wärmelaufzeit hinzu; der Zweipunktregler überschreitet dann das Band auch bei idealer Abtastung. Für **Tests gegen die Formeln 6.1/6.2** eine Szene bauen, die konzentriert ist: gut leitender Block (Kupfer, λ = 394 W/(m·K), Kantenlänge L = 5 cm) mit Robin-Rand (h = 10 W/(m²K), `{ type: "robin" }` existiert) und Heizleistung im ganzen Block: Bi = h L/λ ≈ 1,3·10⁻³ → Abweichung vom konzentrierten Modell ~ Bi/3 ≈ 0,05 %. C = ρ c_p · Fläche, 1/R = h · (Länge der Robin-Ränder), je Meter Tiefe.
- Test „hält die Temperatur im Band“: Schranke = Band + θ_sim·|dT/dt|_max (aus 6.1), nicht das nackte Band.

---

## 7. Stoffwerte: solarer Absorptionsgrad α_s und Transmissionsgrad τ_s

Geöffnete Tabellen:
- **[C]** Çengel, *Heat and Mass Transfer*, Table A-19 „Solar radiative properties of materials“ (Quelle dort: Sharma & Sharma, Energy 14 (1989) 805–810) – [Appendix-PDF des Verlags](https://highered.mheducation.com/sites/dl/free/0073398187/1016975/Appendix1.pdf): α_s, ε(300 K), τ_s.
- **[E]** [Engineering ToolBox, Solar Radiation Absorbed by Materials](https://www.engineeringtoolbox.com/solar-radiation-absorbed-materials-d_1568.html) („approximated“).
- **[I]** [IES VE, Table 14 Solar Absorptivity](https://help.iesve.com/ve2021/table_14_solar_absorptivity.htm).
- **[G]** LBNL IGDB, Herstellermessungen (direkt-hemisphärisch, NFRC), [Peer-Review-Tabellen](https://windows.lbl.gov/sites/default/files/2025-03/new_style_tables_and_graphsv104.pdf): Klares Floatglas 4 / 6 / 10 mm: T_sol = 0,828 / 0,788 / 0,716, R_sol = 0,076 / 0,073 / 0,069 – **nur aus dem Suchergebnis-Auszug, die Zeilen habe ich im PDF nicht selbst gefunden**; sie werden aber durch die Fresnel/Bouguer-Rechnung in 3.4 mit einem einzigen K ≈ 25 m⁻¹ konsistent reproduziert **[N]**.

| Material (Bibliotheks-ID) | α_s Vorschlag | τ_s | Belege | ε_LW (zum Vergleich) |
|---|---|---|---|---|
| Kalk-Natron-Floatglas (`soda-lime-glass`) | **0,09** | **0,83** (ρ_s = 0,08; je Scheibe, Referenz 4 mm) | [G] 0,828/0,076; [C] Float 3,2 mm τ_s = 0,79, eisenarm 0,88 | 0,93 (Bibliothek) – langwellig opak |
| Borosilikat / Quarzglas | 0,02–0,05 **[S]** | 0,90 **[S]** | eisenarm [C] 0,88; n ≈ 1,47 → R ≈ 0,07 **[N-artig]** | 0,92–0,93 |
| Weiße Farbe (Anstrich; kein Bibliotheksmaterial, Oberflächeneigenschaft) | **0,26** (Acryl), 0,16 (Zinkoxid) | 0 | [C]; [E] 0,25–0,4 (andere Seite) | 0,90–0,93 |
| Schwarze Farbe | **0,97** | 0 | [C] 0,98 (Parsons Black); [E] „black matte“ 0,95 | 0,98 |
| Vollziegel rot (`clay-brick`) | **0,65** | 0 | [C] 0,63; [E] 0,68; [I] 0,55–0,7 | 0,93 |
| Beton (`concrete`), Porenbeton, Putz | **0,60** (Putz hell 0,4 **[S]**) | 0 | [C] 0,60; [E] 0,60; [I] Betonziegel 0,65, Kalkstein 0,3–0,5 | 0,88–0,92 |
| Aluminium blank (`aluminium`, Legierungen) | **0,10** (poliert 0,09 … 0,3 je nach Zustand) | 0 | [C] poliert 0,09, Folie 0,15, eloxiert 0,14; [E] poliert 0,30, eloxiert 0,15; [I] 0,2 | 0,03–0,09 (eloxiert 0,84) |
| Kupfer (`copper`) | **0,18** blank, 0,65 angelaufen | 0 | [E] poliert 0,18, angelaufen 0,64; [I] angelaufen 0,65 | 0,03–0,07 (oxidiert ~0,75 **[L]**) |
| Stahl/Edelstahl blank | 0,40 | 0 | [C] „mirror-finish“ 0,41; stark verrostet 0,89 | 0,05–0,16 |
| Verzinktes Blech | 0,65 neu, 0,80 bewittert | 0 | [C]; [E] 0,64; [I] 0,65 | 0,13 / 0,28 |
| Holz (`softwood-spruce`, `hardwood-oak`, `plywood`) | **0,60** | 0 | [C] „Wood“ 0,59 | 0,90 |
| Sand trocken (`dry-sand`), Sandstein | 0,52 (hell) … 0,73 (rot) | 0 | [C] | 0,82–0,86 |
| Granit | 0,55 | 0 | [I] roter Granit 0,55; [C] Stein hellrosa 0,65 | 0,87 |
| Eis/Schnee (`ice`) | 0,33 (Eiskörner), Neuschnee 0,13 | (0; klares Eis wäre durchlässig) | [C]; [E] 0,33 | 0,89 / 0,82 |
| Asphalt, Dachpappe | 0,90 | 0 | [E] 0,91 neu / 0,82 alt; [I] 0,9 | 0,90 **[L]** |
| Dämmstoffe (EPS weiß, Mineralwolle gelb), Kunststoffe, FR-4 | 0,3–0,6 **[S]**, keine Quelle | 0 | – | – |
| Plexiglas 3,2 mm (nicht in der Bibliothek) | 0,02 **[S]** | 0,90 | [C] | – |

Hinweise:
- α_s ist eine **Oberflächen**eigenschaft (Farbe, Oxidation, Schmutz) und streut stark: Ziegel 0,25 (weiß glasiert) … 0,9 (blau) [I]; „weiße“ bis „schwarze“ Farbe 0,16…0,98. Deshalb: Bibliothekswert als Standard, **je Material/Form überschreibbar** (wie `emissivity`), Standard für Unbekanntes `DEFAULT_SOLAR_ABSORPTANCE = 0,6` **[S]** (Beton/Ziegel/Holz liegen alle bei ≈ 0,6).
- Metalle: α_s > ε_LW (blankes Metall wird in der Sonne heiß: α_s/ε = 3–10 [C]); weiße Farbe: α_s ≪ ε – genau diese Effekte zeigt das Zwei-Band-Modell.
- **Glas:** langwellig undurchsichtig mit ε ≈ 0,84–0,93 (Task_16 bleibt unverändert: Glas ist dort ein Flächenstück), kurzwellig τ_s ≈ 0,83 je Scheibe. Die im Glas absorbierten ≈ 9 % erwärmen die Scheibe (Deposition entlang der Sehne). Treibhauseffekt = kurzwellig rein, langwellig über Radiosität/Leitung/Konvektion raus – ohne Zusatzcode.
- Mehrscheibenverglasung: jede gezeichnete Scheibe zählt einzeln (2 Scheiben: 0,83² = 0,69; reale Zweifachverglasung ohne Beschichtung T_sol ≈ 0,70 **[L]**, passt). Beschichtungen (Low-E, Sonnenschutz) über überschriebene τ_s/α_s und ε.

---

## (a) Empfehlung für v1

- **Sonnenstand:** NOAA/Meeus-Form (Abschnitt 1.2), geometrisch ohne Refraktion; Eingabe wahlweise Sonnenzeit + Breite oder UTC + Breite + Länge. Nicht die einfache Fourier-Form (bis 0,42° Fehler).
- **Projektion:** vertikaler Schnitt, Azimut ψ der +x-Achse; Profilwinkel β = atan2(sin h, cos h cos(A − ψ)); **G₂D = DNI·√(1 − cos²h sin²(A − ψ))**; h ≤ 0 → aus. Zusätzlich direkte Eingabe (β, G₂D).
- **Strahlen:** ein Strahl je Streifen, Leistung = G₂D × Streifenbreite; Streifengrenzen = projizierte Stück-Endpunkte (exakte Schatten), höchstens eine Zelle breit; `traceRay` gegen die Task_16-Stücke; Sonderfall Eintritt in Randfestkörper; Deposition am Fußabdruck; Ergebnis als temperaturunabhängiger B-Anteil; Konten absorbiert/transmittiert/reflektiert.
- **Material:** neue Felder `solarAbsorptance` (α_s) und `solarTransmittance` (τ_s, je Durchquerung; ρ_s = 1 − α_s − τ_s), überschreibbar; Glas 0,09/0,83; Standard 0,6/0.
- **Reflexion:** nur diffus, als kurzwellige Stoßfolge über die vorhandene Sichtfaktormatrix (nicht in die langwellige Radiosität mischen); Rest bei Abbruch absorbiert buchen. Spiegelnd, Brechung, winkelabhängige Verglasung: nach v1.
- **Tagesgang:** Sonnenstand je Bild aus `simTime`; S_c neu bei Δβ ≥ 0,5° (Genau 0,25°), dazwischen mit G₂D skalieren; Rechnung im vorhandenen Worker.
- **Thermostat:** Zweipunkt (Standard T_s = 20 °C, Δ = 1 K) und PI (u ∈ [0, 1], Klemmen als Anti-Windup, Standard K_p = 0,5 1/K, T_i = 600 s); Auswertung je Bild auf der CPU für beide Rechenwerke, simulierte Zeit je Bild bei aktivem Thermostat ≤ 10 s; Stellgröße u als Spalte im `SensorLog`.
- **Abweichungen vom Task-Text (Nutzer informieren):** (1) „Breitengrad“ allein genügt nur mit Sonnenzeit – für Uhrzeit kommt Länge/UTC-Versatz dazu; zusätzlich braucht die Projektion die Ausrichtung ψ der Schnittebene. (2) Reflexion in v1 nur diffus (Task ließ „diffus/spiegelnd“ offen). (3) Transmission je Körperdurchquerung statt Beer-Lambert. (4) Zeitraffergrenze bei aktivem Thermostat.

## (b) Testorakel (Zahlen)

1. Sonnenstand, 5 Fälle (Abschnitt 1.4), Schranke 0,05°: z. B. Berlin 2026-06-21 10:00 UTC → h = 58,146692°, A = 149,363263°; Golden 2003-10-17 19:30:30 UTC → 39,872046° / 194,340241°; München 2026-12-21 11:00 UTC → 18,377703° / 177,161411°; (40; −105) 2026-03-20 15:00 UTC → 21,189282° / 108,976928°; Sydney 2026-09-01 03:00 UTC → 45,120589° / 337,000234°.
2. Projektion: h = 30°, A − ψ = 60°, DNI = 800 → β = 49,1066°, G₂D = 529,150 W/m²; waagrecht 400,000, Wand +x 346,410, Wand −x 0 W/m². h ≤ 0 → 0.
3. Klarer Himmel (falls umgesetzt): h = 30° → AM = 1,9943, DNI = 765,5 W/m².
4. Eintrittsleistung: W = 4 m, H = 3 m, β = 30°, G = 1000 → P_in = 4598,076 W/m; leere Szene: alles transmittiert.
5. Bilanz |P_in − (abs + trans + refl)|/P_in < 1e-10 (gefordert 1e-4) für 64²/128²/256² und Gebiet ×1/×2.
6. Schatten: Block 1 m hoch, β = 30° → Schattenlänge 1,732051 m; Zellen im Schatten S_c = 0 exakt; beleuchteter Boden α_s G sin β je m; Block fängt G (b sin β + h_B cos β).
7. Geneigte Platte: G = 1000, w = 0,5 m, θ = 60°, α_s = 0,6 → 150,000 W/m absorbiert, 100,000 reflektiert aus dem Gebiet.
8. Glas vor schwarzem Absorber (senkrecht): 0,09 / 0,83 / 0,08 · G w; zwei Scheiben: Absorber 0,6889 G w.
9. Diffuse Stöße, senkrechte Streifen (F = 0,292893), α = 0,5, P = 100 W/m auf Streifen 1: Streifen 1 = 51,0958, Streifen 2 = 7,4828, entwichen 41,4214 W/m (Toleranz 1 % der Zusatzterme wegen Strahlen-F).
10. Zweipunkt am konzentrierten Glied (τ = 2500 s, T_a = 5, T_∞ = 55, T_s = 20, Δ = 1): t_ein = 71,433 s, t_aus = 166,728 s, Periode 238,162 s, D = 0,29994; mit Abtastung h_s: Überschwingen ≤ (T_∞ − T_hi)(1 − e^(−h_s/τ)) (10 s: 0,138 K).
11. PI unsaturiert (K = 50 K, τ = 2500 s, K_p = 0,04, T_i = 2500 s): T(t) = 5 + 15 (1 − e^(−t/1250 s)); T(1250 s) = 14,4818 °C; Endwert 20 °C (|e| < 1e-3 K nach 10 τ_c); Abweichung ∝ h_s (5 s: < 0,01 K ohne, < 0,03 K mit einem Schritt Totzeit).
12. PI gesättigt (K_p = 0,5, T_i = 600 s, Start 5 °C): mit Klemmen max T ≤ 20,00 °C (+ Toleranz), ohne Anti-Windup 26,42 °C (Negativkontrolle), Endwert 20 °C, I_∞ = u_∞ = 0,3.
13. Glasformel (nur falls Winkelkorrektur umgesetzt): n = 1,526, K = 4 m⁻¹, L = 2 mm: τ(0) = 0,949016, τ(60°) = 0,897772 (Einzelgrenzflächen-Form PVPMC); Scheibe K = 24 m⁻¹, 4 mm: T(0) = 0,833, T(60°) = 0,747.

## (c) Offene Zweifel

- **Meeus-Koeffizienten** (Schritte 3–10) habe ich aus dem Gedächtnis des NOAA-Tabellenblatts notiert; das NOAA-PDF enthält nur die Fourier-Form. Bestätigt sind sie indirekt: fünf unabhängige Referenzfälle auf ≤ 0,004° **[N]**.
- **USNO-Werte**: `hc` ist die geometrische (unkorrigierte) Höhe; Parallaxe 0,002° und Refraktion sind getrennt ausgewiesen. Der NREL-Fall bestätigt die Lesart (e0 ohne Refraktion passt auf 0,0001°).
- **LBNL-Glaswerte** nur aus dem Suchauszug (s. Abschnitt 7); Çengel nennt für 3,2-mm-Float 0,79 – Floatglas streut mit dem Eisengehalt (0,79–0,88). 0,83 ist ein mittlerer Wert, kein Normwert.
- **Diffus durch Glas** (Abschnitt 4): reflektiertes Licht, das von innen auf eine Scheibe trifft, wird mit τ_s als verloren gebucht; vom Boden draußen reflektiertes Licht gelangt nicht in den Raum. Fehler zweiter Ordnung, konservativ; sauber wäre eine eigene kurzwellige Sichtfaktormatrix mit durchsichtigem Glas.
- **Gebietsränder und Sonne:** Direktstrahlung verlässt die Szene an jedem Rand, auch an „reflektierenden“ (Symmetrie-)Seiten; in der Stoßfolge reflektieren diese dagegen. Konsequenter wäre ein Spiegel an Symmetrieseiten – offen.
- **Je-Durchquerung-Modell** schwächt Strahlen, die nur eine Ecke einer Scheibe streifen, voll; dicke transparente Körper (Wasser, Glasblock) werden falsch (keine Dickenabhängigkeit). Winkelabhängigkeit fehlt (ab ≈ 60° Einfall > 10 % Fehler).
- **Ereignis-Streifen** setzen voraus, dass `traceRay` für Strahlen knapp neben Eckpunkten robust ist (BACK_PENALTY, deckungsgleiche Kanten, `resolveLeak`). Falls nicht: gleichmäßige Streifen mit w = ¼ Zelle (Bilanz bleibt exakt, Schattenkante ± w/2).
- **Standardwerte** K_p = 0,5 1/K, T_i = 600 s, h_s,max = 10 s, Δβ = 0,5° und DEFAULT_SOLAR_ABSORPTANCE = 0,6 sind Schätzungen; an der Beispielszene prüfen. Die halbe Abtastzeit als Totzeit und θ ≈ L²/a sind Lehrbuch-/Faustwerte.
- **Klemmen als Anti-Windup** ist nicht aus einer geöffneten Quelle belegt (nur Rückrechnung, Åström & Murray); der Vergleich stammt aus eigener Simulation an einem Glied erster Ordnung.
- **Diffuse Himmelsstrahlung** fehlt (Nicht-Ziel): an klaren Tagen ≈ 10 % der Direktstrahlung ([PVEducation](https://www.pveducation.org/pvcdrom/properties-of-sunlight/air-mass)), bei Bewölkung dominant – Nordfassaden und Schattenflächen erhalten in v1 nichts.
- **Kopplung ohne Flächenstrahlung:** Ob das Strahlungsmodell (Stücke, F) auch bei abgeschalteter langwelliger Strahlung gebaut werden soll, ist eine Architekturentscheidung der Umsetzung.

## Quellen (geöffnet)

- NOAA GML: [General Solar Position Calculations (PDF)](https://gml.noaa.gov/grad/solcalc/solareqns.PDF), [Calculation Details](https://gml.noaa.gov/grad/solcalc/calcdetails.html)
- Reda & Andreas, Solar position algorithm for solar radiation applications, Solar Energy 76 (2004), [DOI 10.1016/j.solener.2003.12.003](https://doi.org/10.1016/j.solener.2003.12.003); Beispielwerte: [pvlib tests/test_spa.py](https://github.com/pvlib/pvlib-python/blob/main/tests/test_spa.py)
- U.S. Naval Observatory, Astronomical Applications API (celnav): [Beispielabfrage](https://aa.usno.navy.mil/api/celnav?date=2026-06-21&time=10:00:00&coords=52.52,13.405)
- Energy2D: [PhotonSolver2D.java](https://github.com/Institute-for-Future-Intelligence/multiphysics/blob/master/energy2d/src/org/energy2d/model/PhotonSolver2D.java), [Issue #4](https://github.com/Institute-for-Future-Intelligence/multiphysics/issues/4)
- Sandia PVPMC: [Physical IAM Model](https://pvpmc.sandia.gov/modeling-guide/1-weather-design-inputs/shading-soiling-and-reflection-losses/incident-angle-reflection-losses/physical-iam-model/); [pvlib.iam.physical](https://pvlib-python.readthedocs.io/en/latest/reference/generated/pvlib.iam.physical.html); [pvlib.shading.projected_solar_zenith_angle](https://pvlib-python.readthedocs.io/en/stable/reference/generated/pvlib.shading.projected_solar_zenith_angle.html)
- PVEducation: [Air Mass](https://www.pveducation.org/pvcdrom/properties-of-sunlight/air-mass)
- Çengel, Table A-19: [Appendix 1 (PDF)](https://highered.mheducation.com/sites/dl/free/0073398187/1016975/Appendix1.pdf); [Engineering ToolBox](https://www.engineeringtoolbox.com/solar-radiation-absorbed-materials-d_1568.html); [IES VE Table 14](https://help.iesve.com/ve2021/table_14_solar_absorptivity.htm); LBNL IGDB [Peer-Review-Tabellen](https://windows.lbl.gov/sites/default/files/2025-03/new_style_tables_and_graphsv104.pdf) (nur Suchauszug)
- Åström & Murray, Feedback Systems, 2. Aufl., Kap. 11 PID Control: [PDF](https://www.cds.caltech.edu/~murray/books/AM08/pdf/fbs-pid_24Jul2020.pdf)
- Skogestad, SIMC-Regeln: [Vorlesungsfolien 2024](https://skoge.folk.ntnu.no/prosessregulering/lectures/2024/SiS6SIMC_tuning.pdf)

Eigene Nachrechnungen der Recherche (f64, Node; nicht im Repository): Sonnenstand gegen Referenzen, Glasformeln, Zweipunkt- und PI-Orakel. Die Tests in `tests/` prüfen gegen die Zahlen dieser Aufarbeitung.

## 8. Umsetzungsentscheidungen (Task_17)

- **Szene:** `scene.sun` (optional): Art „angle“ (Profilwinkel β in rad von +x gegen den Uhrzeigersinn, 0 < β < π; G₂D in W/m²) oder „location“ (Start UTC als ISO-Zeit, Breite/Länge in rad, Azimut ψ der +x-Achse in rad, DNI in W/m², Tagesgang an/aus). Sonnenzeit-Eingabe entfällt in v1 (UTC + Länge deckt sie ab; die UI zeigt h, A, β, G₂D).
- **Material:** `solarAbsorptance` α_s, `solarTransmittance` τ_s (0…1, α_s + τ_s ≤ 1), Auflösung wie ε (eigener Wert → unverändertes Bibliotheksmaterial → Standard 0,6 bzw. 0). Bibliothekswerte nach Abschnitt 7 nur, wo belegt.
- **Strahlverfolgung:** Ereignis-Streifen (3.2 c), höchstens eine Zelle breit, Deposition am Trefferpunkt; Glas: Durchgang je zusammenhängendem Körper (3.4), Weg im Glas per Materialabtastung (½ Zelle) bis zum Austritt, Absorption gleichmäßig entlang der Sehne; trifft der Strahl hinter dem Glas direkt einen undurchsichtigen Körper, wird dort α_s absorbiert und der Rest diffus am Eintrittsstück des Glases reflektiert (Näherung). Diffuse Reflexion als kurzwellige Stoßfolge über die Sichtfaktoren aus Task_16 (Abschnitt 4), Rest bei Abbruch absorbiert. Gerechnet im Strahlungs-Worker; das Strahlungsmodell (Stücke, F) wird gebaut, sobald Strahlung **oder** Sonne in der Szene ist (ohne Flächenstrahlung mit Randart „Umgebung“ ringsum; die langwellige Radiosität läuft dann nicht).
- **Dynamische Zellquellen:** Flächenstrahlung (A, B), Sonne (B = S_c · G₂D/G₂D,berechnet) und Thermostate ((u − 1)·q·V der geregelten Wärmequelle; die statische Quelle bleibt im Problem) laufen gemeinsam über den Zellbereich des Randpuffers (Task_16). Ein GPU-Kernel `combine` schreibt je Bild alle Zellen; der Bilanzterm `supplied.radiation` umfasst damit alle dynamischen Zellquellen (Strahlung, Sonne, Regelkorrektur) – die Gesamtbilanz bleibt exakt.
- **Thermostat:** am Rollentyp „Wärmequelle“ (`role.thermostat`: Sensor-ID, Art „onOff“ mit Schaltdifferenz oder „pi“ mit K_p, T_i, Sollwert in K). Regler je Bild auf der CPU (`ThermostatController`, gleicher Code für GPU- und CPU-Modus; im CPU-Modus im Worker mit den Sensorwerten des Bilds), Stellgröße u je Bild konstant, simulierte Zeit je Bild ≤ 10 s, solange ein Thermostat aktiv ist; Anti-Windup durch Klemmen. Stellgröße u im Messbereich (Block „Thermostate“); **Abweichung:** nicht als Kurve im Graphen (zwei Achsen belegt).
- **Tagesgang:** Sonnenstand je Bild aus der simulierten Zeit; Neuberechnung der Deposition bei |Δβ| ≥ 0,5° (Genau 0,25°), dazwischen Skalierung mit G₂D. Simulierte Zeit je Bild ≤ 120 s (Genau 60 s), solange der Tagesgang läuft.
- **Zeitgrenzen kürzen die Schrittlänge:** Die Grenzen je Bild (Strahlung, Thermostat, Sonne) begrenzen nicht nur die Schrittzahl, sondern über `limitedStep` auch die Länge eines einzelnen Schritts (sonst RKL2-Superschritte von Stunden bei groben Gittern).
- **Befund Konvektion (Task_14-Nachbesserung):** Ruhende Luft mit großem Temperaturunterschied explodierte im ersten langen Schritt (CFL greift ohne Strömung nicht). Zusätzliches Beschleunigungskriterium Δt ≤ √(CFL·h/|a|max), Auftrieb vor der CFL-Reduktion (`force_buoy`, f64 `coupledTimeStep`); Test `tests/unit/sim/ref/convection-start.test.ts`.
- **„Stationär lösen“** ist mit Sonne oder Thermostat gesperrt (zeitabhängig bzw. nicht linear).
