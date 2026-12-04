# Task_41: Verschatter (Wolken, Bäume, bewegte Verschattung)

Aufarbeitung zu Task_41 (Lücken L13, L14 aus [Task_28](Task_28-energy2d-funktionsabgleich.md)). Eigene Herleitung,
kein Energy2D-Quelltext. Baut auf dem Sonnenlöser auf ([Task_17](Task_17-sonne-thermostat.md),
[Task_40](Task_40-spiegel-heliostat.md); `src/sim/sun/beam.ts`).

## 1. Modell

**Verschatter** sind Objekte, die nur das direkte Sonnenlicht abschwächen. Sie nehmen nicht an Leitung, Strömung,
Flächenstrahlung oder Partikelstößen teil und haben keine Wärmekapazität (die abgefangene Leistung verlässt das
Gebiet; Bilanzposten „verschattet“). Jeder Verschatter hat eine Durchlässigkeit τ ∈ [0, 1] für Sonnenlicht
(0 = undurchsichtig, z. B. Stamm; 0,2–0,5 Baumkrone oder Wolke, als Nutzereingabe ohne Wetterphysik).

**Geometrie.** Rechteck (Art `custom`) oder Ellipse (Arten `cloud`, `tree`) mit Mitte (x, y), Breite, Höhe, ohne
Drehung; Ellipsen als konvexes Polygon mit 64 Ecken. Ein Verschatter darf außerhalb des Gebiets liegen (Wolke über
dem Schnitt): Der Strahl wird für die Prüfung bis ins Unendliche zur Sonne hin verlängert.

**Abschwächung.** Ein Strahl der Leistung P, dessen Gerade einen Verschatter schneidet (Cyrus-Beck-Schnitt mit dem
konvexen Polygon, Schnittlänge > 0), behält τ P; (1 − τ) P wird als „verschattet“ gebucht. Jeder Verschatter zählt je
gerader Strahlstrecke höchstens einmal (Strecke vor dem Gebiet, im Gebiet und durch Glas sind eine Gerade); nach
einer spiegelnden Reflexion (Task_40) beginnt eine neue Gerade. Geprüft wird nur der Teil vor dem nächsten Treffer.

**Exaktheit.** Die Projektionen aller Verschatter-Ecken auf die Querachse werden zu Streifengrenzen (wie die
Endpunkte der Flächenstücke in Task_17). Dann liegt jeder Streifen vor dem ersten Treffer entweder ganz im oder ganz
außerhalb des Schattens; Schattenkanten sind exakt, die Bilanz eingestrahlt = absorbiert + transmittiert +
reflektiert + elektrisch + verschattet bleibt < 1e-10.

**Grenze.** Diffuse Reflexion (Sichtfaktoren) sieht Verschatter nicht; Verschatter wirken nicht auf die langwellige
Strahlung. Wolken streuen nicht (keine Diffusstrahlung des Himmels im Modell).

## 2. Bewegung

Gleichförmig mit Geschwindigkeit v = (vx, vy) in m/s und **Wiedereintritt am Rand**: Die Lage zur Zeit t ist
x(t) = wrap(x₀ + vx t) mit Periode W + b (Gebietsbreite plus Breite des Verschatters), sodass er das Gebiet ganz
verlässt und auf der anderen Seite ganz außerhalb wieder beginnt:
wrap(x) = a + mod(x − a, W + b), a = −b/2. In y entsprechend mit H + h. Ohne Geschwindigkeit bleibt er stehen.

**Neuberechnung.** Die Ablage hängt von der Lage ab: neu gerechnet, sobald sich ein Verschatter seit der letzten
Ablage um mindestens eine Zellweite bewegt hat (Schlüssel aus den auf Zellweiten gerundeten Lagen). Die Bildlänge
wird so begrenzt, dass der schnellste Verschatter je Bild höchstens eine Zellweite zurücklegt (wie der Tagesgang
der Sonne in Task_17). Zeitfehler der Leistung damit ≤ eine Zellweite / v. Folge: Ein schneller Verschatter
bremst den Zeitraffer (Bildzeit ≤ Zellweite/v, auch der einzelne Löserschritt). Für Tagesmittel ist ein ruhender
Verschatter mit mittlerem τ die bessere Wahl; ein zeitgemitteltes Schattenbild je Bild wäre die Erweiterung.

## 3. Testorakel

| Test | Orakel |
| --- | --- |
| Undurchsichtiges Rechteck b × h über Boden, Sonne unter β | Schatten auf dem Boden von x_min bis x_max der projizierten Ecken: Länge b + h/tan β; fehlende Leistung (b sin β + h cos β)·G |
| Durchlässigkeit | fehlende Leistung skaliert mit 1 − τ (linear) |
| Durchzug einer Wolke (β = 90°, Rechteck b, v) über eine Platte L | P(t) = G·(L − (1 − τ)·Überlappung(t)), Überlappung stückweise linear, Zeitpunkte analytisch |
| Wiedereintritt | Lage nach einer Periode (W + b)/v gleich der Anfangslage |
| Bilanz | < 1e-10 mit Verschattern, Spiegel, Glas |
| Bestand | ohne Verschatter bitgleich (Task_17/40-Tests unverändert) |

## 4. Entscheidung per Delegation

Verschatter sind eine eigene Liste `sunShades` im Szenendokument (nicht Formen mit einer Rolle), weil sie weder
gerastert noch in Leitung oder Strömung auftauchen dürfen und frei außerhalb des Gebiets liegen können. Vorlagen
„Wolke“ (Ellipse, τ = 0,3, v = 1 % der Gebietsbreite je s nach +x) und „Baum“ (Ellipse als Krone, τ = 0,4, ruhend) mit eigenen
achromatischen Grafiken im Feld.
