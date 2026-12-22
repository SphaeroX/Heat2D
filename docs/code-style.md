# Code-Styling und Formatierung

> Wann lesen: vor dem Schreiben, Ändern oder Formatieren von Code.

## Werkzeuge

- Formatter und Linter: Biome – `npm run format`, `npm run lint`. Konfiguration in `biome.json` ist maßgeblich.
- Typprüfung inkl. Svelte: `npm run check` (svelte-check). Biome prüft Svelte-Dateien nur teilweise; `check` ist deshalb Pflicht.

## Verbindlich

- Physikalische Größen intern immer in SI-Basiseinheiten (m, s, K, W, kg, J). Umrechnung nur an der UI-Grenze über das Einheitenmodul `src/core/units/units.ts` (Eingaben mit `UnitInput.svelte`, Props `unit`/`depth`; Anzeigeeinheiten °C/K und W/m vs. W aus `src/ui/display-units.ts`). Leistungen bleiben intern W/m (je Meter Tiefe); W = W/m × Szenentiefe nur in der Anzeige.
- Variablen mit physikalischer Bedeutung tragen die Einheit im Doc-Kommentar, wenn sie nicht offensichtlich ist (`/** W/(m·K) */ k`).
- Keine Gestaltungswerte (Farben, Abstände, Schriftgrößen) im Code außerhalb der zentralen Token-Datei `src/ui/theme/tokens.css`. Ausnahme Datenfarben: die Kennfarbe je Bibliotheksmaterial (`color` in `materials.json`) ist ein Datenwert wie die Feldfarbskalen und erscheint nur als kleines Kennfarben-Quadrat im Dialog. Feldfarbskalen (Stützstellen) liegen in `src/render/colormap.ts` – sie sind Feld-, keine UI-Farben. `components.css` und `editor.css` sind wörtliche Kopien der Design-Blöcke und referenzieren nur Tokens; Komponenten-`<style>`-Blöcke nutzen nur `var(--…)`.
- Die drei Design-CSS-Dateien in `src/ui/theme/` sind von Biome ausgenommen (`biome.json`), damit sie mit dem Design identisch bleiben. Ebenso die Anleitungen `src/api/guides/*.md`: Biome füllt Tabellen mit Leerzeichen auf, die das KI-Modell mitlesen müsste. Für `*.svelte` sind `noUnusedVariables`, `noUnusedImports`, `useConst` und `useImportType` abgeschaltet (Biome sieht die Nutzung im Markup nicht); `npm run check` (svelte-check) prüft dort.
- Svelte 5: In `$effect` Werte vor optionalen Aufrufen lesen (`const n = x; obj?.f(n)`), sonst wird die Abhängigkeit bei `obj == null` nicht verfolgt.
- Alle sichtbaren Texte über i18n-Schlüssel, nie fest im Markup (`src/ui/i18n/de.ts` ist die Schlüsselreferenz, `en.ts` muss alle Schlüssel enthalten). Zahlen nur über `formatNumber`/`formatInteger`/`formatQuantity` (`src/ui/i18n/format.ts`): DE Dezimalkomma und U+202F als Tausendertrenner, EN Punkt/Komma, U+00A0 zwischen Zahl und Einheit, echtes Minuszeichen.
- WGSL: ein Kernel pro Datei oder klar getrennte Entry-Points; Workgroup-Größe als Konstante oben in der Datei.
- WGSL (seit Task_10): reservierte Wörter meiden (`target`, `sample`, `filter`, `module` …) – der Fehler zeigt sich nur in `getCompilationInfo()`/als stille Pipeline-Fehler; neue Shader-Module bekommen einen Kompilier-Test (Muster in `tests/browser/render/overlay.test.ts`). Gemeinsame Funktionen über Text-Einfügen (`face-flux.wgsl` vor dem Modul), nicht kopieren. Derivate (`dpdx`/`dpdy`) vor jeder datenabhängigen Verzweigung berechnen.
- Pipelines (seit Task_68): nie direkt `device.createComputePipeline`/`createRenderPipeline` – Rezept mit `computeRecipe`/`renderRecipe` (`src/sim/gpu/pipelines.ts`), Bindgruppen-Layouts über `bindGroupLayout(device, desc)` und Shadermodule über `shaderModule(device, label, code)` aus der Ablage; das Modul exportiert seine Rezeptliste (`…_PIPELINES`) und `src/ui/pipeline-warmup.ts` nimmt sie in den Start- oder Leerlaufsatz auf. Sichtbarkeit über `STAGE.COMPUTE`/`VERTEX`/`FRAGMENT`, nicht `GPUShaderStage` auf Modulebene. WGSL-Kommentare dürfen ausführlich bleiben (der Build entfernt sie).

## Empfehlung

- Reine Funktionen im Kern; Seiteneffekte (GPU, DOM) an den Rändern.
- Kurze Kommentare nur dort, wo Numerik oder Physik nicht selbsterklärend ist, mit Quellenverweis (`docs/research/…`).

---
Pflege: Bei Änderungen an Stil- oder Tool-Regeln diese Datei sofort aktualisieren.
