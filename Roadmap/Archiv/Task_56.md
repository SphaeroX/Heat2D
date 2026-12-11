# Task_56: Galerie-Beispiele für Varianten, Vergleich, Optimierer und Objektfang

> ## ⚠️ PFLICHT – BEVOR DU IRGENDETWAS ANDERES TUST
>
> 1. **Lies als Allererstes die Datei `AGENTS.md` im übergeordneten Ordner `Roadmap/`** (von hier: `../AGENTS.md`) und befolge sie strikt.
> 2. **Deine allererste Aktion** ist, diese Datei in `RUN_Task_56.md` umzubenennen, um den Task als laufend zu markieren. Das passiert **noch bevor irgendein Code geschrieben** wird.

## Ziel

Die Galerie zeigt die Funktionen aus Release 1.3.0 (Task_49 bis Task_55) an fertigen Beispielen: Projekte mit mehreren Varianten, die sich direkt rechnen, vergleichen, als Vergleichsbericht ausgeben und optimieren lassen. Auftrag des Nutzers (2026-12-11, nach dem Release 1.3.0): „mach dazu noch ein paar Beispiele in der Galerie“.

## Kontext & Abhängigkeiten

- **Galerie (Task_21):** `src/gallery/examples.ts` (`GALLERY`, `GalleryExample` mit `file` = Szenendatei v1 als Rohtext, Kategorien `CATEGORY_TITLE`), Dialog `src/ui/components/GalleryDialog.svelte`, Öffnen in `src/ui/App.svelte`; Szenen in `src/core/scene/examples/*.json`. Regeln je Beispiel (Tests `tests/unit/gallery/gallery.test.ts`, `tests/browser/ui/gallery.test.ts`): nur Bibliotheksmaterialien, jeder Körper ≥ 10 Zellen, keine Warnung der Genauigkeitsampel, Erklärung DE/EN. Die Galerie kann bisher **nur Szenen**, keine Projekte öffnen.
- **Projekte und Varianten (Task_50–53):** `src/core/project/` (Format `heat2d-project` v1, `docs/project-format.md`), `ProjectSession`, `basedOn` (Vorlage), Ergebnisse je Variante (`results.ts`, Fingerabdruck, „veraltet“), Lauf-Einstellungen, Vergleichs-Einstellungen (`case.setCompare`), API `project.load`.
- **Optimierer (Task_55):** `src/api/optimize-run.ts`, Dialog `OptimizeDialog.svelte`; Standard „rote Genauigkeitsampel zählt nicht“ – ein Beispiel für den Optimierer muss so aufgelöst sein, dass die Ampel im ganzen Suchbereich nicht rot wird (siehe Erkenntnisse in `Roadmap/Archiv/Task_55.md`).
- **Objektfang (Task_49):** `src/ui/editor/object-snap.ts`; bündig liegende Körper haben exakt gleiche Kantenwerte.
- **Design:** Design-Entscheidungen sind an den Agenten delegiert (Nutzer, 2026-12-03), nur Tokens; Änderungen an der Galerie in `docs/design.md` und im Design-Artefakt nachziehen (Design-Kopie-Tests).
- **Grenze:** Keine Energy2D-Dateien oder -Szenen übernehmen; alle Beispiele sind eigene Entwürfe.

## Umfang

**Gehört dazu:**

- **Galerie öffnet Projekte:** `GalleryExample` bekommt die Möglichkeit, statt einer Szene eine Projektdatei zu tragen (z. B. `project?: string`, Rohtext einer `.heat2d-project.json` unter `src/core/project/examples/`). „Öffnen“ lädt das Projekt über denselben Weg wie „Datei → Öffnen“ (Variantenleiste erscheint, aktive Variante laut Datei). Die Karte zeigt ein Badge „Varianten“ (mit Anzahl) – Form und Text, nicht nur Farbe. Neue Kategorie „Varianten und Optimierung“ (DE/EN).
- **Beispiele (mindestens vier, eigene Entwürfe, je mit Erklärung DE/EN, die sagt, was man als Nächstes klickt):**
  1. **Dämmung vergleichen:** Außenwand mit drei Varianten (ohne Dämmung, Dämmung dünn, Dämmung dick; `basedOn` = A), Wärmestrom-Sensor und Thermometer an der Innenoberfläche, Lauf-Einstellung stationär, Zielgröße Wärmestrom (kleiner ist besser). Zeigt: Rechnen, Vergleichsansicht, Δ zur Bezugsvariante, Vergleichsbericht.
  2. **Kühlkörper-Varianten:** Chip auf Kühlkörper mit 2–3 Rippenformen (wenige dicke gegen viele dünne Rippen, gleiche Grundplatte), reine Wärmeleitung mit Robin-Rand (läuft auch im CPU-Modus), Zielgröße Höchsttemperatur des Chips. Zeigt: Änderungsliste und Ursprungs-Überlagerung gegenüber A, Differenzfeld.
  3. **Optimierer – Dämmdicke für einen Soll-Wärmestrom oder Lage einer Wärmequelle:** eine Variante, so aufgelöst, dass die Ampel im Suchbereich nicht rot ist; die Erklärung nennt Stellgröße, Grenzen und Zielgröße zum Eintragen im Dialog „Optimieren“. Wenn das Projektformat Optimierer-Voreinstellungen nicht speichert (prüfen; Format nicht dafür erweitern), stehen die Werte nur im Erklärtext. Erwartetes Optimum mit analytischem Orakel aus `docs/research/Task_55-optimierer.md` (Orakel A oder B, auf die feinere Szene übertragen und neu hergeleitet).
  4. **Bündig gebaut (Objektfang):** Szene oder Projekt aus mehreren exakt aneinanderliegenden Körpern (z. B. mehrschichtiger Wandaufbau mit Fensterrahmen oder ein Bauteil aus Rechtecken), Variante B mit einem verschobenen/geänderten Körper – zeigt Objektfang beim Weiterzeichnen und „Zurücksetzen“ auf die Vorlage.
  - Optional ein fünftes: **Schnittserie** eines kleinen, selbst erzeugten 3D-Modells (prozedural erzeugtes STL, klein genug zum Einbetten) als Varianten – nur, wenn es ohne großes Asset geht.
- **Gespeicherte Ergebnisse:** Entscheide, ob die Beispielprojekte Ergebnisse mitliefern (sofort vergleichbar, aber größere Dateien und Fingerabdruck muss stimmen) oder ohne Ergebnisse kommen („Rechnen“ ist der erste Klick). Empfehlung: ohne Ergebnisse, Dateien klein halten; Entscheidung begründen.
- **Doku:** `docs/user-guide.md` (+ `.en`), `docs/design.md` (+ Artefakt), `docs/testing.md`, `docs/architecture.md` (Galerie trägt Projekte), `CHANGELOG.md` (Abschnitt „Unveröffentlicht“), `README.md` falls die Galerie dort beschrieben ist.

**Gehört nicht dazu:**

- Neue Physik, neue Löserfunktionen, Erweiterung des Projektformats.
- Lektionen (`src/gallery/lessons.ts`) zu den neuen Funktionen.
- Release/Versionssprung (entscheidet der Nutzer).

## Research vorab

- Keine eigene Recherche nötig. Stoffwerte nur aus der Materialbibliothek (`docs/materials.md`). Analytische Sollwerte: ebene Wand mit Schichten q = ΔT / (Σ dᵢ/kᵢ + 1/h); Orakel aus `docs/research/Task_55-optimierer.md`.

## Umsetzungsschritte

1. Tests zuerst (rot): Galerie-Regeln für Projektbeispiele (jede Variante erfüllt die Szenenregeln; Projekt lädt verlustfrei; `basedOn` gültig; Badge/Kategorie), dann `GalleryExample` und Öffnen erweitern.
2. Beispiel 1 mit Physik-Test (f64-Referenzlöser, kopflos über `case.run`/`case.compare` gegen die analytische Schichtwand), dann Beispiele 2–4 (je Test: lädt, rechnet, Ampel nicht rot, erwartete Rangfolge bzw. erwartetes Optimum).
3. Oberfläche: Badge, Kategorie, Texte DE/EN; Browser-Test (Karte öffnen → Variantenleiste mit erwarteter Anzahl) und E2E-Spec (Beispiel 1 öffnen, alle rechnen, Vergleich zeigt beste Variante).
4. Doku, Changelog, Design-Artefakt.

## Tests

- Unit: `tests/unit/gallery/` (neue Datei für Projektbeispiele; bestehende Tests unverändert grün), Physik-Orakel je Beispiel gegen analytische Lösung bzw. f64-Referenzlöser – nie gegen GPU-Ausgabe.
- Browser: Galerie öffnet Projektbeispiel; Beispiele laufen ohne Ampel-Warnung (wie bestehende Galerie-Tests).
- E2E: eine Spec für den Weg Galerie → Rechnen → Vergleich.
- `npm run check`, `npm run lint`, einmal komplettes `npm test`.

## Entscheidungen per Delegation

- **Galerie trägt Projekte über `project?: string`, `file` bleibt Pflicht:** Für Projektbeispiele ist `file` die serialisierte Szene der aktiven Variante (abgeleitet beim Import). So gelten alle Szenen-Regeln und die bestehenden Galerie-Tests (Unit, Browser, `GALLERY.length` 10–20) unverändert; geöffnet wird mit `loadProject(galleryProject(g))` (Szene → Projekt mit einer Variante, wie Datei → Öffnen). Lektionen öffnen weiter Szenen.
- **Ohne gespeicherte Ergebnisse:** Dateien bleiben klein (8–19 KB statt bis zu ~0,5 MB mit Feldern), „Alle rechnen“ ist der erste Klick und genau das, was das Beispiel zeigen soll, und es gibt kein Risiko, dass eine spätere Änderung am Fingerabdruck die mitgelieferten Ergebnisse als „veraltet“ markiert. Test: `result` fehlt in jeder Variante.
- **Optimierer-Beispiel als Szene, nicht als Projekt:** Ein Projekt mit einer Variante wäre beim Speichern ohnehin eine Szene; das Format bleibt unverändert. Stellgröße („Dämmkern (EPS)“, Breite 50–300 mm), Zielgröße („Wärmestrom durch die Wand“, Sollwert 6,25 W/m ⇔ U = 0,25 W/(m²·K)) und erwartetes Ergebnis (≈ 131 mm) stehen im Erklärtext; ein Test prüft, dass sie dort stehen.
- **Kühlkörper-Beispiel mit Lauf-Einstellung „Genau“:** Im Modus „Interaktiv“ liefert der stationäre Lauf im f64-Kern für diese Szene ein gleichförmiges Feld (siehe Erkenntnisse); mit „Genau“ stimmt er auf < 10⁻³ K mit `solveSteady` (tol 10⁻¹²). Physik: nur Leitung mit Robin-Rand (h = 10 W/(m²·K) an 25 °C), Chip 20 W/m. Varianten: 4 × 5 mm, 8 × 2,5 mm (gleiche Aluminiummenge), 8 × 2,5 mm 5 mm länger. Gemessen (f64, Genau): Chip max 354,91 / 353,11 / 347,36 K.
- **Bündig gebaut:** Höhe 2,0 m statt 1,2 m und Stütze in der Mitte (0,9–1,1 m), damit der Sensor „ungestörte Wand“ 0,8 m von der Stütze entfernt liegt (Störung ~e^(−π·0,8/0,3) ≈ 2·10⁻⁴). Die Kanten werden verkettet erzeugt (`exactSpan`, Nachbarkante = tatsächlicher Kantenwert des Vorgängers), weil beide Kanten eines Rechtecks in Gleitkomma nicht immer gleichzeitig exakt treffbar sind (z. B. [0,24; 0,3]).
- **Badge:** `.badge.badge--outline` „{n} Varianten“ (i18n `gallery.cases`, Tooltip `gallery.casesHint`), kein neues CSS, kein Symbol. Das Design-Artefakt hat keine Galerie-Ansicht; Beschreibung in `docs/design.md` (Galerie-Abschnitt).
- **Kategorie** `cases` „Varianten und Optimierung“ / „Variants and optimisation“ als sechste Kategorie (19 Beispiele, Obergrenze des bestehenden Tests 20).
- **Keine Schnittserie** (optional): bräuchte ein 3D-Modell als Asset.

## Offene Fragen

- Keine. Zahl und Auswahl der Beispiele oben sind Vorgabe der Hauptsitzung (Auslegung des Nutzerwunschs „ein paar Beispiele“); Abweichungen begründen.

## Erkenntnisse für Folge-Agenten

- **Angepasster bestehender Test:** `tests/e2e/gallery.spec.ts:16` prüfte fest `toHaveCount(15)` Galerie-Karten; mit den vier neuen Beispielen sind es 19. Die Hauptsitzung hat die Zahl auf 19 gesetzt (einzige Änderung; Begründung: Der Nutzer hat die zusätzlichen Beispiele beauftragt, die Kartenzahl folgt zwingend daraus). Kein anderer bestehender Test geändert.
- **Vorbestehender Fehler im stationären f64-Lauf (nicht behoben, keine neue Physik im Auftrag):** `case.run` stationär im Modus „Interaktiv“ (tol 1e-5) liefert im CPU-/kopflosen Pfad für Szenen mit Metall (Aluminium) in Luft auf feinem Gitter ein **exakt gleichförmiges Feld** (min = max): Kühlkörper-Beispiel 306,214 K statt Chip max 354,91 K; ebenso das bestehende Galerie-Beispiel „Leiterplatte mit Chip“ (gleichförmig 314,329 K). Mit „Genau“ (tol 1e-6) und mit `solveSteady(tol 1e-12)` korrekt; die GPU (Energienorm-Kriterium im Mehrgitter-PCG) liefert auch im Modus „Interaktiv“ den richtigen Wert (354,907 K, einmal geprüft). Vermutete Ursache: `src/sim/ref/pcg.ts` korrigiert in `checkpoint()` per Deflation den konstanten Modus und bricht ab, sobald der normweise Rückwärtsfehler η = ‖b − Mx‖/(‖b‖ + ‖diag(M)⊙x‖) ≤ tol ist – bei großen Diagonalen (k = 237 W/(m·K), dx 0,25 mm) und großem Zuwachs x wird der Nenner so groß, dass nach der Konstantenkorrektur sofort abgebrochen wird. Eigener Task empfohlen (Test: Kühlkörper-Szene interaktiv gegen `solveSteady` tol 1e-12).
- **Bündige Kanten:** Beide Kanten eines Rechtecks (Mitte ± Breite/2) sind in Gleitkomma nicht immer gleichzeitig exakt treffbar; Beispiele verkettet aufbauen (Nachbarkante = tatsächlicher Kantenwert von `shapeBounds`), Test mit `toBe`.
- **Neue Beispielszene** in `src/core/scene/examples/` → Prüfsummenzeile in `tests/unit/sim/raster/fixtures/example-raster.json` (`WRITE_RASTER_FIXTURE=1`); Projektbeispiele unter `src/core/project/examples/` betrifft das nicht.
- Beispieldateien nie von Hand ändern: Erzeuger `tests/unit/gallery/project-example-builders.ts`, neu schreiben mit `HEAT2D_WRITE_EXAMPLES=1 npx vitest run tests/unit/gallery/project-examples.test.ts`.
- Volles `npm test` dauerte diesmal 2 h 3 min; die GPU-Konvektions-Benchmarks liefen dabei in das 20-min-Zeitlimit und waren einzeln grün (9/9, 912 s).
