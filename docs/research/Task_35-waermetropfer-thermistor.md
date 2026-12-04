# Task_35 – Wärmetropfer, Thermistor und Zeitprofile – Aufarbeitung

Wann lesen: bevor der Wärmetropfer, temperaturabhängige Heizleistung (Thermistor), Zeitprofile von Heizleistung oder fester Temperatur oder die Behandlung dieser Quellen in Zeitschritten, „stationär lösen“ und der Energiebilanz geändert werden.

Recherche: im Hauptlauf (kleiner Umfang, Lücken L09/L15 aus `Task_28-energy2d-funktionsabgleich.md`). Kennzeichnung: **[H]** = eigene Herleitung, **[N]** = selbst numerisch nachgerechnet, **[L]** = Lehrbuchwissen ohne geöffnete Quelle, **[BA]** = öffentliche Beschreibung (Energy2D-Modellseiten, über Task_28), kein Quelltext.

Stand: 2026-12-04. Freigabe: Empfehlungen per Delegation übernommen (Nutzer, 2026-12-03).

## 1. Thermistor-Kennlinie

| Modell | Gleichung | Einordnung |
|---|---|---|
| **linear (gewählt)** | P(T) = P₀ · max(0, 1 + α (T − T₀)) | So beschreibt Energy2D seine Thermistoren: Temperaturkoeffizient und Bezugstemperatur **[BA]**. Lehrbuchnah für kleine Temperaturbereiche **[L]**; die Begrenzung ≥ 0 verhindert, dass eine Heizung bei großer Abweichung zur Kühlung wird. |
| β-Modell | R(T) = R₀ · exp(β (1/T − 1/T₀)), P = U²/R bei fester Spannung | Physikalisch genauer für NTC-Halbleiter über große Bereiche **[L]**; braucht Spannung und Widerstand, also ein elektrisches Modell (Nicht-Ziel). Nicht umgesetzt. |

Vorzeichen (als Leistung, nicht als Widerstand formuliert): **α < 0** = Leistung sinkt mit T (selbstregelnde PTC-Heizung an fester Spannung), **α > 0** = Leistung steigt mit T (NTC an fester Spannung; kann thermisch durchgehen).

## 2. Einknoten-Orakel **[H]**

Ein Körper mit Wärmekapazität C (J/(m·K)) und Leitwert G (W/(m·K)) zur Umgebung T∞:

C · dT/dt = P₀ (1 + α (T − T₀)) − G (T − T∞), solange 1 + α (T − T₀) ≥ 0.

Linear in T: dT/dt = −k (T − T*), mit

- k = (G − P₀ α)/C,
- T* = (P₀ (1 − α T₀) + G T∞)/(G − P₀ α).

Lösung: T(t) = T* + (T_i − T*) · e^(−k t).

- **PTC (α < 0):** k > G/C > 0, immer stabil, Gleichgewicht T* < T∞ + P₀/G. Wird die Begrenzung aktiv (1 + α (T* − T₀) < 0), gilt stattdessen T* = T∞ (Heizung aus); im Test vermieden.
- **NTC (α > 0):** Gleichgewicht nur für P₀ α < G (k > 0); für P₀ α > G wächst T exponentiell (thermisches Durchgehen, k < 0). Das ist Physik des Modells, kein numerischer Fehler.

Im Gitter: ein gut leitender Körper (Biot-Zahl Bi = h L/k ≪ 1) füllt das Gebiet, alle Ränder mit Übergang h zu T∞; dann C = ρc_p · A, G = h · Umfang. Bei Bi = 0,0025 ist der Fehler der Einknoten-Näherung ≈ Bi/… < 0,1 % der Temperaturspanne **[L]**.

## 3. Numerik

Die Heizleistung je Zelle ist q_p V = P₀ w_p (Gewichte der gerasterten Fläche, Σ w_p = 1, Task_06). Mit Stellgröße u (Thermostat, Task_17) und Zeitprofil π(t) wird daraus die Zellquelle

Q_p(T) = g_p · max(0, 1 + α (T_p − T₀)),  g_p = q_p V · u · π(t).

Lokal je Zelle (nicht über die Mitteltemperatur des Körpers): eine Heizfolie mit Temperaturgefälle gibt dort weniger Leistung ab, wo sie heiß ist – das entspricht einer Parallelschaltung kleiner Elemente.

**Linearisierung [H]** um die Temperatur T*_p am Bildanfang (wie die Strahlungsquellen, Task_16: Q = A (T_lin − T) + B):

- f* = 1 + α (T*_p − T₀). Ist f* ≤ 0: Q = 0 (A = 0, B = 0).
- **α < 0:** Q ≈ g f* + g α (T − T*) → A = −g α ≥ 0, B = g f*. Der A-Anteil dämpft (wirkt wie ein zusätzlicher Leitwert zur „Temperatur“ T*); in RKL2 wird er in jeder Stufe mit der Stufentemperatur ausgewertet, im f64-Rückwärts-Euler und bei „stationär lösen“ steht er in der Diagonale (Newton-Schritt der linearen Kennlinie).
- **α > 0:** A wäre negativ (entdämpfend); daher nur verzögert: A = 0, B = g f*. Stabilitätsgrenze der Verzögerung über ein Bild der Länge Δt: |1 − Δt (G − P₀ α)/C| < 1 – für gewöhnliche Bildlängen (≪ C/G) erfüllt; das physikalische Durchgehen (P₀ α > G) wird korrekt wiedergegeben.

Bitgleichheit: Ohne Thermistor und Profil (α = 0, π = 1) bleibt die Zellkorrektur wie bisher (u − 1) · q V; ohne Thermostat entsteht gar keine dynamische Quelle.

**Stationär lösen [H]:** Picard-Iteration mit der Linearisierung (α < 0 implizit): T^(m+1) löst 0 = R(T) mit A, B aus T^(m), bis max |T^(m+1) − T^(m)| < 10⁻⁶ · Spanne (höchstens 30 Durchgänge). Für die lineare Kennlinie ohne aktive Begrenzung ist das ein Newton-Verfahren und konvergiert in einem Durchgang nach dem ersten; mit α > 0 konvergiert es für P₀ α < G (Kontraktion), sonst gibt es kein stabiles Gleichgewicht (Ergebnis „nicht konvergiert“).

GPU: Die Kombination (Kernel `combine`) rechnet je Zelle dieselben A und B in f32; implizite GPU-Schritte behandeln den A-Anteil verzögert (wie die Strahlung, Task_16) – Abweichung erster Ordnung in Δt, Prüfung über GPU ↔ f64 bei expliziten Schritten.

## 4. Zeitprofile **[H]**

Stützstellen (t_i, v_i) mit 0 ≤ t_0 < t_1 < …, linear interpoliert; vor t_0 gilt v_0, nach dem letzten Punkt v_last. Periodisch: Periode = t_last (> 0), ausgewertet bei τ = t mod t_last; Stützstellen werden exakt getroffen (τ = t_i → v_i, Orakel).

- Heizung: v = **Faktor** auf die Nennleistung P₀ (1 = 100 %). Ein Faktor statt einer absoluten Leistung, weil die Zellgewichte über P₀ verteilt sind und so Thermostat, Thermistor und Profil einfach multiplizieren.
- Feste Temperatur: v = Temperatur in K. Umgesetzt als Verschiebung der festen Zellen, deren Mittelpunkt in der Form liegt, um v(t) − T_nenn (Randzellen mit Mischanteil behalten die Mischung). Die gespeicherte Energie zählt nur freie Zellen, die Bilanz bleibt daher exakt (Term „fest“ = Fluss aus festen Zellen).
- Ausgewertet einmal je Bild am Bildanfang (Stufenfunktion der Breite eines Bildes); der Fehler der zugeführten Energie gegen ∫P dt ist O(Δt_Bild · |dP/dt|).

## 5. Wärmetropfer **[H]**

Kreisfläche mit Radius r und Leistung P (W/m, je Meter Tiefe; Umschalt: −P). Verteilung auf Zellen nach dem Anteil der Zellmittelpunkte in der Kreisscheibe, normiert auf Σ = P (bei r < halbe Zelle: die Zelle unter dem Zeiger). Wirkt nur, solange gedrückt wird; Eintrag nicht in der Undo-Historie (kein Dokumentkommando).

Bilanz: eigener Posten „Wärmetropfer“ = Σ P · Δt über alle Schritte mit gedrücktem Tropfer; derselbe Betrag wird vom Posten „Strahlung/Quellen“ abgezogen, durch den der Tropfer rechnerisch läuft. Gesamtzufuhr und Bilanzfehler bleiben unverändert (Orakel: |ΔE − Σ Zufuhr| / Umsatz < 10⁻⁶ in f64).

Kühlen an festen Zellen: dort wirkt der Tropfer nicht (feste Zellen haben keine Quelle).

## 6. Testorakel

| Test | Orakel |
|---|---|
| Einknoten PTC (α < 0) und NTC mit Gleichgewicht (P₀ α < G), f64-Motor | T(t) aus Abschnitt 2, Fehler < 1 % der Spanne |
| Zeitprofil an Stützstellen, periodisch | v_i exakt |
| Bilanz mit Wärmetropfer, f64 | relativer Rest < 10⁻⁶ |
| GPU ↔ f64 | gleiche Szene, Feld nach N Schritten < 10⁻³ der Spanne |
| Stationär lösen mit PTC, f64 | T* aus Abschnitt 2 |
| feste Temperatur mit Profil | feste Zellen = v(t) am Bildanfang |
