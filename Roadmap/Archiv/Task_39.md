# Task_39: Partikel II: Kopplung mit Wärme und Fluid

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_39.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Partikel tauschen Impuls und Wärme mit dem Fluid, erwärmen Körper beim inelastischen Stoß und wandern im Temperaturgefälle (Thermophorese).

## Kontext & Abhängigkeiten

- **Voraussetzung:** Task_38 archiviert.
- **Herkunft:** Funktionsabgleich mit Energy2D (Task_28), Aufarbeitung [`docs/research/Task_28-energy2d-funktionsabgleich.md`](../../docs/research/Task_28-energy2d-funktionsabgleich.md), Lücken L05–L07. Lizenzgrenze: kein Energy2D-Quelltext, keine Energy2D-Beispieldateien – nur aus öffentlichen Beschreibungen ableiten, eigene Gleichungen mit Quelle.
- Setzt Task_38 voraus; Bilanz `src/sim/balance.ts` braucht den Posten „mechanische Arbeit“.
- **Design:** Neue Bedienelemente zuerst im Artefakt `docs/design/haupt-editor.html` (wörtlicher CSS-Block, per Test geprüft) und in `docs/design.md` ergänzen; Gestaltungswerte nur aus Tokens, Feld-Overlays achromatisch. Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03); Abnahme mit der Durchsicht am Ende.

## Umfang

**Gehört dazu:**

- Rückwirkung als Kraft- und Wärmequelle im Gitter (erhaltend verteilt).
- Partikeltemperatur mit Wärmeübergang (Nu-Korrelation Kugel, Ranz-Marshall).
- Stoßwärme als Quelle im getroffenen Körper.
- Thermophorese mit belegtem Koeffizienten (Talbot et al. 1980).

**Gehört nicht dazu:**

- Verbrennung, Phasenwechsel (Nicht-Ziele).

## Research vorab

- **Zu klärende Fragen:** Verteilung der Quellen auf das Gitter (Gewichte = Interpolationsgewichte), Bilanz mit mechanischer Energie; Orakel: Abkühlung einer Kugel im Strom, 10 kg bei 1 m/s → 5 J im Körper, Driftgeschwindigkeit der Thermophorese.
- **Ausgangspunkt:** Aufarbeitung Task_28 (L05–L07).
- **Ergebnis:** Aufarbeitung in [`docs/research/Task_39-partikel-kopplung.md`](../../docs/research/Task_39-partikel-kopplung.md) mit Testorakeln.
- **Freigabe durch den Nutzer vor der Umsetzung:** nein – Empfehlungen werden per Delegation übernommen (Nutzer, 2026-12-03) und im Task als „Entscheidung per Delegation“ notiert.

## Umsetzungsschritte

1. Research.
2. f64 (TDD).
3. GPU/CPU-Modus.
4. Oberfläche, Doku.

## Tests

Alle Tests dieses Tasks werden permanent in `tests/` im Hauptverzeichnis des Projekts abgelegt (siehe `AGENTS.md`).

- f64: Impulserhaltung Partikel + Fluid, Kugelabkühlung, Stoßwärme 5 J, Thermophorese-Drift, Gesamtbilanz.

## Akzeptanzkriterien

Der Task gilt erst als fertig, wenn alle Punkte erfüllt und durch Tests oder einen konkreten Befehl belegt sind:

- Alle Tests grün; Physik-Tests prüfen gegen analytische Lösungen, Benchmarks oder den f64-Referenzlöser, nie gegen die eigene GPU-Ausgabe.
- Gekoppelte Bilanz schließt; Orakel erfüllt.
- Bestehende Szenen und Benchmarks bleiben mit den Standardwerten bitgleich (Format v1 ohne Versionssprung, neue Felder optional).
- `docs/` aktuell (mindestens `docs/user-guide.md`, `docs/research/`); Abgleich der betroffenen Oberflächenteile mit dem Design-Artefakt per Screenshot.

## Offene Fragen / Annahmen

- Annahme: Partikel als Punktquellen, Volumenverdrängung vernachlässigt (Volumenanteil klein, Hinweis).

## Notizen zu diesem Task

Taskspezifische Informationen während der Arbeit hier festhalten. Taskübergreifendes gehört in `Roadmap/README.md`.

- 2026-12-03: Angelegt von Task_28 (Nutzer: Empfehlungen der Research übernehmen, Design delegiert, ohne Rückfragen durcharbeiten).
- 2026-12-04: **Entscheidung per Delegation:** Rückwirkung per Szenenfeld `particleCoupling` (Standard aus → bitgleich), Partikeltemperatur auch ohne Rückwirkung (Einweg). Schicht = Partikeldurchmesser (Mengen je Tiefe Q/d, J/d). Freie Weglänge kinetisch λ = μ/(0,499 ρ c̄), c̄ = 467 m/s. Stoßwärme am Gebietsrand in die Randzelle, beim Paarstoß je zur Hälfte in die Partikel (mit Temperatur), sonst ins Feld. Vorgegebene Partikel tauschen Wärme, aber keinen Impuls.
- 2026-12-04: Der Gesamtbilanz-Test deckte die Instabilität der expliziten Kopplung auf (Faktor ≈ 3500 je Bild bei 4-mm-Glas in Luft); gelöst mit dem Zwei-Körper-Austausch (Paket der Zelle), Orakel in `thermal.test.ts`.

## Abschluss-Checkliste

Reihenfolge und Details stehen in `AGENTS.md`, Abschnitt "Abschluss- und Archivierungs-Workflow".

- [x] Falls vorhanden: "Research vorab" abgeschlossen und verlinkt
- [x] Alle Akzeptanzkriterien erfüllt, Tests liegen permanent in `tests/` und laufen grün
- [x] Abschnitt "Erkenntnisse für Folge-Agenten" unten ausgefüllt
- [x] Folge-Tasks und `Roadmap/README.md` geprüft und bei Bedarf angepasst
- [x] Datei ohne `RUN_` nach `Roadmap/Archiv/` verschoben

## Erkenntnisse für Folge-Agenten

- **Umgesetzt (und Abweichungen vom Plan):** Ranz-Marshall-Austausch, Thermophorese (Talbot), Stoßwärme, Rückwirkung von Wärme und Widerstandskraft (CPU: Wärme; GPU: Wärme und Kraft; f64-Strömung über `stepCoupled({ particleForce })`), Bilanzposten „Partikel“/„mechanische Arbeit“, Oberfläche und API. Abweichung: Im CPU-Modus gibt es keine Strömung, also keine Kraftrückwirkung dort. Reibungswärme des Widerstands und Volumenverdrängung bleiben unberücksichtigt (dokumentiert).
- **Learnings & Stolpersteine:** Explizite Partikel-Feld-Kopplung ist bei Kapazitätsverhältnissen ≫ 1 instabil – nur das Zwei-Körper-Paket hält sie stabil. Die GPU-Ventilatorpuffer waren der einzige freie Platz für eine Knotenkraft (8 Storage-Puffer je Stufe); `FAN` ist jetzt `vec4f`.
- **Wichtige Entscheidungen und ihre Gründe:** siehe Notizen (per Delegation); Wärme/Kraft gehen verzögert um ein Bild ins Feld, damit Partikel und Löser getrennt bleiben (CPU exakt, GPU bis auf den offenen Rest).
- **Auswirkungen auf Folge-Tasks:** Task_43 (Verlauf Stufe 2) muss Partikelzustand und offene Kopplungsenergie mit sichern, wenn Partikel in den Verlauf sollen.
- **Hinweise zu Tests und Befehlen:** `npx vitest run tests/unit/sim/particles/`, `npx vitest run tests/browser/sim/gpu/particle-force.test.ts`, E2E `npx playwright test tests/e2e/particles.spec.ts --project=app`.
