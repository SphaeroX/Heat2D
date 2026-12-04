# Task_38 – Partikel I: Bewegung, Stöße, Quellen

Aufarbeitung für Task_38 (Lücken L03, L04 und L08 aus Task_28). Die Herleitung stützt sich auf Lehrbuchwissen; Energy2D-Quelltext wurde nicht verwendet. Quellen: Clift, Grace & Weber, *Bubbles, Drops and Particles* (1978); Schiller & Naumann (1933); Crowe et al., *Multiphase Flows with Droplets and Particles* (2011), Kap. 4–5.

## 1. Modell

Partikel sind kleine Kugeln mit Durchmesser d und Dichte ρ_p. Ihre Masse ist m = ρ_p·π·d³/6. In der 2D-Ansicht erscheinen sie als Kreise; die Kräfte sind die einer Kugel. Partikel ändern weder das Fluid noch die Temperatur (Einweg-Kopplung, Rückwirkung erst in Task_39).

dv/dt = (u − v)/τ_eff + g·(1 − ρ_f/ρ_p),  τ = ρ_p·d²/(18 μ),  τ_eff = τ/f(Re_p)

- **Widerstand:** f = 1 + 0,15·Re_p^0,687 nach Schiller-Naumann (gültig für Re_p < 1000), darüber f = 0,44·Re_p/24 (Newton-Bereich). Re_p = ρ_f·|u − v|·d/μ.
- **Auftrieb und Schwerkraft:** g kommt aus `scene.gravity` (gleichförmig oder radial, Task_32). Der Faktor (1 − ρ_f/ρ_p) enthält den Auftrieb; ist ρ_p < ρ_f, steigt das Partikel.
- **Fluid:** ρ_f und μ des strömenden Fluids der Szene (`sceneFluid`). Ohne Fluid (Hintergrund fest bzw. ohne μ) gibt es keinen Widerstand und keinen Auftrieb, die Bewegung ist ballistisch. Ohne Strömung ruht das Fluid (u = 0).

## 2. Zeitintegration (steif)

Für kleine Partikel ist τ_eff ≪ Δt, explizite Verfahren werden dann instabil. f wird je Teilschritt mit vⁿ eingefroren. Mit der Endgeschwindigkeit w = u + τ_eff·g' ist die Lösung über den Schritt exakt (exponentieller Integrator):

v^{n+1} = w + (vⁿ − w)·e^{−Δt/τ_eff},  x^{n+1} = xⁿ + w·Δt + (vⁿ − w)·τ_eff·(1 − e^{−Δt/τ_eff}).

Das ist für jedes Δt stabil und für konstantes u, g exakt. Ohne Widerstand (τ_eff = ∞) gilt der ballistische Grenzfall x += v·Δt + ½·g'·Δt², v += g'·Δt; die Wurfparabel ist damit exakt. Teilschritte sorgen dafür, dass kein Partikel durchtunnelt: Je Teilschritt bewegt es sich höchstens um min(d/2, ½ Zellweite). Je Bild sind höchstens 256 Teilschritte erlaubt; verbleibt Zeit, wird sie gekürzt und als Hinweis gemeldet.

## 3. Stöße

- **Körper:** Gegen feste Körper wird mit dem exakten Abstandsfeld der Form gerechnet (`shapeSdf`, Task_06), gegen die Gebietsränder mit dem Rechteck. Ist der Abstand kleiner als r = d/2, wird das Partikel entlang der Normale auf Abstand r geschoben, und die Normalkomponente wird umgekehrt: v_n' = −e·v_n. Die Tangentialkomponente bleibt (glatte Wand). Die Stoßzahl e gilt je Material (`Material.restitution`, Standard 0,8); am Gebietsrand gilt e = 1. Wirksam ist wie beim Stoß zweier Partikel der Mittelwert aus Partikel- und Wandstoßzahl (Entscheidung bei der Umsetzung, damit auch die Partikelstoßzahl am Rand zählt). Ein fester Hintergrund ist kein Hindernis (sonst steckte jedes Partikel im Körper).
- **Untereinander:** harte Kugeln. Nähern sich zwei Partikel, die sich überlappen, wirkt der Stoß j = −(1 + e)·(v_rel·n)/(1/m₁ + 1/m₂) mit e = (e₁ + e₂)/2. Danach trennt sie eine massengewichtete Verschiebung. Für e = 1 bleiben Impuls und Energie exakt erhalten. Die Nachbarsuche läuft über ein Gitter aus Zellen der Größe d_max.
- **Vorgegebene Bewegung (L08):** Kinematische Partikel bewegen sich linear (x₀ + v·t) oder auf einem Kreis um (c_x, c_y) mit ω. Sie haben unendliche Masse, stoßen andere Partikel ab und spüren keine Kräfte. Sensoren (Thermometer, Anemometer) können über `particle` an ein Partikel gehängt werden und messen dann an dessen Ort.

## 4. Quellen (L04)

Eine Quelle ist eine Strecke der Breite b mit Mittelpunkt (x, y), Richtung `angle` (0 = +x) und Rate in Partikeln je Sekunde. Bis zur Zeit t entstehen floor(rate·t) Partikel. Partikel k entsteht zur Zeit k/rate an der Stelle s_k = (frac(k·φ) − ½)·b quer zur Richtung (φ ist der goldene Schnitt, deterministisch) und fliegt mit `speed` in Richtung `angle`. Eine Höchstzahl je Quelle (Standard 500) und insgesamt 5000 Partikel begrenzen den Aufwand. Partikel, die das Gebiet verlassen (nur bei Strömungsrändern Einlass/Auslass möglich), entfallen.

## 5. Ort der Rechnung

Gerechnet wird in f64 auf der CPU (Hauptthread bzw. CPU-Worker), je Bild mit der simulierten Zeit des Bilds. Bei höchstens 5000 Partikeln kostet das wenige Millisekunden; eine GPU-Fassung lohnt sich nicht und entfällt. Im GPU-Modus liest die Laufzeit das Geschwindigkeitsfeld asynchron zurück (höchstens alle 100 ms) und verwendet den letzten Stand, aber nur wenn Partikel und Strömung vorhanden sind. Der CPU-Modus hat keine Strömung, dort ruht das Fluid.

## 6. Testorakel

| Fall | Orakel | Kriterium |
|---|---|---|
| Sinken in ruhendem Fluid, Re_p ≪ 1 | v_t = (ρ_p − ρ_f)·g·d²/(18 μ) | < 1 % (Stokes); Fixpunkt Schiller-Naumann 1e-9 |
| Annäherung an v_t | 1 − e^{−t/τ_eff} | 1e-9 bei festem f |
| schiefer Wurf ohne Fluid | Parabel | 1e-12 |
| Aufprall auf den Boden | Rückprall mit e·v | 1e-9 |
| zentraler elastischer Stoß zweier Partikel | Impuls und Energie | 1e-12 |
| viele Partikel fallen auf einen Körper | Abstand ≥ r − 1e-12 zu jeder Zeit | – |
| Quelle | Anzahl floor(rate·t), Lage auf der Strecke | exakt |
| Kreisbewegung | x = c + R·(cos, sin)(φ₀ + ωt) | 1e-12 |

## 7. Entscheidungen (per Delegation)

- CPU-f64 statt GPU (siehe 5). Partikel gehören nicht zum Verlauf (Task_26): Beim Spulen bleiben sie, wo sie sind, und Zurücksetzen stellt den Anfangszustand her. Das ist ein offener Punkt.
- Standard-Stoßzahl 0,8 für Materialien ohne Angabe; Partikel-Standard: d = 2 mm, ρ_p = 1000 kg/m³, e = 0,8.
- Partikelstöße untereinander sind standardmäßig an (`collisions`, abschaltbar).
