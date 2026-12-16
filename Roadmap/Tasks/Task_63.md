# Task_63: Einlass-Zustand je Seite (Temperatur und Feuchte einströmender Luft)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_63.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

An offenen Strömungsrändern (`inlet`, `outlet` bei Rückströmung) soll einströmende Luft einen eigenen Zustand tragen können: Temperatur und relative Feuchte je Seite. Heute strömt überall der Bezugswert ein (Temperatur T_b = Anfangstemperatur der Szene, Feuchte q_b, Markierung 0). Damit lassen sich z. B. eine Zuluft mit 18 °C/40 % oder zwei Fassaden mit verschiedenem Außenklima darstellen.

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_61 archiviert (Feuchte als Skalar w = q − q_b, `CoupledScalar.win`, GPU `GpuScalars` mit `win` je Skalar).
- Aus Task_61 ausgegliedert (Entscheidung per Delegation, 2026-12-16): Aufarbeitung Task_59, Abschnitt 2 c1 – `inlet.temperature?`/`inlet.humidity?`. Der Einlasswert ist heute ein Wert je Skalar (`win`) bzw. je Temperaturfeld (`tin`), nicht je Seite.

## Umfang

**Gehört dazu:** Szenenfelder (optional, kein Versionssprung) an `FlowBoundary` vom Typ `inlet`/`outlet`: `temperature?` (K), `humidity?` (rel. bei dieser Temperatur); Prüfung, Kommando mit Undo, Szenen-Tab; f64 `advectiveFaceFlux`/`scalarRate` mit Einlasswert je Seite; GPU `convection.wgsl` (Temperatur) und `scalar.wgsl` (Skalare) mit Einlasswert je Seite; Wärmestromsensor-Enthalpie und Energiebilanz (Randposten) mit dem Einlasswert der Seite; Wasserbilanz bleibt Mengenbilanz; Doku und API (`scene.setBoundary` bzw. `scene.update`).

**Gehört nicht dazu:** Wind/Winddruck, zeitabhängige Einlasswerte.

## Research vorab

Erledigt: [`docs/research/Task_59-luftaustausch-feuchte.md`](../../docs/research/Task_59-luftaustausch-feuchte.md), Abschnitte 1.2, 2 (c1), 5.3.

## Tests

- f64: Kanal mit `inlet` 20 °C bei T_b = 0 °C – stationäres Profil gegen die Energiebilanz ṁ c_p ΔT (Randposten) auf 10⁻⁹; Skalar mit win je Seite: Zustrom-Bilanz 10⁻¹², Schranken.
- GPU ↔ f64 auf 10⁻⁴ der Spannen (wie Task_60, 7.9).
- Ohne die neuen Felder bitgleich.

## Akzeptanzkriterien

- Einströmende Luft trägt je Seite Temperatur und Feuchte; Bilanzen stimmen; Doku aktualisiert.

## Abschluss-Checkliste

- [ ] "Research vorab" geprüft und verlinkt
- [ ] Alle Akzeptanzkriterien erfüllt, Tests permanent in `tests/` und grün
- [ ] "Erkenntnisse für Folge-Agenten" ausgefüllt
- [ ] Folge-Tasks und `Roadmap/README.md` geprüft und angepasst
- [ ] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten
