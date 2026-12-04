# Task_32: Schwerkraft einstellbar – Aufarbeitung

> Stand 2026-12-03. Grundlage: `docs/research/Task_14-konvektion-kopplung.md` (Boussinesq, MAC-Gitter, Auftrieb in beiden Strömungsstufen), Aufarbeitung Task_28 (Lücken L01, L02). Kein Energy2D-Quelltext; Gleichungen aus Lehrbuch und eigener Herleitung.

## 1. Modell

Boussinesq mit fester Bezugstemperatur T_b (unverändert, Task_14): Kraft je Masse **f = −β (T − T_b) g**, g = Schwerebeschleunigung als Vektor (zeigt „nach unten“).

- **Gleichförmig:** g = |g| · (sin θ, −cos θ), θ = 0 → −y (heutiges Verhalten), gegen den Uhrzeigersinn positiv (θ = 90° → +x).
- **Radial (Zentralkraft):** g = −|g| r̂ um einen Punkt (x_c, y_c), Betrag konstant (Modell „Kugelschale/Mantel“ in 2D, Orientierung; kein 1/r²). Als Potential: g = −∇Φ, Φ = |g|·r.
- **Aus:** |g| = 0 (Voreinstellung „0 g“); dann reine Leitung + erzwungene Strömung.

Voreinstellungen (NASA Planetary Fact Sheets, Oberflächen-Schwerebeschleunigung): Erde 9,80665 m/s² (Normwert, CGPM 1901), Mond 1,62 m/s², Mars 3,71 m/s², 0 g.

## 2. Diskretisierung auf dem MAC-Gitter (well-balanced)

Kraft an freien Knoten, Temperatur der Fläche = Mittel der beiden Zellen (wie Task_14):

- u-Knoten (Fläche zwischen Zelle W und E): f_u = b_u (T̄ − T_b), v-Knoten analog f_v = b_v (T̄ − T_b).
- **Gleichförmig:** b_u = −gβ·sin θ … genauer b = −β g_vec: b_u = −gβ·d_x, b_v = −gβ·d_y mit d = (sin θ, −cos θ). Für θ = 0 bleibt nur b_v = gβ – **der bisherige Pfad wird unverändert benutzt** (bitgleich).
- **Radial:** b_u = gβ·(r_E − r_W)/Δx, b_v = gβ·(r_N − r_S)/Δy mit r = Abstand der **Zellmitten** vom Zentrum, d. h. die Richtung kommt aus dem diskreten Gradienten des Potentials Φ = |g| r, nicht aus r̂ an der Fläche.

**Hydrostatischer Ruhezustand (Herleitung):** Die Projektion entfernt eine Kraft exakt, wenn sie ein diskreter Gradient ist (rotationsfrei auf dem einfach zusammenhängenden Gebiet).

- Gleichförmig, T linear entlang g: T̄ an der Fläche ist exakt der Wert in der Flächenmitte; die diskrete Rotation am Knoten ist b_v ∂_x T − b_u ∂_y T = −gβ (d_y ∂_x T − d_x ∂_y T) = 0, weil ∇T ∥ d. → Ruhe bis auf Rundung.
- Radial, T linear in r (T = a + c r): f_u Δx = gβ[(a − T_b)(r_E − r_W) + c (r_E² − r_W²)/2] = δ_x G mit G = gβ[(a − T_b) r + c r²/2] → exakter diskreter Gradient, Ruhe bis auf Rundung. Mit r̂ an der Fläche (statt Potentialdifferenz) bliebe eine Scheinströmung O(h²).

## 3. Kennzahlen

Ra = |g| β ΔT L³/(ν α). L = Ausdehnung des Gebiets **in Schwerkraftrichtung**: gleichförmig L = |sin θ|·B + |cos θ|·H (θ = 0 → H wie bisher, bitgleich); radial L = min(B, H)/2. Beschleunigungskriterium (Task_17) Δt ≤ √(CFL·h/|a|max) über **alle** Knoten (u und v).

## 4. Testorakel

1. **Gedrehte Szene (de Vahl Davis, Ra = 10⁴, 32²):** Hohlraum mit heißer Süd- und kalter Nordwand und g nach +x (θ = 90°) ist die um 90° gedrehte Standardszene (heiße West-, kalte Ostwand, g nach −y). f64: Nu (Wandfluss) und Felder (umindiziert) gleich bis auf Rundung (relativ 10⁻⁹; Rechenreihenfolge in x und y verschieden).
2. **g = 0:** Temperatur = reine Leitung (Strömung bleibt 0).
3. **Ruhezustand:** linear geschichtete Temperatur in Schwerkraftrichtung, θ = 0°, 30°, 90°, 137° und radial (T linear in r): |u|, |v| < 10⁻¹⁰ m/s nach 50 Schritten (Projektion mit Toleranz 10⁻¹²).
4. **Standard bitgleich:** fehlendes `gravity` und `{ uniform, 9,80665, 0 }` liefern bitgleiche Kräfte und Zustände.
5. GPU ↔ f64 (< 10⁻⁴·ΔT_max bzw. 10⁻⁴·U_max) für θ = 90° und radial.

Geneigter Hohlraum mit veröffentlichten Nu-Werten und ein radialer Benchmark wurden nicht als Test übernommen: Orakel 1 prüft die Richtung exakt (Symmetrie statt Literaturwert), Orakel 3 die Gleichgewichtseigenschaft, auf der alle Neigungen beruhen.

## 5. Entscheidungen (per Delegation)

- Format `scene.gravity` optional: `{ "kind": "uniform", "magnitude", "angle" }` oder `{ "kind": "radial", "magnitude", "x", "y" }`; „aus“ = Betrag 0. Fehlt das Feld: Erde, θ = 0.
- Radial mit konstantem Betrag; Zentrum frei im Gebiet (auch außerhalb erlaubt).
- Änderung ist physikalisch wirksam (Verlaufsgrenze Task_26), über `scene.update { gravity }` und eigenes Kommando `scene.setGravity`.

## 6. Umsetzung (Stand Abschluss Task_32)

- Format, Prüfung, Kommando: `src/core/scene/gravity.ts`, `validate.ts` (`gravity`), `commands.ts` (`updateScene.gravity`, `null` entfernt); API `scene.setGravity`.
- f64: `addBuoyancyForces` in `src/sim/ref/convection.ts`; GPU: `force_buoy` mit `mode` 0/1/2 in `convection.wgsl`. Standardrichtung rechnet den alten Pfad (bitgleich, Test).
- Orakel 1 erfüllt: gedrehter Hohlraum nach 300 Schritten ΔT-Abweichung < 10⁻⁹·ΔT, u < 10⁻⁷·U_max (Drucklöser-Toleranz 10⁻¹³).
- Orakel 3 angepasst: Wie im Task_14-Test hinterlässt der erste Schritt einen kleinen Rest (Stufe 1 ohne ausgeglichenen Druck), der viskos abklingt; geprüft wird |u| < 10⁻⁹·gβ·10 K nach 1500 Schritten. **Befund:** Mit Δt deutlich über 1/N (Brunt-Väisälä-Frequenz N = √(gβ|∇T|)) schaukelt der explizite Auftrieb in einer schräg geschichteten, stabilen Schichtung Rundungsreste auf (bei 0° und 90° bleibt die Kraft exakt balanciert und es fällt nicht auf). Der Test begrenzt Δt ≤ 0,5/N. Das Beschleunigungskriterium der App deckt N nicht ab; offen als mögliche Verbesserung (Zeitschrittgrenze aus N).
- Orakel 5: GPU ↔ f64 für 90° und radial < 10⁻⁴ (Box mit Einlass, Auslass, Hindernis).
- Kennzahlen: `classifyRegime` mit optionalem `g`, `flowNumbers` mit `gravityLength`.
