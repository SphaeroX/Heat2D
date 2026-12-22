# Heat2D

Interaktiver 2D-Simulator für Wärmeleitung, Konvektion und Wärmestrahlung im Stil von Energy2D, mit GPU-Löser (WebGPU/WGSL), TypeScript, Svelte 5 und Vite; Desktop über Tauri 2. Physikalische Korrektheit ist das Hauptziel: Jede Zahl muss gegen ein unabhängiges Orakel geprüft sein.

## Oberste Regeln

1. **Test-Driven Development ist Pflicht.** Immer zuerst einen fehlschlagenden Test mit Vitest schreiben, dann den minimalen Code, dann refaktorieren (Red, Green, Refactor). Kein Produktivcode ohne vorher fehlschlagenden Test. Bugfixes beginnen mit einem Test, der den Fehler reproduziert.
   - Bestehende Tests nie ändern, löschen oder abschwächen, um Grün zu erreichen. Schlägt ein Test fehl, wird die Implementierung korrigiert. Ist der Test selbst falsch, begründen und Freigabe einholen.
   - Reparaturbudget: höchstens 3 Versuche pro fehlschlagendem Test, danach anhalten und berichten (welche Tests, was versucht, Vermutung zur Ursache).
   - **Zwei Teststufen.** Nach einer Aufgabe bzw. einem Task nur die Tests ausführen, die zu dieser Änderung gehören (gezielter Befehl, siehe `docs/testing.md`), nie die komplette Suite. Die **Gesamt-Suite** läuft nur vor `git push`, vor einem Merge in `main`, vor einem Release und am Ende der Roadmap; der `pre-push`-Hook (`.githooks/pre-push`) erzwingt das. Ist sie rot, wird nicht gepusht, sondern die Regression zuerst behoben.
   - Physik- und Numerik-Tests prüfen gegen analytische Lösungen, veröffentlichte Benchmarks oder den f64-Referenzlöser – nie gegen die eigene GPU-Ausgabe.
2. **Dokumentation aktuell halten.** Ändert sich Tech-Stack, Architektur, Konventionen, Code-Style oder Testing, aktualisiere sofort im selben Arbeitsschritt die passende Datei in `docs/`. Eine Aufgabe ist erst erledigt, wenn `docs/` stimmt.
3. **Nur npm.** Abhängigkeiten ausschließlich mit `npm install` (Lockfile `package-lock.json`), Node ≥ 24. Keine anderen Paketmanager.
4. **Komplexe Aufgaben laufen über die Roadmap.** Prüfe vor jeder neuen Aufgabe, wie groß sie ist.
   - **Komplex** (neues Feature, Änderung über mehrere Module oder viele Dateien, Architektur- oder Schnittstellenänderung, mehrere Arbeitsschritte, unklare Anforderungen): Nicht direkt umsetzen. Zuerst einen Task in `Roadmap/Tasks/` anlegen, nach den Regeln in `Roadmap/AGENTS.md`, und erst dann abarbeiten.
   - **Einfach** (Bugfix an einer Stelle, kleine Anpassung in wenigen Dateien, Tippfehler, Konfigurationsdetail, Doku-Korrektur): Direkt umsetzen, ohne Task. TDD und Doku-Pflege gelten trotzdem.
   - Im Zweifel kurz beim Nutzer nachfragen, ob ein Task angelegt werden soll.

## Roadmap

Arbeit an Roadmap-Tasks richtet sich nach [Roadmap/AGENTS.md](Roadmap/AGENTS.md). Aktuelle Task-Dateien liegen in `Roadmap/Tasks/`; der nächste Task ist der mit der kleinsten Nummer (eine `RUN_`-Datei ist der laufende Task). Projektgedächtnis: [Roadmap/README.md](Roadmap/README.md).

## Befehle

```bash
npm install                 # Abhängigkeiten
npx playwright install chromium   # Browser für GPU-/E2E-Tests
npm run dev                 # Entwicklungsserver
npm run build               # Produktions-Build
npm run build:mcp           # MCP-Server bauen (dist-mcp/main.js, Einrichtung docs/mcp.md)
npm run build:mcp-package   # npm-Paket heat2d-mcp nach mcp-package/ (nicht veröffentlichen ohne Freigabe)
npm run tauri build         # Windows-Desktop-App + Installer (Rust nötig), danach npm run test:desktop
npm run licenses            # THIRD_PARTY_LICENSES.md neu erzeugen (nach Abhängigkeitsänderungen)
npx vitest run tests/unit/foo.test.ts   # Task-Tests: einzelne Datei (nach jeder Aufgabe)
npx vitest run tests/unit/sim/ref       # Task-Tests: Ordner
npm test                    # Gesamt-Suite Teil 1: alle Vitest-Tests (nur vor Push/Merge/Release)
npm run test:e2e            # Gesamt-Suite Teil 2: Playwright App + PWA (nur vor Push/Merge/Release)
npm run lint                # Biome Lint
npm run format              # Biome Format
npm run check               # Typprüfung inkl. Svelte
```

## Dokumentation (bei Bedarf laden)

Lies nur die Dateien, die für deine aktuelle Aufgabe relevant sind:

- [docs/architecture.md](docs/architecture.md) – Lies das vor Strukturänderungen, neuen Komponenten, Abhängigkeiten oder GPU-Code. Tech-Stack, Schichten, Numerik-Leitlinien.
- [docs/testing.md](docs/testing.md) – Lies das, bevor du Tests schreibst oder die Test-Konfiguration änderst. Vitest-Projekte, GPU-Tests, Fertig-Kriterien.
- [docs/code-style.md](docs/code-style.md) – Lies das vor dem Schreiben oder Formatieren von Code. Einheiten, Tokens, i18n, WGSL-Stil.
- [docs/conventions.md](docs/conventions.md) – Lies das bei Benennung, Dateiorganisation oder Commits.
- [docs/project-brief.md](docs/project-brief.md) – Lies das, wenn Ziel, Umfang oder Nicht-Ziele unklar sind.
- [docs/design.md](docs/design.md) – Lies das, bevor du an der Oberfläche arbeitest. Tokens, Komponenten, Farbskalen, Touch-/Fokusregeln, Editor-Layout; Quellen unter `docs/design/`.
- [docs/materials.md](docs/materials.md) – Lies das, bevor du Stoffwerte änderst oder ergänzt. Generierte Liste der Materialbibliothek mit Quellen.
- [docs/api.md](docs/api.md) – Lies das, bevor du Kommandos, Skripte oder die MCP-Anbindung nutzt oder änderst. Generiert aus `src/api/catalog.ts`.
- [docs/mcp.md](docs/mcp.md) – Lies das, bevor du den MCP-Server, die Brücke zur App, die Anleitungen für KI-Modelle (`src/api/guides/`) oder die Einrichtung in MCP-Clients änderst. Ändern sich Kommandos, Standardwerte oder Grenzen, die betroffene Anleitung mitpflegen.
- [docs/scene-format.md](docs/scene-format.md) – Lies das, bevor du Dokumentmodell, Szenendateien, Kommando-API oder Teilen änderst. JSON-Format v1, Einheiten, Versionierung.
- [docs/project-format.md](docs/project-format.md) – Lies das, bevor du Projekte mit Varianten (Fälle), Projektdateien, `case.*`/`project.*` oder die Variantenleiste änderst.
- [docs/user-guide.md](docs/user-guide.md) – Kurzanleitung für Nutzer (Funktionsumfang und Grenzen); bei neuen Funktionen oder geänderten Grenzen mitpflegen.
- `docs/research/` – Lies die passende Aufarbeitung, bevor du Physik oder Numerik änderst.
- [Roadmap/AGENTS.md](Roadmap/AGENTS.md) – Lies das, bevor du einen Task anlegst oder abarbeitest.

## Grenzen

- Kein Energy2D-Quelltext und keine Energy2D-Beispieldateien übernehmen (Lizenz ungeklärt).
- `reports/` und `research_notes/` sind Quellmaterial: lesen, nicht verändern.
- Keine Secrets oder API-Schlüssel committen.
