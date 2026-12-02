# Namenskonventionen und Best Practices

> Wann lesen: bei Benennung, Dateiorganisation, Commits und beim Anlegen neuer Komponenten.

## Namenskonventionen

- TS-Dateien und Ordner: `kebab-case.ts`; Svelte-Komponenten: `PascalCase.svelte`; WGSL: `kebab-case.wgsl`.
- Typen/Klassen: `PascalCase`; Funktionen/Variablen: `camelCase`; Konstanten: `UPPER_SNAKE_CASE`.
- i18n-Schlüssel: `bereich.element.zweck` (z. B. `toolbar.rect.tooltip`).
- Tests: siehe `docs/testing.md`.

## Struktur und Organisation

- Neue Physik oder Numerik gehört nach `src/sim/` (CPU-Referenz und GPU-Variante nebeneinander, gleiche Schnittstelle).
- Neue Szenenobjekte (Formen, Sensoren, Geräte) werden im Kern als Dokumenttyp mit Serialisierung und Kommando angelegt, bevor UI dafür entsteht. Ort: `src/core/scene/` (Typen, Prüfung in `validate.ts`, Kommando mit Inversem in `commands.ts`, Format in `docs/scene-format.md`).
- Dokumente sind unveränderlich; die UI ändert sie nur über `SceneHistory.execute(cmd)`. Simulationszustand (Feld, Zeit) gehört nie ins Dokument oder in die Historie.
- Jede Benutzeraktion ist ein Kommando der Kommando-API (ab Task_18); UI ruft keine Kernfunktionen direkt mutierend auf.

## Best Practices (projektspezifisch)

- Kein Energy2D-Quelltext und keine Energy2D-Beispieldateien übernehmen (Lizenz ungeklärt).
- Stoffwerte nur mit Quellenangabe in die Materialbibliothek (`src/core/materials/materials.json`, je Wert `refs.<größe>` mit Quelle, Fundstelle, Originalangabe); danach `docs/materials.md` neu erzeugen (`HEAT2D_WRITE_DOCS=1 npx vitest run tests/unit/core/materials/materials-doc.test.ts`). Keine Normtabellen kopieren.
- Dateiformat-Änderungen, die alte Dateien ungültig machen oder Bedeutungen ändern, erhöhen die Formatversion und bekommen eine Migration plus Test. Ein rein optionales neues Feld mit Standardwert (z. B. `scene.depth`, Task_08) bleibt in derselben Version (alte Dateien behalten ihre Bedeutung).

## Git

- Commit-Nachrichten: Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `chore:`, `refactor:`), Bezug auf den Task im Text (`Task_05`).
- Branch: Arbeit direkt auf `main`, ein Commit pro abgeschlossenem Task oder sinnvollem Zwischenschritt.

---
Pflege: Bei neuen Konventionen oder Komponenten diese Datei sofort aktualisieren.
