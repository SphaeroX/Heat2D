# Task_39: Partikel II – Kopplung mit Wärme und Fluid

Aufarbeitung zu Task_39 (Lücken L05–L07 aus [Task_28](Task_28-energy2d-funktionsabgleich.md)). Eigene Gleichungen aus
der Fachliteratur, kein Energy2D-Quelltext. Baut auf [Task_38](Task_38-partikel-bewegung.md) auf (Bewegung, Stöße,
Quellen).

## 1. Fragestellung

1. Wie tauschen Partikel Wärme mit dem umgebenden Fluid (Partikeltemperatur T_p)?
2. Wie wirken Partikel auf Strömung und Temperaturfeld zurück (Zweiwege-Kopplung), ohne Energie oder Impuls zu
   verlieren?
3. Wohin geht die beim inelastischen Stoß verlorene kinetische Energie?
4. Wie wandern Partikel im Temperaturgefälle (Thermophorese)?

## 2. Wärmeübergang Kugel – Fluid (Ranz-Marshall)

Ranz & Marshall (1952), Chem. Eng. Prog. 48, 141–146 und 173–180:

  Nu = h·d/k_f = 2 + 0,6·Re^½·Pr^⅓,  Re = ρ_f |u − v_p| d/μ,  Pr = c_p,f μ/k_f.

Der Grenzwert Nu = 2 bei Re = 0 ist die exakte Lösung der stationären Leitung um eine Kugel im unendlichen
ruhenden Medium. Mit Oberfläche A = πd² und Wärmekapazität C = m c_p,p (m = ρ_p πd³/6) folgt das
Lumped-Modell (Biot-Zahl Bi = h d/(6 k_p) ≪ 1 vorausgesetzt, Hinweis in der Anleitung):

  C dT_p/dt = h A (T_f − T_p),  τ_T = C/(hA) = ρ_p c_p,p d/(6 h).

Integrator je Teilschritt (exakt für konstantes T_f und h): T_p ← T_f + (T_p − T_f)·e^{−Δt/τ_T}. Das Fluid
erhält genau Q = C·(T_p,alt − T_p,neu) – die Bilanz Partikel + Feld schließt damit unabhängig von Δt.

**Orakel:** ruhendes Fluid, Partikel mit dem Fluid mitbewegt (Re = 0): τ_T = ρ_p c_p,p d²/(12 k_f). Vorgegebene
Bewegung mit U durch ruhendes Fluid: Re = ρ_f U d/μ, Nu nach Ranz-Marshall, T_p(t) exponentiell.

## 3. Rückwirkung (Zweiwege-Kopplung)

**Schicht.** Das Feld ist zweidimensional (Größen je Meter Tiefe). Eine Kugel steht für eine Schicht ihrer
eigenen Dicke: Ihre Wärme Q (J) und ihr Impuls J (N·s) gehen als Q/d (J/m) bzw. J/d (N·s/m) ins Feld.
Entscheidung per Delegation: Die Alternative „1 m Tiefe“ verdünnt die Wirkung eines Partikels bis zur
Unsichtbarkeit; eine frei wählbare Schichtdicke wäre ein weiterer, schwer erklärbarer Parameter. Volumenverdrängung
wird vernachlässigt (Volumenanteil klein, Annahme des Tasks).

**Wärme.** Q/d wird mit den Gewichten der bilinearen Interpolation auf die vier nächsten Zellmitten verteilt
(dieselben Gewichte, mit denen T_f am Partikelort gelesen wird – Erhaltung, weil die Gewichte sich zu 1
summieren; am Rand werden Ort und Gewichte auf das Gitter geklemmt). Die Energie wird gesammelt und im nächsten
Bild als Zellleistung P = E/Δt_Bild eingespeist (Weg des Wärmetropfers, Task_35); der Rest E − P·Δt_ist bleibt
offen und geht ins übernächste Bild. Im CPU-Modus ist Δt_Bild vorab bekannt (Schritte × Δt), der Rest ist 0.

**Impuls.** Der exponentielle Integrator (Task_38) liefert Δv = Δv_Widerstand + g_eff Δt. Das Fluid erhält genau
−m·Δv_Widerstand (also auch die Thermophorese-Kraft, Abschnitt 5). Verteilung bilinear auf die u- bzw. v-Knoten
des MAC-Gitters; als Volumenkraft je Masse f = J_Knoten/(d·ρ_f Δx Δy Δt_Bild), konstant über das nächste Bild.
Auf der GPU über den vorhandenen Kraftterm der Ventilatoren (Puffer `FAN`, dritte Komponente), im f64-Löser über
`stepFlow(…, { force })`. Feste und Auslassknoten erhalten keine Kraft (`nforce`); ihr Anteil ist verloren und
wird nicht umverteilt (Partikel liegen am Körper an – kleiner Effekt, dokumentiert).

## 4. Stoßwärme

Stoß an einem ruhenden Körper (unendliche Masse) mit Normalgeschwindigkeit v_n und Stoßzahl e:

  ΔE_kin = ½ m (1 − e²) v_n².

Diese Energie geht als Wärme in die Zelle des getroffenen Körpers am Berührpunkt (eine halbe Zelle hinter der
Oberfläche, nächste Zelle). Gebietsrand: in die Randzelle. Zwei Partikel: ΔE = ½ μ (1 − e²) v_n² mit
μ = m₁m₂/(m₁+m₂) (unendliche Masse vorgegebener Partikel: μ = m des anderen); je zur Hälfte in die
Partikeltemperaturen, falls beide eine haben, sonst ins Feld am Berührpunkt.

**Orakel (Task):** 10 kg mit 1 m/s, e = 0 auf einen Körper mit e = 0 → 5 J.

**Bilanz:** Posten „mechanische Arbeit“ (Stoßwärme ins Feld, J/m) neben „Partikel“ (Wärmeaustausch). Die
kinetische Energie der Partikel ist kein Teil der Wärmebilanz; der Posten macht sichtbar, was aus ihr ins Feld
geht. Die Dissipation des Widerstands (Reibungswärme im Fluid) bleibt unberücksichtigt wie die viskose
Dissipation der Strömung (Boussinesq-Modell, Task_14).

## 5. Thermophorese (Talbot et al. 1980)

Talbot, Cheng, Schefer & Willis (1980), J. Fluid Mech. 101, 737–758:

  v_th = −K_th ν ∇T/T,
  K_th = 2 C_s (k_f/k_p + C_t Kn)[1 + Kn(A + B e^{−C/Kn})] / [(1 + 3 C_m Kn)(1 + 2 k_f/k_p + 2 C_t Kn)],

mit C_s = 1,17, C_t = 2,18, C_m = 1,14, A = 1,2, B = 0,41, C = 0,88 und Kn = 2λ/d. Freie Weglänge aus der
kinetischen Gastheorie λ = μ/(0,499 ρ c̄) mit c̄ = 467 m/s (Luft, 296 K: λ ≈ 67 nm). Grenzwerte als Orakel:
Kn → 0: K_th = 2C_s (k_f/k_p)/(1 + 2k_f/k_p); Kn → ∞: K_th = C_s(A+B)/(3C_m) ≈ 0,551 (frei molekular).

Umsetzung: v_th wird zur Fluidgeschwindigkeit im Widerstand addiert (u → u + v_th); Endgeschwindigkeit im
ruhenden Fluid ohne Schwerkraft ist damit genau v_th (**Orakel Drift**). Aktiv, wenn das Partikel eine
Wärmeleitfähigkeit k_p hat und eine Temperatur des Felds vorliegt. Die Korrelation gilt für Gase; in Flüssigkeiten
ist Kn ≈ 0 und die Drift verschwindend klein (Hinweis).

## 6. Bilanz und Orakel (Tests)

| Test | Orakel |
| --- | --- |
| Abkühlung Kugel, Re = 0 | T_p = T_f + ΔT₀ e^{−t/τ_T}, τ_T = ρ_p c_p d²/(12 k_f) |
| Abkühlung Kugel, vorgegebene Bewegung | Nu = 2 + 0,6 Re^½ Pr^⅓ |
| Stoßwärme | 10 kg · 1 m/s, e = 0 → 5 J |
| Paarstoß | Verlust ½ μ(1−e²)v_n², Summe Partikel-/Feldwärme |
| Impulserhaltung | m v(t) + Σ J_Fluid = m v₀ (ohne Schwerkraft), Verteilung Σ Knotenkraft·Masse·Δt = J |
| Thermophorese | Endgeschwindigkeit = v_th, Grenzwerte von K_th |
| Gesamtbilanz (f64-Feld + Partikel) | E_Feld + Σ U_p/d − ∫ Stoßwärme = konstant |

## 7. Entscheidungen per Delegation

- Kopplung ins Feld (Wärme, Kraft, Stoßwärme) schaltet die Szene mit `particleCoupling: true` ein (Standard aus –
  bestehende Szenen bitgleich). Die Partikeltemperatur selbst folgt dem Feld immer, wenn ein Partikel eine
  Temperatur hat (Einwegkopplung).
- Schicht = Partikeldurchmesser (Abschnitt 3).
- GPU-Modus: Temperatur am Partikelort aus dem zuletzt gelesenen Feld (alle ≈ 100 ms wie die Strömung),
  Quellen und Kräfte gelten bis zum nächsten Lesen; Bilanz des Felds schließt über die gebuchten Leistungen.
