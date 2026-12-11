# Task_58: Stationärer f64-Lauf bricht im Modus „Interaktiv“ zu früh ab (gleichförmiges Feld)

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_58.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

„Stationär lösen“ und `case.run` (stationär) liefern im f64-Pfad (CPU-Modus, kopfloser Lauf, Varianten-Rechnen) auch im Modus „Interaktiv“ ein physikalisch richtiges Feld. Heute entsteht für Metall in Luft auf feinem Gitter ein **exakt gleichförmiges Feld** (min = max). Auftrag des Nutzers (2026-12-11): Task anlegen und beheben lassen.

## Kontext & Abhängigkeiten

- **Befund (Task_56, `Roadmap/Archiv/Task_56.md`, Erkenntnisse):**
  - Galerie-Projekt „Kühlkörper-Varianten“ (`src/core/project/examples/kuehlkoerper-varianten.heat2d-project.json`): stationär, Modus „Interaktiv“ (tol 1e-5) → gleichförmig 306,214 K statt Chip-Höchsttemperatur 354,91 K (Variante A; B 353,11 K, C 347,36 K). Das Beispiel ist deshalb vorläufig auf „Genau“ gestellt.
  - Bestehendes Galerie-Beispiel „Leiterplatte mit Chip“: ebenfalls gleichförmig (314,329 K).
  - Richtig sind: Modus „Genau“ (tol 1e-6), `solveSteady` mit tol 1e-12, und die GPU im Modus „Interaktiv“ (354,907 K; dort Energienorm-Kriterium im Mehrgitter-PCG).
- **Vermutete Ursache (Hypothese, erst nachweisen):** `src/sim/ref/pcg.ts`, `checkpoint()`. Vor der ersten Iteration korrigiert die Deflation den konstanten Modus (x += δ·w). Abbruchkriterium ist der normweise Rückwärtsfehler η = ‖b − Mx‖₂ / (‖b‖₂ + ‖diag(M)⊙x‖₂). Bei großen Diagonalen (k = 237 W/(m·K), Δx = 0,25 mm) und großem konstantem x wird der Nenner so groß, dass η ≤ tol schon nach der Konstantenkorrektur gilt → Rückgabe mit 0 Iterationen. Das Residuum ist dann klein gegen diag·x, aber nicht gegen b; der Fehler in der Lösung ist O(ΔT).
- **Nutzer von `solvePcg`:** `src/sim/ref/implicit.ts` (implizite Schritte, stationär; einzige Stelle mit `deflation`), `src/sim/ref/flow.ts` (Druckprojektion), darüber `src/sim/ref-solver.ts`, CPU-Modus (`src/sim/cpu/`), kopflose Läufe (`case.run`, Optimierer, Berichte, MCP).
- **Warum η eingeführt wurde** (Kommentar in `PcgOptions.tol`): ‖r‖/‖b‖ hat keine Rundungsuntergrenze, wenn b durch Auslöschung klein ist (große Δt, adiabate Box). Diese Eigenschaft muss erhalten bleiben.
- Vorab lesen: `docs/architecture.md` (Numerik-Leitlinien, Mehrgitter-PCG), `docs/testing.md`, die Aufarbeitung zum impliziten Löser/Mehrgitter unter `docs/research/` (Task_11), `tests/unit/sim/` zu `pcg`, `implicit`, `steady`.

## Umfang

**Gehört dazu:**

- **Reproduktion als fehlschlagender Test (zuerst):** f64-Pfad, Modus „Interaktiv“, stationär:
  - Kühlkörper-Szene (Variante A des Galerie-Projekts, mit Lauf-Einstellung „Interaktiv“ im Test gesetzt): Chip-Höchsttemperatur gegen `solveSteady` mit tol 1e-12; Feld nicht gleichförmig.
  - „Leiterplatte mit Chip“ ebenso.
  - Ein kleines synthetisches Minimalbeispiel direkt an `solvePcg` (großes diag·x gegenüber b, Deflationsvektor), das den Abbruch mit 0 bzw. zu wenigen Iterationen zeigt, mit bekannter exakter Lösung (z. B. 1D-Stab mit Quelle und Robin-Rand, analytisch).
- **Ursache nachweisen**, nicht nur die Hypothese übernehmen (Iterationszahl, η, ‖r‖/‖b‖ und wahrer Fehler an den Abbruchstellen protokollieren; im Task festhalten).
- **Abbruchkriterium korrigieren**, sodass „η ≤ tol“ nicht mehr bei O(1) falscher Lösung erfüllt ist und die Rundungsuntergrenze erhalten bleibt. Mögliche Wege (entscheiden, begründen, mit Quelle):
  - Kriterium auf den Fehler statt auf den Rückwärtsfehler beziehen, z. B. Energienorm-Schätzer wie auf der GPU (‖r‖_B gegen Anfangswert; Hestenes-Stiefel-Schätzer) – so wären CPU und GPU gleich definiert;
  - η gegen den **variablen Anteil** von x bilden (konstanten Modus vor der Normbildung abziehen) bzw. Skalierung mit ‖M‖·‖x − x̄‖;
  - zusätzlich ‖r‖ ≤ tol·‖b‖ verlangen, mit einer Rundungsuntergrenze c·ε·(‖b‖ + ‖diag⊙x‖) als Ausweg für ausgelöschtes b.
- **Wirkung auf alle Nutzer prüfen:** implizite Schritte, stationär, Druckprojektion. Toleranzen der Modi Interaktiv/Genau (`docs/architecture.md`) bleiben als Zahlen gleich, außer es ist begründet nötig.
- **Kühlkörper-Beispiel** zurück auf „Interaktiv“ stellen, wenn der Fehler behoben ist (über den Erzeuger `tests/unit/gallery/project-example-builders.ts`, `HEAT2D_WRITE_EXAMPLES=1`), und den Physiktest des Beispiels entsprechend erweitern (beide Modi richtig).
- **Laufzeit:** Iterationszahlen/Zeiten für die Beispielszene und ISO 10211 Fall 1/2 vorher/nachher messen und dokumentieren; keine deutliche Verlangsamung im CPU-Modus (Richtwert: „stationär lösen“ ≤ 1,5-fach bisher bei den Fällen, die schon richtig waren).
- **Doku:** `docs/architecture.md` (Abbruchkriterium), `docs/testing.md` falls neue Testklassen, Aufarbeitung `docs/research/Task_58-abbruchkriterium.md` (kurz, mit Quellen), `CHANGELOG.md` unter „Unveröffentlicht“ → „Behoben“.

**Gehört nicht dazu:**

- Änderungen am GPU-Löser (dort stimmt der Wert), außer die Analyse zeigt denselben Fehler dort – dann melden, nicht stillschweigend ändern.
- Neue Physik, neue Löser, Änderungen am Dateiformat.
- Versionsnummer, Release.

## Research vorab

Kurz, im selben Arbeitsgang, Ergebnis in `docs/research/Task_58-abbruchkriterium.md`:

1. Abbruchkriterien für (vorkonditioniertes) CG: normweiser Rückwärtsfehler (Rigal/Gaches, Higham „Accuracy and Stability“, Kap. 7), Fehlerschätzer in der Energienorm (Hestenes-Stiefel; Strakoš/Tichý), Empfehlungen von Arioli (2004) für FEM/FV-Systeme. Welche Skalierung ist bei M mit großem konstantem Anteil in x (Temperaturen in Kelvin!) sinnvoll?
2. Wie definiert der GPU-Löser sein Kriterium (`src/sim/gpu/`, Mehrgitter-PCG) – kann die f64-Referenz dieselbe Definition tragen?

## Umsetzungsschritte

1. Dokus und Aufarbeitungen lesen, Fehler reproduzieren (Tests rot).
2. Ursache messen und festhalten.
3. Kriterium entscheiden (Research), minimal umsetzen, Tests grün.
4. Alle Nutzer und bestehende Orakel prüfen; Laufzeit messen.
5. Kühlkörper-Beispiel auf „Interaktiv“ zurückstellen, Doku, Changelog.
6. Komplette Suite, Abschluss nach `Roadmap/AGENTS.md`.

## Tests

- **Orakel:** analytische Lösungen (1D-Stab mit Quelle/Robin, Schichtwand) und `solveSteady` mit tol 1e-12 – nie die GPU-Ausgabe.
- **Neu:** Minimalbeispiel an `solvePcg`; Kühlkörper und Leiterplatte stationär/Interaktiv im f64-Pfad (Abweichung der Höchsttemperatur ≤ 1e-3·ΔT vom Referenzwert, Feld nicht gleichförmig); Rundungsuntergrenze (ausgelöschtes b: große Δt, adiabate Box) konvergiert weiter ohne `ConvergenceError`.
- **Bestehende Tests:** nicht ändern, löschen oder abschwächen. Achtung: Ein anderes Abbruchkriterium verschiebt Ergebnisse im Rahmen der Toleranz. Prüfen, ob Tests feste Zahlen/Prüfsummen aus f64-Läufen halten (bitgleich-Tests, Berichts-Prüfsummen `tests/unit/report/fixtures/`, Raster-/Beispiel-Fixtures, Iterationszahlen). Wird einer davon rot, **anhalten und berichten** (welcher Test, alte/neue Zahl, warum die neue richtig ist) – die Freigabe für eine Anpassung gibt nur der Nutzer. Bevorzugt eine Lösung, die bisher richtige Läufe unverändert lässt (z. B. zusätzliches Kriterium, das nur beim Fehlerfall greift).
- Eigene Tests auch mit `TZ=UTC`; dann `npm run check`, `npm run lint`, `npm run build`, am Ende komplettes `npm test`.

## Entscheidungen per Delegation

- **Ursache nachgewiesen (2026-12-11, gemessen):** Kühlkörper A stationär „Interaktiv“: 0 Iterationen, η = 1,48·10⁻⁶ ≤ 1e-5, ‖r‖/‖b‖ = 1,18, Feldfehler 48,7 K (0,87·ΔT), Feld gleichförmig 306,214 K; B/C ebenso (η 1,49/1,39·10⁻⁶); Leiterplatte 0 Iterationen, η = 1,05·10⁻⁶, ‖r‖/‖b‖ = 1,29, 52,3 K; Leiterplatte „Genau“ nur knapp (16 Iterationen, ‖r‖/‖b‖ = 0,11, 0,059 K = 8,8·10⁻⁴·ΔT). Mechanismus wie vermutet: Die Deflation setzt x konstant (≈ 8 K), M·1 ist nur die Robin-Senke, aber ‖diag⊙x‖ ≈ 4kγ√n ≫ ‖b‖. Zusätzlich gefunden: **implizite Schritte** (Leitungs-Zeitraffer im CPU-Modus) bei „Interaktiv“ je Schritt bis 5 K (Kühlkörper) bzw. 19 K (Leiterplatte) daneben.
- **Korrektur:** Zusatzbedingung strukturierter Rückwärtsfehler η_S = ‖r‖/(‖b‖ + ‖f(x)‖) mit Flussbeträgen f_p = Σ G|x_p − x_N| + Senke_p|x_p| (`PcgOptions.fluxMagnitude`, geliefert von `implicit.ts`); Abbruch bei η ≤ tol und (η_S ≤ tol oder η ≤ `ROUNDING_FLOOR` = 1e-13). Begründung/Quellen: `docs/research/Task_58-abbruchkriterium.md` (Rigal/Gaches, Oettli/Prager, Higham Kap. 7; Arioli 2004, Strakoš/Tichý 2002 als verworfene Alternative Energienorm). Gewählt, weil η ≤ tol notwendig bleibt (richtige Läufe halten an derselben Stelle, ISO 10211 bitgleich), η_S den Konstantmode und lokale Fast-Nullmoden (Metallkörper in Luft) nicht mitzählt und die Rundungsuntergrenze über η erhalten bleibt (tol ≤ 1e-13 unverändert).
- `relativeResidual` meldet weiter η (Anzeige/Berichte unverändert); `ConvergenceError` meldet η_S, wenn nur dieses verfehlt wurde. Druckprojektion (`flow.ts`) ohne η_S. Toleranzen der Modi unverändert (1e-5/1e-6).
- GPU nicht geändert: Energienorm-Kriterium (Task_11) ist vom Konstantmode nicht betroffen.
- Kühlkörper-Beispiel zurück auf „Interaktiv“ (Erzeuger + `HEAT2D_WRITE_EXAMPLES=1`, eine Zeile in der JSON). Der bestehende Physiktest des Beispiels läuft damit in „Interaktiv“; beide Modi prüft der neue `tests/unit/gallery/steady-modes.test.ts`.

## Offene Fragen

- Keine.

## Testergebnis (2026-12-11)

- Neue Tests zuerst rot (0 Iterationen bzw. 48,7 K / 115 K Fehler), nach der Korrektur grün: `tests/unit/sim/ref/pcg-stopping.test.ts` (8), `tests/unit/gallery/steady-modes.test.ts` (4), auch mit `TZ=UTC`.
- `npm run test:unit` (TZ=UTC): 268 Dateien, 1998 bestanden, 1 übersprungen (Fixture-Schreiber). `npm run check` 0 Fehler, `npm run lint` 0 Fehler (4 alte Warnungen in fremden Dateien), `npm run build` ok.
- Komplettes `npm test`: 2337 bestanden, 1 übersprungen, 2 fehlgeschlagen – nur die bekannten `tests/browser/ui/history.test.ts:97` (GPU und CPU-Modus). Kein bestehender Test geändert.

## Erkenntnisse für Folge-Agenten

- **Normweiser Rückwärtsfehler mit ‖diag⊙x‖ ist bei Wärmeleitung kein Genauigkeitsmaß**, sobald x einen großen Anteil hat, den M fast annulliert (Kelvin-Offset, mittlerer Anstieg, Metallkörper als Ganzes). Grobe Toleranzen (1e-5) werden dann ohne Iteration „erreicht“. Abbruchmaße immer offset-unempfindlich definieren (Flussform / Energienorm) und an Szenen mit Metall in Luft, feinem Gitter und schwachem Robin-Rand prüfen – ISO 10211 deckt das nicht ab (dort bitgleich).
- Messwerte vorher → nachher (MGPCG, stationär, Fehler/ΔT gegen tol 1e-12): Kühlkörper A Interaktiv 0 → 11 It., 8 → 80 ms, 0,87 → 1,4·10⁻⁷; B 0 → 13 (91 ms); C 0 → 15 (109 ms); Kühlkörper „Genau“ unverändert (12/16/16 It.); Leiterplatte Interaktiv 0 → 32 It. (5 → 168 ms, 0,79 → 2,1·10⁻⁶), Genau 16 → 46 It. (85 → 239 ms, 8,8·10⁻⁴ → 1,5·10⁻⁹); ISO 10211 Fall 1/2 in allen Modi bitgleich (6/7/11 bzw. 7/9/12 It.). Bei tol 1e-10 Kühlkörper C 16 → 23 It. (1,37×). Langsamer werden nur Läufe, die vorher ungenau waren.
- Implizite Schritte (Standard-tol 1e-10) ändern sich bei Metall in Luft im Rahmen der alten Toleranz (Kühlkörper C max. 8,5·10⁻⁷ K, Leiterplatte 8,6·10⁻⁸ K gegen vorher); keine Prüfsumme/Fixture im Test betroffen (Berichts-Prüfsummen, Raster-Fixtures, bitgleiche Verlaufstests grün).
- Der alte Lauf lässt sich zum Vergleich mit `fluxMagnitude: undefined` in den Optionen von `solveSteady`/`stepImplicit` nachstellen (die Optionen des Aufrufers überschreiben die von `implicit.ts`).
