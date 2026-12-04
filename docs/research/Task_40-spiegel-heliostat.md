# Task_40: Spiegelnde Reflexion, Heliostaten, Photovoltaik

Aufarbeitung zu Task_40 (Lücken L11, L12 aus [Task_28](Task_28-energy2d-funktionsabgleich.md)). Eigene Herleitung,
kein Energy2D-Quelltext. Baut auf dem Sonnenlöser aus [Task_17](Task_17-sonne-thermostat.md) auf
(`src/sim/sun/beam.ts`: Parallelbündel in Ereignis-Streifen, Glas, diffuse Reflexion über Sichtfaktoren).

## 1. Modell

**Spiegelnder Anteil.** Neues Materialfeld `solarSpecular` = s ∈ [0, 1]: Anteil der solaren Reflexion
ρ_s = 1 − α_s − τ_s, der gerichtet (Einfallswinkel = Ausfallswinkel) zurückgeht; 1 − s bleibt diffus wie bisher.
Fehlt das Feld: s = 0, also bitgleich zu Task_17. Gilt nur für undurchsichtige Oberflächen (τ_s = 0); Glas bleibt
diffus (Brechung ist Nicht-Ziel, F5).

**Reflexionsgesetz.** Richtung d, Flächennormale n (nach außen, d·n < 0): d′ = d − 2(d·n)n. Die Strahlleistung P
des Streifens teilt sich an der Fläche in α P (absorbiert), s ρ P (gerichtet weiter), (1 − s) ρ P (diffus, Stoßfolge
der Sichtfaktoren). Der gerichtete Teil läuft als neuer Strahl vom Auftreffpunkt weiter (Mehrfachreflexion).

**Abbruch.** Jede Reflexion multipliziert P mit s ρ ≤ 1. Höchstens 64 gerichtete Reflexionen je Streifen; ein Rest
(nur bei s ρ = 1 zwischen parallelen Spiegeln möglich) wird als „verlässt das Gebiet“ gebucht. Die Bilanz
eingestrahlt = absorbiert + transmittiert + reflektiert (+ elektrisch) bleibt damit exakt (< 1e-10).

**Ablage nach Reflexion.** Der erste Treffer legt die Leistung wie bisher exakt auf den Fußabdruck des Streifens.
Nach einer Reflexion ist die Streifenbreite an gekrümmten Spiegeln nicht mehr konstant; die Leistung wird am
Auftreffpunkt (½ Zelle im Körper) abgelegt. Fehler: Lage innerhalb einer Zelle, Summe exakt.

**Gekrümmte Spiegel.** Die Umrisse sind Polygone aus Flächenstücken (Länge ≈ 2–4 Zellen, Task_16); die Normale ist
je Stück konstant. Der Winkelfehler an einer Parabel y = x²/(4f) ist höchstens der halbe Knickwinkel zwischen
Stücken, ≈ ℓ/(2R) mit Krümmungsradius R ≥ 2f; die Brennfleckbreite wächst um ≈ 2f·ℓ/(2R) ≤ ℓ/2. **Orakel:**
Parabel konzentriert parallel einfallendes Licht in einen Absorber am Brennpunkt (Radius einige Stücklängen),
Anteil > 95 %.

## 2. Heliostat

Ein Heliostat ist eine Form mit Feld `heliostat: { x, y }` (Zielpunkt, m). Die spiegelnde Fläche richtet sich so
aus, dass die Sonne den Zielpunkt trifft: Normale = Winkelhalbierende der Richtungen zur Sonne ŝ = (cos β, sin β)
und zum Ziel t̂ = (Z − M)/|Z − M| (M = Mitte der Form):

  n = (ŝ + t̂)/|ŝ + t̂|.

Damit gilt d′ = −ŝ − 2(−ŝ·n)n = t̂ (Beweis: Spiegelung von −ŝ an der Ebene ⊥ n ergibt t̂, da n die Halbierende
ist). **Orakel:** Winkel(n, ŝ) = Winkel(n, t̂); reflektierter Strahl trifft das Ziel.

**Entscheidung per Delegation – optische Nachführung.** Die Lage der Form (Rasterung, Wärmeleitung) bleibt fest;
nachgeführt wird nur die spiegelnde Normale an den Flächenstücken dieser Form (Strahlen von der Rückseite,
d·n ≥ 0, werden nur diffus reflektiert). Grund: Die echte Drehung änderte bei jedem Sonnenstand die Rasterung und
setzte die Bilanz zurück; für dünne Spiegelplatten ist der Unterschied der Leitungsgeometrie vernachlässigbar.
Nachführung im Tagesgang: Die Ablage wird wie bisher bei Änderung des Profilwinkels neu gerechnet (Task_17).
Im Feld zeigt eine Linie die aktuelle Spiegelebene.

## 3. Photovoltaik

Formfeld `photovoltaic: { efficiency: η }` (0…1): Vom absorbierten Sonnenlicht α P wird η α P als elektrische
Leistung entnommen und nicht als Wärme abgelegt (Bilanzposten „Photovoltaik“, je Einheits-Bestrahlungsstärke
`electric` in W/m, mal G₂D). Temperaturabhängigkeit des Wirkungsgrads: nicht modelliert (Hinweis).
**Orakel:** schwarze Platte (α = 1), η = 0,2: Wärme 0,8·Projektion, elektrisch 0,2·Projektion, Bilanz exakt.

## 4. Testorakel

| Test | Orakel |
| --- | --- |
| Ebener Spiegel (gekippt um 22,5°, Sonne senkrecht) | Strahl unter 45°, Leistung = Projektion des Spiegels auf schwarzem Ziel (Bildquelle), Lage des Flecks |
| Parabel | > 95 % der Aperturleistung im Brennpunkt-Absorber |
| Heliostat | n = Winkelhalbierende; Ziel erhält die abgefangene Leistung |
| Bilanz | < 1e-10 mit Mehrfachreflexion, Glas, Photovoltaik |
| Bestand | ohne neue Felder bitgleich (Task_17-Tests unverändert) |
