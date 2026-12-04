# Task_37 – Wärmestromsensor für alle Übertragungsarten

Aufarbeitung zu Task_37 (Lücke L17 aus dem Energy2D-Funktionsabgleich, Task_28). Die Herleitung stützt sich auf die eigenen Schemata von Task_04, Task_14 und Task_16; Energy2D-Quelltext wurde nicht verwendet.

## 1. Was der Sensor misst

Eine Linie mit der Normale n misst den Wärmestrom je Meter Tiefe (W/m), der in Richtung n durch sie hindurchgeht:

Q = Q_Leitung + Q_Enthalpie + Q_Strahlung.

- **Leitung** ist unverändert seit Task_09: Die Flächenflüsse des FV-Schemas werden bilinear an M Stützstellen interpoliert und mit der Mittelpunktregel summiert.
- **Enthalpiestrom** ist ρc_p·u·(T − T_ref)·n, integriert über die Linie. Grundlage sind dieselben Flächen wie im Löser: die advektiven Flächenströme ρc_p·F·T_Fläche aus Task_14 (MUSCL/van Leer; einströmend T_ein, ausströmend T_p), um ρc_p·F·T_ref verschoben und durch die Flächenlänge geteilt. Gelesen wird mit derselben Interpolation und an denselben Stützstellen wie bei der Leitung. Für T_ref gilt die Bezugstemperatur des Lösers (Annahme des Tasks: wie in der Bilanz). Bei einer geschlossenen Linie fällt der T_ref-Anteil heraus, weil die Strömung diskret divergenzfrei ist. Bei einer offenen Linie hängt der Enthalpiestrom von T_ref ab; das ist physikalisch so, und die Doku erwähnt es.
- **Strahlung**: Im Modell von Task_16 tauschen die Flächenstücke i und j netto e_ij·(J_i − J_j) aus, mit der symmetrischen Austauschlänge e_ij = ℓ_i·F_ij. Die Linie zählt jedes Paar, dessen Verbindungsstrecke der Mittelpunkte sie kreuzt, mit dem Vorzeichen von (P_j − P_i)·n. Das ergibt je Linie feste Gewichte w_i (in m), sodass Q_Strahlung = Σ w_i·J_i gilt. Die Gewichte werden beim Übersetzen des Sensorprogramms einmal berechnet und je Modell zwischengespeichert. Pro Bild bleibt nur ein Skalarprodukt übrig.

## 2. Warum ein geschlossener Linienzug die Bilanz schließt

- **Leitung und Enthalpie:** Eine Linie auf Zellflächen erhält bei der Mittelpunktregel mit 2 Stützstellen je Zelle jede Flächengröße mit dem Gewicht 1. Das gilt exakt, wenn die Linie von Rand zu Rand reicht, oder wenn die Flüsse an den Linienenden verschwinden (z. B. an adiabaten Wänden). Dann ist die Summe der Linien gleich der Summe der Zellbilanzen (netHeatInflow + advectionRate) im Inneren minus den Quellen. Abgesehen von Rundung gilt das exakt.
- **Strahlung:** −Σ_{i innen}(J_i − H_i)·ℓ_i = Σ_{i innen, j außen} e_ij·(J_j − J_i). Paare, die beide innen liegen, heben sich auf (e ist symmetrisch, Zeilensumme 1). Ein konvexer Linienzug wird von jedem Paar innen/außen genau einmal gekreuzt. Läuft eine Verbindungsstrecke durch eine Ecke, entscheidet für beide Linien die gleiche Regel „Kreuzprodukt > 0“; so zählt auch ein solches Paar genau einmal. Fallen die Ecken nicht exakt zusammen (Rundung der Lage), können einzelne Paare mit Strecke genau durch die Ecke fehlen. Praktisch ist das vernachlässigbar.
- **Grenzen:** Die Sonne (Task_17) liefert Direktstrahlung als Zellquelle entlang der Strahlen; die Linie zählt diesen Anteil nicht mit. Ebenso fehlen die Außenflächen eines Randes „Umgebung“, die direkt an Randzellen wirken; sie liegen nie im Inneren. Im CPU-Modus gibt es keine Strömung, also auch keinen Enthalpiestrom.

## 3. GPU

Ein zweiter Pass `sensor-parts.wgsl` rechnet mit einer Arbeitsgruppe je Sensor. Er liest θ (hi + lo), die Volumenströme der Kopplung (`conv-flux`), die Radiosität J und die Gewichte. Die Formeln sind dieselben wie in f64 (MUSCL wie `convection.wgsl`). Die Ergebnisse gehen in denselben Staging-Puffer wie die Sensorwerte. Ohne Strömung und ohne Strahlung entfällt der Pass, und die Werte bleiben unverändert.

## 4. Testorakel

| Fall | Orakel | Kriterium |
|---|---|---|
| Poiseuille-Kanal, T gleichförmig | ρc_p·(T − T_ref)·Ū·H | relativer Fehler ≤ 1/(2 ny²) (Mittelpunktregel des Profils) |
| Kontrollvolumen aus vier Linien (Leitung, Advektion, Quelle) | Σ Zellbilanzen im Inneren | 1e-9 relativ |
| Kontrollvolumen um einen strahlenden Körper | Σ Strahlungsquellen B der Zellen innen | 1e-9 relativ |
| Linie über die ganze Höhe | Nettostrahlung in die rechte Hälfte | 1e-9 relativ |
| reine Leitung | Wert wie bisher (bitgleich) | gleich |
| GPU ↔ f64 | f64-Referenz | 1e-4 relativ |

## 5. Entscheidungen (per Delegation)

- Der Sensorwert ist ab jetzt die Summe aller Anteile; bei reiner Leitung bleibt er bitgleich. Die Anteile stehen in der Liste (Zeile unter dem Sensor, nur wenn Strömung oder Strahlung beitragen), in der API (`sensors.read` → `parts`), im Verlauf (`<ID>.conduction/.advection/.radiation`) und in der CSV (nur mit Beiträgen von Strömung oder Strahlung).
- Der Graph zeigt weiterhin die Summe. Eigene Kurven je Anteil würden den Graphen überladen; sie bleiben ein offener Punkt.
- Die Sonne zählt nicht zum Strahlungsanteil (siehe 2.); auch das bleibt ein offener Punkt.
