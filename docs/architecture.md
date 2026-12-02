# Tech-Stack und Architektur

> Wann lesen: vor Strukturänderungen, neuen Komponenten, neuen Abhängigkeiten oder GPU-Code.

## Tech-Stack

- Sprache: TypeScript 6 (strict, `noUncheckedIndexedAccess`). TypeScript 7 erst, wenn `svelte-check` es unterstützt.
- GPU: WebGPU mit direkt geschriebenem WGSL. Keine höheren GPU-Frameworks (Taichi, TypeGPU, Three.js) als Fundament – Begründung im Recherchebericht (`reports/`).
- Oberfläche: Svelte 5 (Runes) für Panels, Inspector, Graphen. Das Simulationsfeld (Canvas + WebGPU) ist frameworkunabhängig.
- Build: Vite 8. Desktop-Hülle: Tauri 2 (ab Task_22).
- Typen für WebGPU: `@webgpu/types`.

## Architektur

Strikte Schichten, Abhängigkeiten nur von oben nach unten:

1. **Kern** (`src/core/`): Dokumentmodell, Formen, Materialien, Randbedingungen, Einheiten, Serialisierung, Kommandos. Kein DOM, keine GPU.
2. **Simulation** (`src/sim/`): Löserschnittstelle mit zwei Implementierungen – GPU-Löser (WGSL) und CPU-Referenzlöser in f64 (`Float64Array`). Der Referenzlöser ist Testorakel und CPU-Fallback. Kein DOM.
3. **Visualisierung** (`src/render/`): Farbskalen, Isothermen, Pfeile, Partikel – WebGPU-Renderpässe bzw. Canvas-2D im CPU-Modus.
4. **Oberfläche** (`src/ui/`): Svelte-Komponenten, Werkzeuge, i18n.

Leitlinien (verbindlich, Begründung in `reports/` und `Roadmap/README.md`):

- Finite Volumen in Flussform; harmonisches Mittel der Leitfähigkeit an Flächen; jedes Gleichungssystem wird auf Toleranz gelöst, nie mit fester kleiner Iterationszahl.
- f32 auf der GPU in Differenzform (T − T_ref); Reduktionen paarweise; Endbilanzen in f64 auf der CPU.
- Kein Readback pro Teilschritt; Sensoren/Bilanz über kleinen Buffer und asynchronen Readback-Ring.
- Geräteverlust (`device.lost`) wird behandelt: alle GPU-Ressourcen neu erzeugen.
- WGSL-Shader liegen als `.wgsl`-Dateien neben dem TS-Modul und werden per `?raw` importiert.

## Umgebung

- Node ≥ 24 (entwickelt mit Node 26), Paketmanager ausschließlich npm (`package-lock.json` wird versioniert).
- Playwright-Chromium für Browser-/GPU-Tests: `npx playwright install chromium`.

## Offene Entscheidungen

- Keine.

---
Pflege: Bei Änderungen an Stack oder Architektur diese Datei sofort aktualisieren.
