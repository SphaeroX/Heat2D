# Testing-Strategie

> Wann lesen: bevor du Tests schreibst oder die Test-Konfiguration änderst.

## Testing-Suite

- **Vitest 5** mit zwei Projekten (`vitest.config.ts`): `unit` (Node) und `browser` (echtes Chromium über Playwright, mit WebGPU-Flags). Ein Runner für Logik- und GPU-Tests, nativ mit Vite/TypeScript.
- **Playwright Test** für wenige End-to-End-Abläufe der fertigen App (`playwright.config.ts`, entsteht mit dem ersten E2E-Test).

## TDD-Ablauf (verbindlich)

1. Red: Test schreiben, ausführen, Fehlschlag prüfen.
2. Green: minimalen Code schreiben, bis der Test besteht.
3. Refactor: aufräumen, Tests bleiben grün.

## Befehle

```bash
npm test                                   # alle Vitest-Projekte
npm run test:unit                          # nur Node-Tests
npm run test:browser                       # nur Browser-/GPU-Tests
npx vitest run tests/unit/foo.test.ts      # einzelne Datei
npx vitest run -t "Name des Tests"         # einzelner Test
npm run test:watch                         # Watch-Modus (unit)
npm run test:e2e                           # Playwright-E2E
```

## Welche Tests wann ausführen

- Änderungen in `src/core/` oder am Referenzlöser → `npm run test:unit`.
- Änderungen an WGSL, GPU-Orchestrierung oder Rendering → `npm run test:browser`.
- Änderungen an gemeinsam genutzten Schnittstellen (Löserschnittstelle, Dokumentmodell) → `npm test`.

## Fertig-Kriterien

1. `npm test` grün.
2. `npm run lint` und `npm run check` ohne Fehler.
3. Kein bestehender Test wurde geändert, gelöscht oder abgeschwächt (außer ausdrücklich beauftragt).

## Harte Regeln

- Bei fehlschlagendem Test wird die Implementierung korrigiert, nicht der Test.
- Höchstens 3 Reparaturversuche pro fehlschlagendem Test; danach anhalten und berichten.
- Physik-Tests prüfen gegen unabhängige Orakel (analytische Lösungen, veröffentlichte Benchmarks, f64-Referenzlöser), nie gegen Ausgaben der eigenen GPU-Implementierung.

## Teststruktur

- Ablage: `tests/unit/**/*.test.ts` (Node) und `tests/browser/**/*.test.ts` (Chromium/WebGPU); E2E in `tests/e2e/`.
- Namensschema: `<modul>.test.ts`, gespiegelt zur Struktur unter `src/`.
- Langsame Benchmark-Tests (Konvektion, Zylinder) tragen `bench` im Dateinamen (`*.bench.test.ts`) und laufen in `npm test` mit.
- GPU-Tests: Headless-Chromium kann auf einen Software-Adapter fallen. Tests prüfen `navigator.gpu` und melden einen fehlenden Adapter als Fehler, nicht als Skip – ausgenommen ausdrücklich gekennzeichnete Fallback-Tests.
- Toleranzen für f32-GPU vs. f64-Referenz stehen im jeweiligen Test mit Begründung.

---
Pflege: Bei Änderungen an Testing-Suite oder -Strategie diese Datei sofort aktualisieren.
